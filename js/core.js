/**
 * core.js — Inti aplikasi: penyimpanan lokal, sesi, klien API (timeout, retry, idempotensi),
 * SWR (tampilkan cache dulu, segarkan di latar), pengukuran kecepatan, dan router hash.
 *
 * Prinsip: tidak ada satu pun data hak-akses dipercaya dari sisi klien — semua dicek server.
 */
(function () {
  'use strict';
  var CFG = window.EITHER_CONFIG, LS = CFG.LS_PREFIX;
  var App = window.App = { hooks: {}, shell: null };

  // ============================================================
  // Utilitas kecil
  // ============================================================
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function hashStr(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h + ':' + s.length; }
  function debounce(fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); }; }
  App.sleep = sleep; App.uid = uid; App.hashStr = hashStr; App.debounce = debounce;

  // ============================================================
  // Penyimpanan lokal (aman terhadap kuota/privat mode)
  // ============================================================
  var Store = App.Store = {
    get: function (k, d) { try { var v = localStorage.getItem(LS + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del: function (k) { try { localStorage.removeItem(LS + k); } catch (e) { /* abaikan */ } },
    clearPrefix: function (p) {
      try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf(LS + p) === 0) localStorage.removeItem(k); }); } catch (e) { /* abaikan */ }
    },
    // cache per pengguna: perangkat bersama tidak saling melihat data
    // pengunjung (belum masuk) memakai ruang 'g' agar katalog toko tetap bisa di-cache
    uget: function (k, d) { return Store.get('u:' + (S.user ? S.user.user_id : 'g') + ':' + k, d); },
    uset: function (k, v) { Store.set('u:' + (S.user ? S.user.user_id : 'g') + ':' + k, v); },
    uclear: function (userId) { Store.clearPrefix('u:' + userId + ':'); }
  };

  // ============================================================
  // Sesi
  // ============================================================
  var S = App.state = { token: null, exp: 0, user: null, settings: null, summary: null };

  function loadSession() {
    var s = Store.get('session', null);
    if (s && s.token && s.exp > Date.now() && s.user) { S.token = s.token; S.exp = s.exp; S.user = s.user; }
    else if (s) Store.del('session');
    var p = Theme.readPub();
    if (p && p.settings) S.settings = p.settings;
  }
  function persistSession() { Store.set('session', { token: S.token, exp: S.exp, user: S.user }); }

  App.setSession = function (d) {
    if (d.token) { S.token = d.token; S.exp = d.exp || (Date.now() + 12 * 3600e3); }
    if (d.user) S.user = d.user;
    persistSession();
    if (d.boot) {
      if (d.boot.settings) App.setPublic(d.boot.settings);
      S.summary = d.boot.summary || null;
    }
  };
  App.setUser = function (user) {
    S.user = user; persistSession();
    if (App.shell && App.shell.refresh) App.shell.refresh();
  };
  App.setPublic = function (settings) {
    S.settings = settings;
    Store.set('pub', { t: Date.now(), settings: settings });
    Theme.apply(settings.theme_tokens);
    Theme.applyBrand(settings);
    if (App.hooks.brand) App.hooks.brand(settings);
  };
  App.clearSession = function (opt) {
    var uidOld = S.user && S.user.user_id;
    S.token = null; S.exp = 0; S.user = null; S.summary = null;
    Store.del('session');
    if (uidOld && !(opt && opt.keepCache)) Store.uclear(uidOld);
    Router.reset();
  };
  App.sessionLost = function (msg) {
    if (!S.user && !S.token) return;
    App.clearSession();
    if (App.hooks.toast) App.hooks.toast(msg || 'Sesi Anda berakhir. Silakan masuk lagi.', 'warn');
    Router.go('login', true);
  };
  App.logout = function () {
    if (S.token) api('logout', {}, { silent: true });   // jangan menunggu server
    App.clearSession();
    Router.go('login', true);
  };

  // ============================================================
  // Pengukuran kecepatan
  // ============================================================
  App.Perf = {
    rows: [],
    add: function (action, total, server) {
      this.rows.push({ action: action, total: Math.round(total), server: server == null ? null : server, net: server == null ? null : Math.max(0, Math.round(total - server)), at: Date.now() });
      if (this.rows.length > 100) this.rows.shift();
    },
    last: function (n) { return this.rows.slice(-(n || 10)).reverse(); },
    table: function () { console.table(this.rows.slice(-30)); }
  };

  // ============================================================
  // Klien API
  // ============================================================
  var WRITE = {
    register: 1, logoutAll: 1, profileUpdate: 1, passwordChange: 1, settingsUpdate: 1, brandingUpload: 1, staffCreate: 1, staffUpdate: 1, staffResetPassword: 1,
    checkout: 1, orderReceive: 1, orderCancel: 1, paymentProof: 1, productSave: 1, productImage: 1, stockAdjust: 1,
    orderStatusSet: 1, orderReceiveStaff: 1, posCheckout: 1, posToEcommerce: 1, pointsAdjust: 1, orderCancelStaff: 1, paymentVerify: 1, paymentRecord: 1, poSchedule: 1, notifRetry: 1, communityApply: 1, communityCancel: 1, communityRedeem: 1, communityDecide: 1, campaignSave: 1, notifTest: 1, fonnteTokenSet: 1, restockSubscribe: 1, restockCancel: 1,
    articleSave: 1, articleStatus: 1, tagSave: 1, popupFormSubmit: 1, quoteSave: 1, announcementSave: 1, announcementSeen: 1,
    eventRegister: 1, eventPaymentProof: 1, eventCancel: 1, eventSave: 1, eventStatus: 1, eventPaymentDecide: 1, eventRegCancelAdmin: 1, ticketScan: 1, expenseSave: 1, expenseVoid: 1, financeAccountSave: 1, financeSync: 1,
    investorSave: 1, investorReportSave: 1, profitSharingSave: 1, investorAnnSave: 1, investorContentSave: 1, investorBookletUpload: 1
  };
  var NOIDEM = { announcementSeen: 1, passwordChange: 1, staffCreate: 1, staffResetPassword: 1, notifTest: 1, fonnteTokenSet: 1, financeSync: 1 };   // hasil memuat rahasia → tidak di-retry/cache
  var busyN = 0;
  function busy(d) { busyN = Math.max(0, busyN + d); if (App.hooks.busy) App.hooks.busy(busyN); }

  function configured() { return CFG.GAS_URL && /^https:\/\/script\.google(usercontent)?\.com\//.test(CFG.GAS_URL) || /^https?:\/\/(localhost|127\.0\.0\.1)/.test(CFG.GAS_URL || ''); }
  App.configured = configured;

  function waitOnline(ms) {
    return new Promise(function (res) {
      if (navigator.onLine) return res();
      var done = function () { window.removeEventListener('online', done); res(); };
      window.addEventListener('online', done); setTimeout(done, ms);
    });
  }

  async function once(body, timeout) {
    var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, timeout);
    try {
      var r = await fetch(CFG.GAS_URL, {
        method: 'POST', redirect: 'follow', signal: ctl.signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },     // bukan application/json → tanpa preflight CORS
        body: JSON.stringify(body)
      });
      var txt = await r.text(), j;
      try { j = JSON.parse(txt); } catch (e) { throw new Error('Respons server tidak valid'); }
      return j;
    } finally { clearTimeout(tm); }
  }

  function netMsg(e) {
    if (e && e.name === 'AbortError') return 'Server terlalu lama menjawab. Coba lagi sebentar.';
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.';
  }

  /** Selalu mengembalikan objek {success, data, message, ms}; tidak pernah melempar galat. */
  async function api(action, data, opt) {
    opt = opt || {};
    if (!configured()) return { success: false, message: 'Alamat server belum diatur. Isi GAS_URL di js/config.js.', config: true };
    var write = !!WRITE[action], reqId = write && !NOIDEM[action] ? uid() : undefined;
    var attempts = write && !reqId ? 1 : 3;
    var tokenSent = S.token, body = { action: action, data: data || {}, token: tokenSent || undefined, reqId: reqId };
    var t0 = performance.now(), res = null, lastErr = null;
    if (!opt.silent) busy(1);
    try {
      for (var i = 0; i < attempts; i++) {
        try {
          if (!navigator.onLine) await waitOnline(8000);
          res = await once(body, i === 0 ? 25000 : 40000);
          // BUSY = kunci tidak didapat, belum ada yang dieksekusi → aman diulang
          if (res && res.data && res.data.code === 'BUSY' && i < 2) { await sleep(600 * (i + 1)); continue; }
          break;
        } catch (e) {
          lastErr = e; res = null;
          if (i < attempts - 1) await sleep(500 * (i + 1));
        }
      }
    } finally { if (!opt.silent) busy(-1); }
    var total = performance.now() - t0;
    if (!res) return { success: false, message: netMsg(lastErr), offline: true };
    App.Perf.add(action, total, res.ms);
    var code = res.data && res.data.code;
    // Jawaban untuk sesi lama (mis. token sudah dicabut saat keluar, lalu pengguna sudah masuk lagi) tidak boleh mengganggu sesi yang sedang aktif.
    if (res.success === false && !opt.noAuthRedirect && S.token === tokenSent) {
      if (code === 'AUTH' && action !== 'login') App.sessionLost();
      else if (code === 'MUST_CHANGE_PW' && S.user) { S.user.must_change_password = true; persistSession(); Router.go('change-password', true); }
    }
    return res;
  }
  App.api = api;

  /** Pemanasan server (hindari cold start saat login pertama). */
  App.warm = function () {
    if (!configured()) return;
    try { fetch(CFG.GAS_URL + (CFG.GAS_URL.indexOf('?') > -1 ? '&' : '?') + 'ping=1', { redirect: 'follow' }).catch(function () { }); } catch (e) { /* abaikan */ }
  };

  // ============================================================
  // SWR: cache dulu, server di belakang; render hanya bila data berubah
  // ============================================================
  App.swr = async function (key, action, data, render, opt) {
    opt = opt || {};
    var fresh = opt.fresh == null ? 60000 : opt.fresh;
    var c = Store.uget('c:' + key, null);
    if (c) render(c.data, true);
    if (c && !opt.force && Date.now() - c.t < fresh) return { success: true, data: c.data, cached: true };
    var res = await api(action, data, { silent: !!c });      // ada cache → segarkan diam-diam
    if (res.success) {
      var h = hashStr(JSON.stringify(res.data));
      Store.uset('c:' + key, { t: Date.now(), h: h, data: res.data });
      if (!c || c.h !== h) render(res.data, false);
    } else if (!c && opt.onError) opt.onError(res);
    return res;
  };

  App.invalidate = function (key) { Store.uset('c:' + key, null); };

  // ============================================================
  // Router hash (#/halaman) dengan penjaga akses
  // ============================================================
  var Router = App.Router = {
    pages: {},
    current: null,
    register: function (key, def) { this.pages[key] = def; },
    parse: function () {
      var h = location.hash.replace(/^#\/?/, ''), q = h.indexOf('?'), params = {};
      if (q > -1) { new URLSearchParams(h.slice(q + 1)).forEach(function (v, k) { params[k] = v; }); h = h.slice(0, q); }
      return { key: h.replace(/\/+$/, ''), params: params };
    },
    landing: function (u) {
      if (!u) return 'shop';                       // pengunjung langsung melihat toko
      if (u.must_change_password) return 'change-password';
      if (u.role === 'customer') return 'shop';
      if (u.role === 'owner') return 'owner';
      if (u.role === 'admin') return 'admin';
      if (u.role === 'investor') return 'portal';
      if (u.role === 'employee') return 'admin/orders';
      if (u.role === 'cashier') return 'pos';
      return 'account';
    },
    go: function (key, replace) {
      var h = '#/' + key;
      if (location.hash === h) { Router.resolve(); return; }
      if (replace) { history.replaceState(null, '', h); Router.resolve(); }
      else location.hash = h;
    },
    reset: function () {
      Router.current = null;
      if (App.shell && App.shell.reset) App.shell.reset();
    },
    resolve: function () {
      var p = Router.parse(), key = p.key, u = S.user, def = Router.pages[key];
      if (!def) { key = Router.landing(u); history.replaceState(null, '', '#/' + key); def = Router.pages[key]; if (!def) return; }
      var acc = def.access;
      if (acc === 'guest' && u) return Router.go(Router.landing(u), true);
      if (acc !== 'public' && acc !== 'guest') {
        if (!u) { if (key !== 'login') Store.set('redirect', location.hash); return Router.go('login', true); }
        if (u.must_change_password && key !== 'change-password') return Router.go('change-password', true);
        if (Array.isArray(acc) && acc.indexOf(u.role) < 0) {
          if (App.hooks.toast) App.hooks.toast('Anda tidak memiliki akses ke halaman itu.', 'warn');
          return Router.go(Router.landing(u), true);
        }
      }
      var host = App.shell.mount(typeof def.layout === 'function' ? def.layout(u) : (def.layout || 'auth'));
      var el = host.querySelector('[data-page="' + key.replace(/"/g, '') + '"]');
      if (!el) {
        el = document.createElement('section');
        el.dataset.page = key; el.className = 'page-enter';
        el.innerHTML = def.template(); host.appendChild(el);
        if (def.init) def.init(el);
      }
      Array.prototype.forEach.call(host.querySelectorAll(':scope > [data-page]'), function (x) { x.hidden = x !== el; });
      Router.current = { key: key, def: def, el: el };
      if (App.shell.nav) App.shell.nav(key);
      var name = (S.settings && S.settings.app_name) || 'Either Superapp';
      document.title = (def.title ? def.title + ' · ' : '') + name;
      if (def.show) def.show(el, p.params);
      window.scrollTo(0, 0);
    }
  };
  window.addEventListener('hashchange', Router.resolve);

  // ============================================================
  // Siklus hidup
  // ============================================================
  App.label = function (role, level) {
    var s = S.settings || {}, m = { owner: 'label_owner', admin: 'label_admin', cashier: 'label_cashier', employee: 'label_employee', investor: 'label_investor' };
    if (role === 'customer') return level === 'Community' ? (s.label_community || 'Community') : (s.label_member || 'Member');
    return s[m[role]] || role;
  };

  App.loadSession = loadSession;
  App.refreshPublic = async function () {
    var res = await api('publicBoot', {}, { silent: true });
    if (res.success && res.data.settings) App.setPublic(res.data.settings);
    return res;
  };

  // Kembali dari latar belakang > 2 menit: bangunkan server
  var hiddenAt = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 120000) App.warm();
  });

  loadSession();
})();
