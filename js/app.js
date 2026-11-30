/**
 * app.js — Shell aplikasi (auth / customer / admin) dan urutan boot.
 * Halaman dibuat sekali di dalam host shell masing-masing dan dibiarkan hidup (cepat saat pindah menu).
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;
  var root = document.getElementById('app');

  var shells = {};          // layout → { el, host }
  var current = null;
  var drawerOpen = false, lastFocus = null;

  // ------------------------------------------------------------
  // Item navigasi per peran
  // ------------------------------------------------------------
  function adminItems(u) {
    var me = { key: 'account', label: 'Akun Saya', icon: 'user' };
    if (u.role === 'admin') return [
      { key: 'admin', label: 'Dasbor', icon: 'dashboard' },
      { key: 'admin/products', label: 'Produk & Stok', icon: 'package' },
      { key: 'admin/orders', label: 'Pesanan', icon: 'receipt', nb: 'orders' },
      { key: 'pos', label: 'Kasir', icon: 'cart' },
      { key: 'pos/history', label: 'Riwayat Kasir', icon: 'list' },
      { key: 'admin/points', label: 'Poin', icon: 'star' },
      { key: 'admin/community', label: App.label('customer', 'Community'), icon: 'users' },
      { key: 'admin/content', label: 'Konten', icon: 'image' },
      { key: 'admin/events', label: 'Event', icon: 'calendar' },
      { key: 'admin/finance', label: 'Keuangan', icon: 'wallet' },
      { key: 'admin/investors', label: App.label('investor'), icon: 'chart' },
      { key: 'admin/settings', label: 'Pengaturan', icon: 'sliders', nb: 'settings' },
      { key: 'admin/staff', label: 'Akun Staf', icon: 'users' }, me];
    if (u.role === 'owner') return [
      { key: 'owner', label: 'Dasbor Owner', icon: 'dashboard' },
      { key: 'owner/team', label: 'Karyawan', icon: 'users' },
      { key: 'admin', label: 'Ringkasan', icon: 'gauge' },
      { key: 'admin/finance', label: 'Keuangan', icon: 'wallet' },
      { key: 'admin/investors', label: App.label('investor'), icon: 'chart' },
      { key: 'pos/history', label: 'Riwayat Kasir', icon: 'list' },
      { key: 'admin/points', label: 'Poin', icon: 'star' },
      { key: 'admin/community', label: App.label('customer', 'Community'), icon: 'users' },
      { key: 'admin/content', label: 'Konten', icon: 'image' },
      { key: 'admin/events', label: 'Event', icon: 'calendar' },
      { key: 'admin/staff', label: 'Akun ' + App.label('admin'), icon: 'users' }, me];
    if (u.role === 'employee') return [{ key: 'admin/orders', label: 'Pesanan', icon: 'receipt', nb: 'orders' }, me];
    if (u.role === 'cashier') return [
      { key: 'pos', label: 'Kasir', icon: 'cart' },
      { key: 'pos/online', label: 'Pesanan Online', icon: 'receipt' },
      { key: 'pos/history', label: 'Riwayat', icon: 'list' }, me];
    return [me];
  }
  /** Menu toko: berbeda untuk pengunjung, pelanggan (Member/Community), dan staf yang sedang melihat toko. */
  function storeItems(u) {
    var inv = { key: 'investor', label: App.label('investor'), icon: 'chart', desk: true };
    if (u && u.role === 'investor') return [{ key: 'portal', label: 'Beranda', icon: 'dashboard' }, { key: 'portal/laporan', label: 'Laporan', icon: 'receipt' }, { key: 'portal/profit', label: 'Profit', icon: 'wallet' }, { key: 'portal/info', label: 'Info', icon: 'bell' }, { key: 'account', label: 'Akun', icon: 'user' }];
    var shop = { key: 'shop', label: 'Toko', icon: 'store' }, cart = { key: 'cart', label: 'Keranjang', icon: 'cart', badge: true }, art = { key: 'articles', label: 'Artikel', icon: 'list' };
    // Pelanggan: menu bawah sudah 5 → Artikel hanya di menu atas (desktop); di HP lewat tautan di Toko & Akun.
    if (u && u.role === 'customer') return [shop, Object.assign({ desk: true }, art), Object.assign({ desk: true }, { key: 'events', label: 'Event', icon: 'calendar' }), inv, { key: 'orders', label: 'Pesanan', icon: 'receipt' }, cart, { key: 'card', label: 'Kartu', icon: 'idCard' }, { key: 'account', label: 'Akun', icon: 'user' }];
    var base = [shop, art, Object.assign({ desk: true }, { key: 'events', label: 'Event', icon: 'calendar' }), inv, { key: 'track', label: 'Lacak', icon: 'search' }, cart];
    if (!u) return base.concat([{ key: 'login', label: 'Masuk', icon: 'login' }]);
    return base.concat([{ key: Router.landing(u), label: 'Dasbor', icon: 'dashboard' }]);
  }
  // halaman turunan menyorot menu induknya
  function navAlias(key) {
    if (key === 'product') return 'shop';
    if (key === 'checkout') return 'cart';
    if (key === 'points' || key === 'community') return 'card';
    if (key === 'article') return 'articles';
    if (key === 'event') return 'events';
    if (key === 'tickets') return 'events';
    if (key.indexOf('admin/events/') === 0) return 'admin/events';
    if (key === 'admin/content/edit') return 'admin/content';
    if (key === 'order') return S.user && S.user.role === 'customer' ? 'orders' : 'track';
    return key;
  }

  function brandName() { var s = S.settings || {}; return s.app_name || s.brand_name || 'Either Superapp'; }

  // ------------------------------------------------------------
  // Pembuat shell
  // ------------------------------------------------------------
  function buildAuth() {
    var el = document.createElement('div');
    el.dataset.shell = 'auth';
    el.className = 'min-h-dvh flex items-center justify-center px-4 py-8 sm:py-12';
    root.appendChild(el);
    return { el: el, host: el };
  }

  function buildCustomer() {
    var el = document.createElement('div');
    el.dataset.shell = 'customer'; el.className = 'min-h-dvh';
    el.innerHTML =
      '<header class="sticky top-0 z-30 bg-primary text-on-primary" style="padding-top:env(safe-area-inset-top)"><div class="max-w-6xl mx-auto h-14 px-4 flex items-center justify-between gap-3">' +
      '<a href="#/shop" class="flex items-center gap-2 min-w-0" data-brand aria-label="Beranda"></a>' +
      '<nav class="hidden lg:flex items-center gap-1" data-top aria-label="Menu utama"></nav>' +
      '<div class="flex items-center gap-2"><span class="hidden sm:block text-sm font-semibold truncate max-w-[10rem]" data-user></span>' +
      '<button type="button" class="btn btn-sm btn-ghost-light btn-icon" data-shell-logout data-user-only aria-label="Keluar">' + UI.icon('logout', 18) + '</button>' +
      '<a href="#/login" class="btn btn-sm btn-ghost-light" data-guest-only>Masuk</a><a href="#/register" class="btn btn-sm btn-accent" data-guest-only>Daftar</a></div></div></header>' +
      '<div class="max-w-6xl mx-auto px-4 py-5 pb-28 lg:pb-10" data-host id="main"></div>' +
      '<nav class="bottom-nav fixed bottom-0 inset-x-0 z-30 flex lg:hidden" data-bottom aria-label="Menu utama"></nav>';
    root.appendChild(el);
    return { el: el, host: el.querySelector('[data-host]') };
  }

  function buildAdmin() {
    var el = document.createElement('div');
    el.dataset.shell = 'admin'; el.className = 'min-h-dvh';
    el.innerHTML =
      '<div class="fixed inset-0 z-40 bg-black/40 opacity-0 pointer-events-none transition-opacity duration-200 lg:hidden" data-scrim></div>' +
      '<aside class="sidebar fixed inset-y-0 left-0 z-50 w-[var(--sidebar)] max-w-[85vw] flex flex-col -translate-x-full lg:translate-x-0 transition-transform duration-200 motion-reduce:transition-none" data-aside aria-label="Navigasi">' +
      '<div class="h-16 px-4 flex items-center gap-2 border-b border-white/10 shrink-0"><a href="#/admin" class="flex items-center gap-2 min-w-0 flex-1" data-brand></a>' +
      '<button type="button" class="btn btn-sm btn-ghost-light btn-icon lg:hidden" data-close aria-label="Tutup menu">' + UI.icon('x', 18) + '</button></div>' +
      '<nav class="flex-1 overflow-y-auto p-3 grid gap-1 content-start" data-nav aria-label="Menu utama"></nav>' +
      '<div class="p-3 border-t border-white/10 shrink-0"><div class="px-2 pb-3"><div class="text-sm font-semibold text-white truncate" data-user></div><div class="text-xs text-white/70 truncate" data-role></div></div>' +
      '<button type="button" class="nav-link w-full" data-shell-logout>' + UI.icon('logout', 20) + 'Keluar</button></div></aside>' +
      '<div class="lg:pl-[var(--sidebar)] min-h-dvh flex flex-col">' +
      '<header class="lg:hidden sticky top-0 z-30 bg-primary text-on-primary" style="padding-top:env(safe-area-inset-top)"><div class="h-14 px-3 flex items-center gap-2">' +
      '<button type="button" class="btn btn-sm btn-ghost-light btn-icon" data-open aria-label="Buka menu" aria-expanded="false">' + UI.icon('menu', 20) + '</button>' +
      '<span class="font-heading font-semibold truncate" data-title></span></div></header>' +
      '<div class="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10" data-host id="main"></div></div>';
    root.appendChild(el);
    return { el: el, host: el.querySelector('[data-host]') };
  }

  var BUILD = { auth: buildAuth, customer: buildCustomer, admin: buildAdmin };

  // ------------------------------------------------------------
  // Isi dinamis (merek, nama pengguna, menu)
  // ------------------------------------------------------------
  function linkHtml(it, cls) {
    var badge = it.badge ? '<span class="cbadge" data-cart-badge hidden></span>' : '';
    if (it.nb) badge = '<span class="nbadge" data-nb="' + it.nb + '" hidden></span>';
    return '<a href="#/' + it.key + '" class="' + cls + '" data-key="' + it.key + '" data-label="' + esc(it.label) + '">' + UI.icon(it.icon, cls === 'nav-link' ? 20 : (cls === 'toplink' ? 18 : 22)) + (cls === 'nav-link' ? esc(it.label) : (cls === 'toplink' ? esc(it.label) : '<span>' + esc(it.label) + '</span>')) + badge + '</a>';
  }
  function paintBadge() {
    var n = App.Cart ? App.Cart.count() : 0;
    Array.prototype.forEach.call(document.querySelectorAll('[data-cart-badge]'), function (b) { b.textContent = n > 99 ? '99+' : String(n); b.hidden = !n; });
  }
  document.addEventListener('cart-change', paintBadge);

  // ------------------------------------------------------------
  // Pusat notifikasi staf: lencana "Pesanan" (bukti bayar + perlu konfirmasi) & titik "Pengaturan" (WA gagal)
  // Polling ringan tiap 60 dtk hanya saat tab terlihat; server menyimpan hitungannya di cache 30 dtk.
  // ------------------------------------------------------------
  var nb = { data: null, timer: null, busy: false };
  function paintNb() {
    var d = nb.data || {}, ord = (d.proofs_wait || 0) + (d.confirm_wait || 0), set = d.notif_failed || 0;
    Array.prototype.forEach.call(document.querySelectorAll('[data-nb]'), function (b) {
      var k = b.getAttribute('data-nb');
      if (k === 'orders') { b.textContent = ord > 99 ? '99+' : String(ord); b.hidden = !ord; b.className = 'nbadge'; b.setAttribute('aria-label', ord + ' pesanan perlu tindakan'); }
      else if (k === 'settings') { b.textContent = ''; b.hidden = !set; b.className = 'nbadge dot'; b.setAttribute('aria-label', 'Ada notifikasi WhatsApp gagal terkirim'); }
    });
  }
  function isStaff() { return !!(S.user && (S.user.role === 'admin' || S.user.role === 'employee')); }
  async function pollNb(force) {
    if (!isStaff() || nb.busy || (document.hidden && !force)) return;
    nb.busy = true;
    var res = await App.api('notifCenter', {}, { silent: true, noAuthRedirect: false });
    nb.busy = false;
    if (res.success && isStaff()) { nb.data = res.data; paintNb(); document.dispatchEvent(new CustomEvent('notif-change', { detail: res.data })); }
  }
  App.Notif = {
    data: function () { return nb.data; },
    refresh: function (force) { return pollNb(force); },
    start: function () {
      if (nb.timer) return;
      pollNb(true);
      nb.timer = setInterval(function () { pollNb(false); }, 60000);
    },
    stop: function () { if (nb.timer) { clearInterval(nb.timer); nb.timer = null; } nb.data = null; nb.busy = false; }
  };
  document.addEventListener('visibilitychange', function () { if (!document.hidden) pollNb(false); });

  function paint(layout) {
    var sh = shells[layout], u = S.user;
    if (!sh || layout === 'auth') return;
    if (layout === 'admin' && !u) return;              // toko boleh dilihat pengunjung; panel admin tidak
    var brand = sh.el.querySelector('[data-brand]');
    if (brand) brand.setAttribute('href', '#/' + (u ? Router.landing(u) : 'shop'));
    if (brand) brand.innerHTML = UI.logo(32, 'rounded-md bg-white/90 p-0.5') + '<span class="font-heading font-semibold truncate">' + esc(brandName()) + '</span>';
    var name = sh.el.querySelector('[data-user]'); if (name) name.textContent = u ? (u.nama || '') : '';
    var role = sh.el.querySelector('[data-role]'); if (role && u) role.textContent = App.label(u.role, u.membership_level);
    if (layout === 'customer') {
      var items = storeItems(u);
      sh.el.querySelector('[data-top]').innerHTML = items.map(function (it) { return linkHtml(it, 'toplink'); }).join('');
      sh.el.querySelector('[data-bottom]').innerHTML = items.filter(function (it) { return !it.desk; }).map(function (it) { return linkHtml(it, 'bnav-link'); }).join('');
      Array.prototype.forEach.call(sh.el.querySelectorAll('[data-user-only]'), function (x) { x.hidden = !u; });
      Array.prototype.forEach.call(sh.el.querySelectorAll('[data-guest-only]'), function (x) { x.hidden = !!u; });
      paintBadge();
    } else {
      sh.el.querySelector('[data-nav]').innerHTML = adminItems(u).map(function (it) { return linkHtml(it, 'nav-link'); }).join('');
      paintNb();
    }
    markNav(layout);
  }

  function markNav(layout) {
    var sh = shells[layout], key = Router.current && navAlias(Router.current.key);
    if (!sh || layout === 'auth') return;
    var title = '';
    Array.prototype.forEach.call(sh.el.querySelectorAll('[data-key]'), function (a) {
      var on = a.getAttribute('data-key') === key;
      if (on) { a.setAttribute('aria-current', 'page'); title = a.getAttribute('data-label') || a.textContent.trim(); } else a.removeAttribute('aria-current');
    });
    var t = sh.el.querySelector('[data-title]'); if (t) t.textContent = title || brandName();
  }

  // ------------------------------------------------------------
  // Laci menu (mobile admin)
  // ------------------------------------------------------------
  function setDrawer(open) {
    var sh = shells.admin; if (!sh) return;
    drawerOpen = open;
    var aside = sh.el.querySelector('[data-aside]'), scrim = sh.el.querySelector('[data-scrim]'), btn = sh.el.querySelector('[data-open]');
    aside.classList.toggle('-translate-x-full', !open);
    scrim.classList.toggle('opacity-0', !open); scrim.classList.toggle('pointer-events-none', !open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { lastFocus = document.activeElement; var first = aside.querySelector('.nav-link'); if (first) first.focus(); }
    else if (lastFocus && lastFocus.focus) { lastFocus.focus(); lastFocus = null; }
  }

  // Delegasi satu kali untuk semua shell
  root.addEventListener('click', function (e) {
    if (e.target.closest('[data-shell-logout]')) { App.logout(); return; }
    if (e.target.closest('[data-open]')) { setDrawer(true); return; }
    if (e.target.closest('[data-close]') || e.target.closest('[data-scrim]')) { setDrawer(false); return; }
    var a = e.target.closest('[data-aside] a[data-key]'); if (a && drawerOpen) setDrawer(false);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && drawerOpen) setDrawer(false); });
  window.matchMedia('(min-width:1024px)').addEventListener('change', function (m) { if (m.matches && drawerOpen) setDrawer(false); });

  // ------------------------------------------------------------
  // Kontrak yang dipakai Router
  // ------------------------------------------------------------
  App.shell = {
    mount: function (layout) {
      if (!BUILD[layout]) layout = 'auth';
      if (!shells[layout]) shells[layout] = BUILD[layout]();
      if (current !== layout) {
        Object.keys(shells).forEach(function (k) { shells[k].el.hidden = k !== layout; });
        current = layout; if (drawerOpen) setDrawer(false);
      }
      paint(layout);
      if (layout === 'admin' && isStaff()) App.Notif.start();
      return shells[layout].host;
    },
    nav: function () { markNav(current); },
    refresh: function () { if (current) { paint(current); } },
    /** Dipanggil saat keluar / sesi berakhir: buang shell berisi data pengguna sebelumnya. */
    reset: function () {
      App.Notif.stop();
      ['customer', 'admin'].forEach(function (k) { if (shells[k]) { root.removeChild(shells[k].el); delete shells[k]; } });
      drawerOpen = false; if (current !== 'auth') current = null;
    }
  };

  // Merek berubah (mis. Admin menyimpan pengaturan) → perbarui shell & judul
  App.hooks.brand = function (s) {
    UI.splash.name(s && s.app_name);
    Object.keys(shells).forEach(paint);
    var cur = Router.current; if (cur) document.title = (cur.def.title ? cur.def.title + ' · ' : '') + brandName();
    Array.prototype.forEach.call(document.querySelectorAll('[data-brand]'), function (b) {
      if (b.closest('[data-shell="auth"]') && Router.current && Router.current.el && Router.current.el.contains(b)) { /* halaman auth mengisi sendiri saat tampil */ }
    });
  };

  // ------------------------------------------------------------
  // Boot
  // ------------------------------------------------------------
  async function verifySession() {
    var res = await App.api('me', {}, { silent: true });             // AUTH gagal → api() memanggil sessionLost
    if (!res.success) return;
    var before = S.user && S.user.must_change_password, before2 = S.user && S.user.role;
    if (res.data.boot) { if (res.data.boot.settings) App.setPublic(res.data.boot.settings); S.summary = res.data.boot.summary || S.summary; }
    App.setUser(res.data.user);
    // peran/status berubah di server → arahkan ulang bila halaman saat ini tak lagi diizinkan
    if (before !== res.data.user.must_change_password || before2 !== res.data.user.role) Router.resolve();
  }

  async function boot() {
    UI.splash.start();
    if (S.settings) { UI.splash.name(S.settings.app_name); }
    App.warm();

    if (S.user) {
      // Sesi tersimpan: tampil seketika dari cache, verifikasi di latar belakang.
      Router.resolve();
      UI.splash.hide();
      verifySession();
    } else if (S.settings) {
      Router.resolve();
      UI.splash.hide();
      App.refreshPublic();                                             // segarkan tema/merek diam-diam
    } else {
      // Kunjungan pertama: perlu merek dari server dulu (animasi splash menemani).
      if (App.configured()) await App.refreshPublic();
      UI.splash.name(S.settings && S.settings.app_name);
      Router.resolve();
      UI.splash.hide();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
