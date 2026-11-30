/**
 * pages-community.js — Community: pengajuan & tukar kode untuk Member; pengajuan, monitor, kode redeem,
 * dan pengaturan untuk Admin (Owner hanya melihat).
 *
 * Aturan masa aktif, kuota, dan level dihitung server (Community.gs). Layar ini hanya menampilkan dan meneruskan perintah.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;
  var $ = UI.$;
  function $$(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }

  function lbl() { return (S.settings && S.settings.label_community) || 'Community'; }
  var ST = { Pending: ['Menunggu', 'warn'], Aktif: ['Aktif', 'ok'], Terjadwal: ['Terjadwal', 'info'], Kedaluwarsa: ['Berakhir', 'neutral'], Rejected: ['Ditolak', 'err'], Dibatalkan: ['Dibatalkan', 'neutral'] };
  function stChip(s) { var x = ST[s] || [s, 'neutral']; return UI.chip(x[0], x[1]); }
  function srcLabel(r) { return r.sumber === 'Redeem' ? 'Kode redeem' : (r.mode === 'Paid' ? 'Berbayar' : 'Gratis'); }
  function srcKind(r) { return r.sumber === 'Redeem' ? 'blush' : (r.mode === 'Paid' ? 'butter' : 'info'); }
  function durText(n) { return n ? UI.num(n) + ' hari' : 'Tanpa batas waktu'; }
  function leftText(n) { return n === null || n === undefined ? '' : (n <= 0 ? 'hari ini terakhir' : UI.num(n) + ' hari lagi'); }
  function leftKind(n) { return n <= 3 ? 'err' : n <= 7 ? 'warn' : 'ok'; }
  function todayYmd() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }); }
  function addDays(ymd, n) { var d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function errBox(r) { return UI.empty({ icon: 'alert', title: 'Gagal memuat', text: r.message, html: '<button type="button" class="btn btn-primary" data-reload>Coba lagi</button>' }); }

  // ============================================================
  // MEMBER — Daftar / perpanjang / tukar kode
  // ============================================================
  var M = { d: null, bukti: '', prefill: '', busy: false };

  function requestRow(r) {
    var meta = [durText(r.durasi_hari)];
    if (r.sumber === 'Manual' && r.mode === 'Paid') meta.push(UI.rp(r.harga));
    if (r.kode) meta.push('<span class="font-mono tnum">' + esc(r.kode) + '</span>');
    var period = r.start_date ? UI.fmtDate(r.start_date) + (r.end_date ? ' → ' + UI.fmtDate(r.end_date) : ' → tanpa batas') : '';
    return '<li class="card p-3.5 grid gap-1.5"><div class="flex flex-wrap items-center gap-1.5">' + stChip(r.status) + UI.chip(srcLabel(r), srcKind(r)) +
      (r.jenis === 'renewal' ? UI.chip('Perpanjangan', 'neutral') : '') + '<span class="text-xs text-ink-2 ml-auto">' + UI.fmtDate(r.ts, true) + '</span></div>' +
      '<div class="text-sm">' + meta.join(' · ') + '</div>' +
      (period ? '<div class="text-xs text-ink-2">' + period + (r.sisa_hari !== null && r.status === 'Aktif' ? ' · ' + leftText(r.sisa_hari) : '') + '</div>' : '') +
      (r.pay ? '<div class="text-xs text-ink-2">Pembayaran ' + esc(r.pay.metode) + ' · ' + (r.pay.status === 'Menunggu' ? 'menunggu verifikasi' : r.pay.status === 'Terverifikasi' ? 'terverifikasi' : 'ditolak') + '</div>' : '') +
      (r.catatan_admin ? '<div class="text-xs text-ink-2">Catatan admin: “' + esc(r.catatan_admin) + '”</div>' : '') +
      (r.status === 'Pending' ? '<div><button type="button" class="btn btn-outline btn-sm" data-cancel="' + esc(r.request_id) + '">Batalkan pengajuan</button></div>' : '') + '</li>';
  }

  function statusCard(d) {
    var L = esc(lbl());
    if (d.active) {
      var head = '<div class="flex items-center justify-between gap-2"><div class="text-xs font-semibold text-ink-2 flex items-center gap-1.5">' + UI.icon('star', 14, 'text-primary') + 'Status ' + L + '</div>' + UI.chip('Aktif', 'ok', 'check') + '</div>';
      if (d.unlimited) return '<div class="card p-4 grid gap-1">' + head + '<div class="font-heading text-2xl font-semibold">Tanpa batas waktu</div><div class="text-sm text-ink-2">Aktif sejak ' + UI.fmtDate(d.start) + '.</div></div>';
      var total = Math.max(1, Math.round((Date.parse(d.end) - Date.parse(d.start)) / 86400000)), pct = Math.max(2, Math.min(100, Math.round((d.days_left / total) * 100)));
      return '<div class="card p-4 grid gap-2">' + head + '<div class="font-heading text-3xl font-semibold tnum">' + (d.days_left <= 0 ? 'Berakhir hari ini' : UI.num(d.days_left) + ' hari lagi') + '</div>' +
        '<div class="h-2 rounded-full bg-tint overflow-hidden" role="img" aria-label="Sisa masa aktif ' + pct + ' persen"><div class="h-full rounded-full bg-primary" style="width:' + pct + '%"></div></div>' +
        '<div class="text-sm text-ink-2">Berakhir ' + UI.fmtDate(d.end) + '</div>' +
        (d.days_left <= 7 ? '<div class="note note-warn">' + UI.icon('alert', 18, 'shrink-0 mt-0.5') + '<span class="text-sm">Masa aktif hampir habis. Ajukan perpanjangan di bawah supaya tidak terputus.</span></div>' : '') + '</div>';
    }
    return '<div class="card p-4 grid gap-1"><div class="flex items-center justify-between gap-2"><div class="text-xs font-semibold text-ink-2 flex items-center gap-1.5">' + UI.icon('star', 14, 'text-primary') + 'Status ' + L + '</div>' + UI.chip('Belum aktif', 'neutral') + '</div>' +
      '<div class="font-heading text-xl font-semibold">Kamu masih ' + esc(App.label('customer', 'Member')) + '</div><div class="text-sm text-ink-2">Gabung ' + L + ' untuk poin lebih banyak dan keuntungan lainnya.</div></div>';
  }

  function applyCard(d) {
    var L = esc(lbl()), c = d.config, paid = c.mode === 'Paid' && c.price > 0, renew = d.apply.kind === 'renewal';
    if (!d.apply.allowed) return '<div class="note note-info">' + UI.icon('info', 18, 'shrink-0 mt-0.5') + '<span class="text-sm">' + esc(d.apply.reason || 'Pengajuan belum bisa dilakukan.') + '</span></div>';
    var title = renew ? 'Perpanjang ' + L : 'Gabung ' + L;
    var body = paid ?
      '<dl class="kv"><dt>Biaya</dt><dd class="font-semibold tnum">' + UI.rp(c.price) + '</dd><dt>Masa aktif</dt><dd>' + UI.num(c.duration_days) + ' hari' + (renew ? ' (dihitung setelah masa sekarang berakhir)' : ' sejak pembayaran diverifikasi') + '</dd></dl>' +
      (c.instructions ? '<div class="card-flat p-3 text-sm whitespace-pre-line">' + esc(c.instructions) + '</div>' : '') +
      UI.select({ id: 'cm-metode', label: 'Metode pembayaran', required: true, options: [{ value: '', label: 'Pilih metode' }].concat(c.methods.map(function (m) { return { value: m, label: m }; })) }) +
      '<div><span class="label">Bukti pembayaran<span class="req" aria-hidden="true">*</span></span><div class="flex items-center gap-3"><label class="btn btn-outline cursor-pointer" data-upload-lbl>' + UI.icon('upload', 16) + '<span>Pilih foto bukti</span>' +
      '<input type="file" id="cm-file" accept="image/png,image/jpeg,image/webp" class="sr-only"></label><img data-prev alt="Pratinjau bukti pembayaran" class="h-16 w-16 rounded-md object-cover border divider" hidden></div><div data-err-for="cm-file"></div></div>' :
      '<p class="text-sm text-ink-2">' + L + ' gratis. Pengajuan akan diperiksa admin, lalu kamu dapat kabar lewat WhatsApp.</p>';
    return '<section class="card p-4 grid gap-3" aria-labelledby="cm-ah"><h2 id="cm-ah" class="font-heading text-lg font-semibold">' + title + '</h2>' +
      '<form data-aform novalidate class="grid gap-3">' + body + UI.field({ id: 'cm-note', label: 'Catatan untuk admin (opsional)', maxlength: 200 }) +
      '<div data-form-error></div><div><button type="submit" class="btn btn-primary">' + (renew ? 'Ajukan perpanjangan' : 'Ajukan sekarang') + '</button></div></form></section>';
  }

  function paintMine(el, d) {
    M.d = d;
    if (S.user && (S.user.membership_level !== d.level || (S.user.community_end || '') !== (d.end || ''))) {
      S.user.membership_level = d.level; S.user.community_end = d.end || ''; App.setUser(S.user);
    }
    $('[data-status]', el).innerHTML = statusCard(d);
    var keepNote = M.d && $('#cm-note', el) ? $('#cm-note', el).value : '';
    $('[data-apply]', el).innerHTML = applyCard(d);
    if ($('#cm-note', el) && keepNote) $('#cm-note', el).value = keepNote;
    M.bukti = '';
    $('[data-hist]', el).innerHTML = d.requests.length ? '<ul class="grid gap-2">' + d.requests.map(requestRow).join('') + '</ul>' :
      UI.empty({ icon: 'list', title: 'Belum ada pengajuan', text: 'Pengajuan dan penukaran kode kamu akan muncul di sini.' });
  }

  function loadMine(el, force) {
    var box = $('[data-status]', el);
    if (!box.innerHTML) box.innerHTML = UI.loading('Memuat status…');
    return App.swr('community:mine', 'communityMine', {}, function (d) { paintMine(el, d); }, {
      fresh: 0, force: !!force,
      onError: function (r) { box.innerHTML = errBox(r); }
    });
  }

  Router.register('community', {
    access: ['customer'], layout: 'customer', title: 'Community',
    template: function () {
      return '<div class="max-w-xl mx-auto grid grid-cols-1 gap-5"><div class="flex items-center justify-between gap-2"><div><h1 class="font-heading text-2xl font-semibold" data-h1>Community</h1><p class="text-sm text-ink-2">Ajukan, perpanjang, atau tukar kode redeem.</p></div>' +
        '<a href="#/card" class="btn btn-outline btn-sm">' + UI.icon('idCard', 16) + 'Kartu</a></div>' +
        '<div data-status></div><div data-apply></div>' +
        '<section class="card p-4 grid gap-3" aria-labelledby="cm-rh"><h2 id="cm-rh" class="font-heading text-lg font-semibold">Punya kode redeem?</h2>' +
        '<form data-rform novalidate class="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">' + UI.field({ id: 'cm-kode', label: 'Kode', placeholder: 'CMP-XXXX-XXXX', maxlength: 24, autocomplete: 'off', cls: 'min-w-0' }) +
        '<button type="submit" class="btn btn-primary">Tukar kode</button><div class="sm:col-span-2" data-form-error></div></form></section>' +
        '<section class="grid gap-2" aria-labelledby="cm-hh"><h2 id="cm-hh" class="font-heading text-lg font-semibold">Riwayat</h2><div data-hist></div></section></div>';
    },
    init: function (el) {
      el.addEventListener('click', async function (e) {
        if (e.target.closest('[data-reload]')) return loadMine(el, true);
        var cb = e.target.closest('[data-cancel]');
        if (cb) {
          if (!(await UI.confirm({ title: 'Batalkan pengajuan?', message: 'Pengajuan akan dibatalkan dan tidak diproses admin.', okText: 'Ya, batalkan', danger: true }))) return;
          UI.busyBtn(cb, true, 'Membatalkan…');
          var r = await App.api('communityCancel', { request_id: cb.getAttribute('data-cancel') });
          if (!r.success) { UI.busyBtn(cb, false); return UI.toast(r.message, 'err'); }
          UI.toast(r.message || 'Pengajuan dibatalkan.', 'ok'); loadMine(el, true);
        }
      });
      el.addEventListener('change', async function (e) {
        if (e.target.id !== 'cm-file') return;
        var f = e.target.files && e.target.files[0], form = $('[data-aform]', el); if (!f) return;
        UI.fieldError(form, 'cm-file', '');
        try {
          M.bukti = await App.compressImage(f, 1400, 0.82);
          var img = $('[data-prev]', el); img.src = M.bukti; img.hidden = false; $('[data-upload-lbl] span', el).textContent = 'Ganti foto';
        } catch (err) { M.bukti = ''; UI.fieldError(form, 'cm-file', err.message); }
      });
      el.addEventListener('submit', async function (e) {
        e.preventDefault();
        var f = e.target, btn = $('[type=submit]', f);
        if (f.matches('[data-rform]')) {
          UI.clearErrors(f);
          var kode = $('#cm-kode', f).value.trim();
          if (!kode) { UI.fieldError(f, 'cm-kode', 'Masukkan kode redeem.'); return $('#cm-kode', f).focus(); }
          UI.busyBtn(btn, true, 'Menukar…');
          var rr = await App.api('communityRedeem', { kode: kode });
          UI.busyBtn(btn, false);
          if (!rr.success) return UI.formError(f, rr.message);
          $('#cm-kode', f).value = ''; M.prefill = ''; UI.toast(rr.message || 'Kode berhasil ditukar.', 'ok'); App.invalidate('community:mine'); loadMine(el, true);
          return;
        }
        if (!f.matches('[data-aform]')) return;
        UI.clearErrors(f);
        var c = M.d && M.d.config, paid = c && c.mode === 'Paid' && c.price > 0, data = { catatan: $('#cm-note', f).value.trim() };
        if (paid) {
          data.metode = $('#cm-metode', f).value;
          if (!data.metode) { UI.fieldError(f, 'cm-metode', 'Pilih metode pembayaran.'); return $('#cm-metode', f).focus(); }
          if (!M.bukti) { UI.fieldError(f, 'cm-file', 'Unggah foto bukti pembayaran.'); return; }
          data.bukti = M.bukti;
        }
        UI.busyBtn(btn, true, 'Mengirim…');
        var r = await App.api('communityApply', data);
        UI.busyBtn(btn, false);
        if (!r.success) return UI.formError(f, r.message);
        UI.toast(r.message || 'Pengajuan terkirim.', 'ok'); App.invalidate('community:mine'); loadMine(el, true);
      });
    },
    show: function (el, params) {
      $('[data-h1]', el).textContent = lbl();
      var k = params && params.kode ? String(params.kode).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24) : '';
      if (k) M.prefill = k;
      if (M.prefill) $('#cm-kode', el).value = M.prefill;
      loadMine(el, false);
    }
  });

  // ============================================================
  // ADMIN — Community
  // ============================================================
  var A = { tab: 'req', d: null, f: { q: '', src: '', st: '', sort: 'new' } };
  function isAdmin() { return S.user && S.user.role === 'admin'; }
  var TABS = [['req', 'Pengajuan'], ['mon', 'Monitor'], ['kode', 'Kode Redeem'], ['set', 'Pengaturan']];

  Router.register('admin/community', {
    access: ['admin', 'owner'], layout: 'admin', title: 'Community',
    template: function () {
      return '<div class="grid grid-cols-1 gap-5 max-w-5xl"><div class="flex flex-wrap items-start justify-between gap-3"><div><h1 class="font-heading text-2xl font-semibold" data-h1>Community</h1>' +
        '<p class="text-sm text-ink-2">Pengajuan, masa aktif, kode redeem, dan pengaturannya.</p></div>' +
        '<div class="flex flex-wrap gap-2">' + App.Export.bar() + '<button type="button" class="btn btn-outline btn-sm" data-reload aria-label="Segarkan data">' + UI.icon('refresh', 16) + 'Segarkan</button></div></div>' +
        '<div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5" data-sum></div>' +
        '<div class="card"><div class="tabs px-2" role="tablist" aria-label="Bagian Community" data-tabs></div><div class="p-4 sm:p-5" data-panel role="tabpanel"></div></div></div>';
    },
    init: function (el) {
      App.Export.bind($('[data-export-bar]', el), communitySpec);
      el.addEventListener('click', function (e) {
        var t = e.target.closest('[data-tab]');
        if (t) { A.tab = t.getAttribute('data-tab'); paintAdmin(el); return; }
        if (e.target.closest('[data-reload]')) return load(el, true);
        var b;
        if ((b = e.target.closest('[data-decide]'))) return decide(el, b.getAttribute('data-decide'), b.getAttribute('data-act'));
        if ((b = e.target.closest('[data-proof]'))) return proofModal(b.getAttribute('data-proof'));
        if (e.target.closest('[data-newcode]')) return campaignForm(el, null);
        if ((b = e.target.closest('[data-cview]'))) return campaignView(findC(b.getAttribute('data-cview')));
        if ((b = e.target.closest('[data-cedit]'))) return campaignForm(el, findC(b.getAttribute('data-cedit')));
        if ((b = e.target.closest('[data-ctoggle]'))) return campaignToggle(el, findC(b.getAttribute('data-ctoggle')), b);
        if ((b = e.target.closest('[data-copy]'))) { UI.copy(b.getAttribute('data-copy')).then(function (ok) { UI.toast(ok ? 'Kode disalin.' : 'Gagal menyalin.', ok ? 'ok' : 'err'); }); }
      });
      var run = App.debounce(function () { A.f.q = $('#cm-q', el).value.trim().toLowerCase(); paintMon(el); }, 200);
      el.addEventListener('input', function (e) { if (e.target.id === 'cm-q') run(); });
      el.addEventListener('change', function (e) {
        var m = { 'cm-src': 'src', 'cm-st': 'st', 'cm-sort': 'sort' }[e.target.id];
        if (m) { A.f[m] = e.target.value; paintMon(el); }
      });
      el.addEventListener('submit', async function (e) {
        if (!e.target.matches('[data-sform]')) return;
        e.preventDefault();
        var f = e.target, v = function (id) { return $('#' + id, f).value.trim(); }, n = function (id) { return Number(v(id)); };
        UI.clearErrors(f);
        var mode = v('cs-mode'), price = n('cs-price'), days = n('cs-days'), grace = n('cs-grace'), rules = v('cs-rules') ? v('cs-rules').split(/[,\s]+/).filter(Boolean).map(Number) : [];
        if (mode === 'Paid' && !(price > 0)) { UI.fieldError(f, 'cs-price', 'Isi harga lebih dari 0 untuk mode berbayar.'); return $('#cs-price', f).focus(); }
        if (!(days >= 1 && days <= 3650) || Math.floor(days) !== days) { UI.fieldError(f, 'cs-days', 'Isi 1 – 3650 hari.'); return $('#cs-days', f).focus(); }
        if (!(grace >= 0 && grace <= 90) || Math.floor(grace) !== grace) { UI.fieldError(f, 'cs-grace', 'Isi 0 – 90 hari.'); return $('#cs-grace', f).focus(); }
        if (rules.some(function (x) { return !isFinite(x) || x < 0 || x > 90 || Math.floor(x) !== x; }) || rules.length > 6) { UI.fieldError(f, 'cs-rules', 'Isi angka 0 – 90 dipisah koma, maksimal 6.'); return $('#cs-rules', f).focus(); }
        var btn = $('[type=submit]', f); UI.busyBtn(btn, true, 'Menyimpan…');
        var res = await App.api('settingsUpdate', { changes: { community_mode: mode, community_price: price, community_duration_days: days, community_grace_days: grace, reminder_rules: rules } });
        UI.busyBtn(btn, false);
        if (!res.success) return UI.formError(f, res.message);
        App.refreshPublic(); UI.toast('Pengaturan Community disimpan. Berlaku untuk pengajuan berikutnya.', 'ok'); load(el, true);
      });
    },
    show: function (el) {
      $('[data-h1]', el).textContent = lbl();
      load(el, false);
    }
  });

  function communitySpec() {
    var d = A.d; if (!d) { UI.toast('Data belum siap.', 'warn'); return null; }
    var s = d.summary;
    return {
      title: d.label || 'Community', subtitle: 'Pengajuan dan kode redeem', filename: 'community', landscape: true,
      kpi: [['Menunggu', UI.num(s.pending)], ['Aktif', UI.num(s.aktif)], ['Terjadwal', UI.num(s.terjadwal)], ['Berakhir', UI.num(s.kedaluwarsa)]],
      sections: [
        { name: 'Pengajuan', heading: 'Pengajuan & masa aktif', columns: [{ get: function (r) { return UI.fmtDate(r.ts, true); }, label: 'Diajukan', w: 3 }, { key: 'member_id', label: 'ID Member', w: 3 }, { key: 'nama', label: 'Nama', w: 3 }, { key: 'sumber_label', label: 'Sumber', w: 2 }, { key: 'kode', label: 'Kode', w: 2 }, { key: 'status', label: 'Status', w: 2 }, { get: function (r) { return r.start_date ? UI.fmtDate(r.start_date) : ''; }, label: 'Mulai', w: 2 }, { get: function (r) { return r.end_date ? UI.fmtDate(r.end_date) : ''; }, label: 'Berakhir', w: 2 }, { key: 'harga', label: 'Harga', type: 'rp', w: 2 }], rows: d.requests, note: 'Daftar dibatasi pengajuan terbaru yang dimuat server.' },
        { name: 'Kode redeem', heading: 'Kode redeem', columns: [{ key: 'nama', label: 'Nama kode', w: 3 }, { key: 'kode', label: 'Kode', w: 2 }, { key: 'jendela', label: 'Jendela', w: 2 }, { key: 'status', label: 'Status', w: 2 }, { key: 'kuota_klaim', label: 'Kuota', type: 'int' }, { key: 'klaim', label: 'Diklaim', type: 'int' }, { key: 'aktif', label: 'Masih aktif', type: 'int' }], rows: d.campaigns }
      ]
    };
  }
  function load(el, force) {
    var p = $('[data-panel]', el);
    if (!A.d) p.innerHTML = UI.loading('Memuat Community…');
    return App.swr('community:admin', 'communityAdmin', {}, function (d) { A.d = d; paintAdmin(el); }, {
      fresh: 0, force: !!force,
      onError: function (r) { p.innerHTML = errBox(r); }
    });
  }
  function findC(id) { return (A.d.campaigns || []).filter(function (c) { return c.campaign_id === id; })[0]; }

  function paintAdmin(el) {
    var d = A.d, s = d.summary, pend = s.pending;
    $('[data-sum]', el).innerHTML = [['Menunggu', pend, 'clock'], ['Aktif', s.aktif, 'star'], ['Terjadwal', s.terjadwal, 'calendar'], ['Berakhir', s.kedaluwarsa, 'power']].map(function (x) {
      return '<div class="card p-3.5"><div class="text-xs font-semibold text-ink-2 flex items-center gap-1.5">' + UI.icon(x[2], 14, 'text-primary') + x[0] + '</div><div class="font-heading text-xl sm:text-2xl font-semibold tnum mt-1">' + UI.num(x[1]) + '</div></div>';
    }).join('') + '<div class="col-span-full text-xs text-ink-2">Yang aktif: berbayar ' + UI.num(s.paid) + ' · gratis ' + UI.num(s.free) + ' · lewat kode redeem ' + UI.num(s.redeem) + '</div>';
    $('[data-tabs]', el).innerHTML = TABS.map(function (t) {
      return '<button type="button" role="tab" class="tab" data-tab="' + t[0] + '" aria-selected="' + (A.tab === t[0]) + '">' + t[1] + (t[0] === 'req' && pend ? ' <span class="nbadge" style="position:static;display:inline-flex">' + pend + '</span>' : '') + '</button>';
    }).join('');
    if (A.tab === 'req') paintReq(el); else if (A.tab === 'mon') monShell(el); else if (A.tab === 'kode') paintKode(el); else paintSet(el);
  }

  // ---- Pengajuan
  function reqCard(r, adm) {
    var pay = r.pay;
    return '<li class="card p-3.5 grid gap-2"><div class="flex flex-wrap items-center gap-x-2 gap-y-1"><b class="text-sm">' + esc(r.nama) + '</b><span class="font-mono tnum text-xs text-ink-2">' + esc(r.member_id) + '</span>' +
      UI.chip(srcLabel(r), srcKind(r)) + (r.jenis === 'renewal' ? UI.chip('Perpanjangan', 'neutral') : '') + '<span class="text-xs text-ink-2 ml-auto">' + UI.fmtDate(r.ts, true) + '</span></div>' +
      '<div class="text-sm">' + durText(r.durasi_hari) + (r.sumber === 'Manual' && r.mode === 'Paid' ? ' · ' + UI.rp(r.harga) : '') + (r.kode ? ' · <span class="font-mono tnum">' + esc(r.kode) + '</span>' : '') + (r.wa ? ' · ' + esc(r.wa) : '') + '</div>' +
      (pay ? '<div class="text-xs text-ink-2">Bayar via ' + esc(pay.metode) + ' · ' + UI.rp(pay.nominal) + '</div>' : '') +
      (r.catatan_member ? '<div class="text-xs text-ink-2">Catatan member: “' + esc(r.catatan_member) + '”</div>' : '') +
      '<div class="flex flex-wrap gap-2">' + (pay && pay.ada_bukti ? '<button type="button" class="btn btn-outline btn-sm" data-proof="' + esc(pay.payment_id) + '">' + UI.icon('image', 16) + 'Lihat bukti</button>' : '') +
      (adm ? '<button type="button" class="btn btn-primary btn-sm" data-decide="' + esc(r.request_id) + '" data-act="approve">' + UI.icon('check', 16) + 'Setujui</button>' +
        '<button type="button" class="btn btn-outline btn-sm" data-decide="' + esc(r.request_id) + '" data-act="reject">Tolak</button>' : '') + '</div></li>';
  }
  function paintReq(el) {
    var list = A.d.requests.filter(function (r) { return r.status === 'Pending'; }).reverse(), adm = isAdmin();
    $('[data-panel]', el).innerHTML = (adm ? '' : '<p class="text-xs text-ink-2 mb-3">Owner hanya dapat melihat. Persetujuan dilakukan Admin.</p>') +
      (list.length ? '<ul class="grid gap-2">' + list.map(function (r) { return reqCard(r, adm); }).join('') + '</ul>' :
        UI.empty({ icon: 'check', title: 'Tidak ada pengajuan menunggu', text: 'Pengajuan baru dari Member akan muncul di sini dan dikabari lewat WhatsApp.' }));
  }

  function proofInto(box, pid) {
    box.innerHTML = UI.loading('Memuat bukti…');
    App.api('communityProofView', { payment_id: pid }, { silent: true }).then(function (r) {
      if (!r.success) { box.innerHTML = '<div class="p-4 text-sm text-center text-ink-2">' + esc(r.message) + '</div>'; return; }
      box.innerHTML = '<img class="proof-img" alt="Bukti pembayaran" src="' + r.data.data_url + '">';
    });
  }
  function proofModal(pid) {
    var m = UI.modal({ title: 'Bukti pembayaran', wide: true, body: '<div class="rounded-lg bg-tint min-h-52 grid place-items-center overflow-hidden" data-img></div>' });
    proofInto($('[data-img]', m.el), pid);
  }

  function decide(el, rid, act) {
    var r = A.d.requests.filter(function (x) { return x.request_id === rid; })[0]; if (!r) return;
    var approve = act === 'approve', paid = approve && r.sumber === 'Manual' && r.mode === 'Paid' && r.pay && r.durasi_hari > 0, t = todayYmd();
    var m = UI.modal({
      title: (approve ? 'Setujui ' : 'Tolak ') + 'pengajuan', wide: paid,
      body: '<form data-dform novalidate class="grid gap-3"><div class="' + (paid ? 'grid md:grid-cols-[1fr_18rem] gap-4' : '') + '">' +
        (paid ? '<div class="rounded-lg bg-tint min-h-48 grid place-items-center overflow-hidden" data-img></div>' : '') +
        '<div class="grid gap-3 content-start"><div class="text-sm"><b>' + esc(r.nama) + '</b> <span class="font-mono tnum text-xs text-ink-2">' + esc(r.member_id) + '</span><br>' + srcLabel(r) + ' · ' + durText(r.durasi_hari) +
        (r.kode ? ' · <span class="font-mono tnum">' + esc(r.kode) + '</span>' : '') + (r.pay ? '<br>' + esc(r.pay.metode) + ' · ' + UI.rp(r.pay.nominal) : '') + '</div>' +
        (paid ? UI.field({ id: 'dc-tgl', label: 'Tanggal pembayaran', type: 'date', value: t, min: addDays(t, -60), max: t, required: true, hint: r.jenis === 'renewal' ? 'Perpanjangan dimulai setelah masa aktif sekarang berakhir.' : 'Masa aktif dihitung dari tanggal ini.' }) : '') +
        UI.field({ id: 'dc-note', label: approve ? 'Catatan (opsional)' : 'Alasan penolakan', required: !approve, maxlength: 200, placeholder: approve ? '' : 'mis. Bukti tidak terbaca' }) + '</div></div>' +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button>' +
        '<button type="submit" class="btn ' + (approve ? 'btn-primary' : 'btn-danger') + '">' + (approve ? 'Setujui' : 'Tolak pengajuan') + '</button></div></form>'
    });
    if (paid) proofInto($('[data-img]', m.el), r.pay.payment_id);
    var f = $('[data-dform]', m.el);
    f.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(f);
      var note = $('#dc-note', f).value.trim();
      if (!approve && note.length < 3) { UI.fieldError(f, 'dc-note', 'Tulis alasan penolakan (minimal 3 huruf).'); return $('#dc-note', f).focus(); }
      var body = { request_id: rid, keputusan: act, catatan: note };
      if (paid) { body.tanggal_bayar = $('#dc-tgl', f).value; if (!body.tanggal_bayar) { UI.fieldError(f, 'dc-tgl', 'Isi tanggal pembayaran.'); return; } }
      var btn = $('[type=submit]', f); UI.busyBtn(btn, true, 'Menyimpan…');
      var res = await App.api('communityDecide', body);
      UI.busyBtn(btn, false);
      if (!res.success) return UI.formError(f, res.message);
      m.close(true); UI.toast(res.message, 'ok'); load(el, true);
    });
  }

  // ---- Monitor
  function monShell(el) {
    var f = A.f, p = $('[data-panel]', el);
    p.innerHTML = '<div class="grid gap-2 sm:grid-cols-[1fr_8rem_8rem_12rem] mb-3"><div><label class="label" for="cm-q">Cari</label><input class="input" type="search" id="cm-q" placeholder="Nama, Member ID, atau kode" autocomplete="off" value="' + esc(f.q) + '"></div>' +
      UI.select({ id: 'cm-src', label: 'Sumber', value: f.src, options: [{ value: '', label: 'Semua' }, { value: 'Paid', label: 'Berbayar' }, { value: 'Free', label: 'Gratis' }, { value: 'Redeem', label: 'Kode redeem' }] }) +
      UI.select({ id: 'cm-st', label: 'Status', value: f.st, options: [{ value: '', label: 'Semua' }, { value: 'Pending', label: 'Menunggu' }, { value: 'Aktif', label: 'Aktif' }, { value: 'Terjadwal', label: 'Terjadwal' }, { value: 'Kedaluwarsa', label: 'Berakhir' }, { value: 'Rejected', label: 'Ditolak' }, { value: 'Dibatalkan', label: 'Dibatalkan' }] }) +
      UI.select({ id: 'cm-sort', label: 'Urutkan', value: f.sort, options: [{ value: 'new', label: 'Terbaru' }, { value: 'left', label: 'Sisa waktu terdekat' }, { value: 'name', label: 'Nama A–Z' }] }) +
      '</div><div data-mon></div>';
    paintMon(el);
  }
  function paintMon(el) {
    var f = A.f, box = $('[data-mon]', el); if (!box) return;
    var rows = A.d.requests.filter(function (r) {
      if (f.src && r.sumber_label !== f.src) return false;
      if (f.st && r.status !== f.st) return false;
      if (f.q && (r.nama + ' ' + r.member_id + ' ' + (r.kode || '')).toLowerCase().indexOf(f.q) < 0) return false;
      return true;
    });
    if (f.sort === 'left') rows.sort(function (a, b) { var x = a.sisa_hari === null ? 1e9 : a.sisa_hari, y = b.sisa_hari === null ? 1e9 : b.sisa_hari; return x - y; });
    else if (f.sort === 'name') rows.sort(function (a, b) { return String(a.nama).localeCompare(String(b.nama), 'id'); });
    var cut = rows.slice(0, 200);
    box.innerHTML = '<div class="text-xs text-ink-2 mb-2">' + UI.num(rows.length) + ' pengajuan' + (rows.length > cut.length ? ' · menampilkan 200 pertama, persempit dengan filter' : '') + '</div>' +
      (cut.length ? '<ul class="grid gap-2">' + cut.map(monRow).join('') + '</ul>' : UI.empty({ icon: 'search', title: 'Tidak ada yang cocok', text: 'Ubah kata kunci atau filter.' }));
  }
  function monRow(r) {
    var left = r.status === 'Aktif' ? (r.end_date ? UI.chip(leftText(r.sisa_hari), leftKind(r.sisa_hari), 'clock') : UI.chip('Tanpa batas', 'ok')) : '';
    return '<li class="card p-3 grid gap-1 sm:grid-cols-[1fr_auto] sm:items-center"><div class="min-w-0"><div class="flex flex-wrap items-center gap-x-2 gap-y-1"><b class="text-sm">' + esc(r.nama) + '</b><span class="font-mono tnum text-xs text-ink-2">' + esc(r.member_id) + '</span>' +
      stChip(r.status) + UI.chip(srcLabel(r), srcKind(r)) + (r.jenis === 'renewal' ? UI.chip('Perpanjangan', 'neutral') : '') + '</div>' +
      '<div class="text-xs text-ink-2 mt-0.5">' + durText(r.durasi_hari) + (r.kode ? ' · <span class="font-mono tnum">' + esc(r.kode) + '</span>' : '') +
      (r.start_date ? ' · ' + UI.fmtDate(r.start_date) + ' → ' + (r.end_date ? UI.fmtDate(r.end_date) : 'tanpa batas') : ' · diajukan ' + UI.fmtDate(r.ts)) + '</div></div><div class="sm:text-right">' + left + '</div></li>';
  }

  // ---- Kode redeem
  function claimLink(kode) { return location.origin + location.pathname + '#/community?kode=' + encodeURIComponent(kode); }
  function paintKode(el) {
    var adm = isAdmin(), cs = A.d.campaigns;
    $('[data-panel]', el).innerHTML = '<div class="flex flex-wrap items-center justify-between gap-2 mb-3"><p class="text-sm text-ink-2">Kode dibagikan lewat poster, kasir, atau pesan. Satu akun hanya bisa menukar satu kali per kode.</p>' +
      (adm ? '<button type="button" class="btn btn-primary" data-newcode>' + UI.icon('plus', 16) + 'Buat kode</button>' : '') + '</div>' +
      (cs.length ? '<ul class="grid gap-3 md:grid-cols-2">' + cs.map(function (c) { return campaignCard(c, adm); }).join('') + '</ul>' :
        UI.empty({ icon: 'tag', title: 'Belum ada kode redeem', text: adm ? 'Buat kode untuk promo atau event, lalu bagikan ke Member.' : 'Admin belum membuat kode redeem.' }));
  }
  function campaignCard(c, adm) {
    var win = c.jendela === 'Berlaku', quota = c.kuota_klaim ? UI.num(c.klaim) + ' / ' + UI.num(c.kuota_klaim) : UI.num(c.klaim) + ' / tak terbatas';
    return '<li class="card p-4 grid gap-2 content-start"><div class="flex flex-wrap items-center gap-1.5"><b class="font-heading text-lg mr-auto">' + esc(c.nama) + '</b>' +
      UI.chip(c.status === 'Aktif' ? 'Aktif' : 'Nonaktif', c.status === 'Aktif' ? 'ok' : 'neutral') + (c.status === 'Aktif' && !win ? UI.chip('Di luar jadwal', 'warn') : '') + '</div>' +
      '<div class="flex items-center gap-2"><span class="font-mono tnum text-lg font-bold tracking-wider">' + esc(c.kode) + '</span><button type="button" class="btn btn-ghost btn-icon" data-copy="' + esc(c.kode) + '" aria-label="Salin kode ' + esc(c.kode) + '">' + UI.icon('copy', 18) + '</button></div>' +
      '<dl class="kv" style="grid-template-columns:6.5rem 1fr"><dt>Masa aktif</dt><dd>' + UI.num(c.durasi_nilai) + ' ' + esc(c.durasi_satuan) + (c.durasi_satuan === 'bulan' ? ' (' + UI.num(c.durasi_hari) + ' hari)' : '') + '</dd>' +
      '<dt>Berlaku</dt><dd>' + (c.berlaku_dari || c.berlaku_sampai ? esc(c.berlaku_dari || 'sekarang') + ' → ' + esc(c.berlaku_sampai || 'tanpa akhir') : 'Kapan saja') + '</dd>' +
      '<dt>Klaim</dt><dd class="tnum">' + quota + ' · ' + UI.num(c.aktif) + ' masih aktif</dd></dl>' +
      (!win ? '<div class="text-xs text-ink-2">' + esc(c.jendela) + '</div>' : '') +
      '<div class="flex flex-wrap gap-2 pt-1"><button type="button" class="btn btn-outline btn-sm" data-cview="' + esc(c.campaign_id) + '">' + UI.icon('barcode', 16) + 'Detail & QR</button>' +
      (adm ? '<button type="button" class="btn btn-outline btn-sm" data-cedit="' + esc(c.campaign_id) + '">' + UI.icon('pencil', 16) + 'Ubah</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-ctoggle="' + esc(c.campaign_id) + '">' + (c.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan') + '</button>' : '') + '</div></li>';
  }
  function campaignView(c) {
    if (!c) return;
    var link = claimLink(c.kode), qr = '';
    try { qr = window.QR.svg(link, { label: 'QR kode ' + c.kode, size: 176 }); } catch (e) { qr = '<div class="text-xs text-ink-2">QR tidak dapat dibuat.</div>'; }
    UI.modal({
      title: c.nama, wide: true,
      body: '<div class="grid gap-4"><div class="grid sm:grid-cols-2 gap-4"><div class="bg-white rounded-md p-4 border divider grid gap-2 content-center"><div class="text-center text-xs text-ink-2">Barcode kode (untuk kasir)</div>' +
        window.Barcode.svg(c.kode, { height: 80, cssHeight: '90px' }) + '<div class="text-center font-mono tnum text-lg font-bold tracking-wider text-black">' + esc(c.kode) + '</div></div>' +
        '<div class="bg-white rounded-md p-4 border divider grid gap-2 justify-items-center"><div class="text-xs text-ink-2">QR (dipindai kamera HP, langsung terisi)</div>' + qr + '</div></div>' +
        '<div class="text-xs text-ink-2 break-all">Tautan: ' + esc(link) + '</div>' +
        '<div><h3 class="font-heading text-lg font-semibold mb-2">Yang sudah menukar (' + UI.num(c.klaim) + ')</h3>' +
        (c.members.length ? '<ul class="grid gap-1.5 max-h-64 overflow-auto">' + c.members.map(function (m) {
          return '<li class="card-flat px-3 py-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"><b>' + esc(m.nama) + '</b><span class="font-mono tnum text-xs text-ink-2">' + esc(m.member_id) + '</span>' + stChip(m.status) +
            '<span class="text-xs text-ink-2 ml-auto">' + UI.fmtDate(m.waktu, true) + (m.end_date ? ' · sampai ' + UI.fmtDate(m.end_date) : '') + '</span></li>';
        }).join('') + '</ul>' : '<p class="text-sm text-ink-2">Belum ada yang menukar kode ini.</p>') + '</div></div>'
    });
  }
  async function campaignToggle(el, c, btn) {
    if (!c) return;
    var to = c.status === 'Aktif' ? 'Nonaktif' : 'Aktif';
    UI.busyBtn(btn, true, '…');
    var r = await App.api('campaignSave', { campaign_id: c.campaign_id, nama: c.nama, berlaku_dari: c.berlaku_dari, berlaku_sampai: c.berlaku_sampai, kuota_klaim: c.kuota_klaim, status: to });
    UI.busyBtn(btn, false);
    if (!r.success) return UI.toast(r.message, 'err');
    UI.toast(to === 'Aktif' ? 'Kode diaktifkan.' : 'Kode dinonaktifkan.', 'ok'); load(el, true);
  }
  function campaignForm(el, c) {
    var edit = !!c;
    var m = UI.modal({
      title: edit ? 'Ubah kode redeem' : 'Buat kode redeem',
      body: '<form data-cform novalidate class="grid gap-3">' + UI.field({ id: 'cf-nama', label: 'Nama promo', required: true, maxlength: 80, value: edit ? c.nama : '', placeholder: 'mis. Promo Ulang Tahun' }) +
        (edit ? '<div class="text-xs text-ink-2">Kode <b class="font-mono">' + esc(c.kode) + '</b> dan masa aktif (' + UI.num(c.durasi_nilai) + ' ' + esc(c.durasi_satuan) + ') tidak bisa diubah karena sudah dijanjikan ke pengklaim.</div>' :
          '<div class="grid grid-cols-[1fr_8rem] gap-3">' + UI.field({ id: 'cf-nilai', label: 'Masa aktif', type: 'number', required: true, value: '30', min: 1, inputmode: 'numeric' }) +
          UI.select({ id: 'cf-satuan', label: 'Satuan', value: 'hari', options: [{ value: 'hari', label: 'hari' }, { value: 'bulan', label: 'bulan (30 hari)' }] }) + '</div>') +
        '<div class="grid sm:grid-cols-2 gap-3">' + UI.field({ id: 'cf-dari', label: 'Berlaku dari (opsional)', type: 'date', value: edit ? c.berlaku_dari : '' }) + UI.field({ id: 'cf-sampai', label: 'Berlaku sampai (opsional)', type: 'date', value: edit ? c.berlaku_sampai : '' }) + '</div>' +
        UI.field({ id: 'cf-kuota', label: 'Kuota klaim', type: 'number', value: edit && c.kuota_klaim ? String(c.kuota_klaim) : '', min: 0, inputmode: 'numeric', placeholder: 'Kosongkan = tak terbatas', hint: edit && c.klaim ? 'Sudah ' + UI.num(c.klaim) + ' klaim; kuota tidak boleh di bawahnya.' : 'Klaim yang ditolak/dibatalkan tidak mengembalikan kuota.' }) +
        '<div class="divide-y divider">' + UI.switchRow({ id: 'cf-aktif', label: 'Kode aktif', hint: 'Matikan untuk menghentikan penukaran sementara.', checked: edit ? c.status === 'Aktif' : true }) + '</div>' +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">' + (edit ? 'Simpan' : 'Buat kode') + '</button></div></form>'
    });
    var f = $('[data-cform]', m.el);
    f.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(f);
      var nama = $('#cf-nama', f).value.trim(), dari = $('#cf-dari', f).value, sampai = $('#cf-sampai', f).value, kuota = $('#cf-kuota', f).value.trim();
      if (nama.length < 2) { UI.fieldError(f, 'cf-nama', 'Isi nama promo.'); return $('#cf-nama', f).focus(); }
      if (dari && sampai && sampai < dari) { UI.fieldError(f, 'cf-sampai', 'Tidak boleh sebelum tanggal mulai.'); return; }
      if (kuota && (!(Number(kuota) >= 0) || Math.floor(Number(kuota)) !== Number(kuota))) { UI.fieldError(f, 'cf-kuota', 'Isi bilangan bulat ≥ 0.'); return; }
      var body = { nama: nama, berlaku_dari: dari, berlaku_sampai: sampai, kuota_klaim: kuota ? Number(kuota) : 0, status: $('#cf-aktif', f).checked ? 'Aktif' : 'Nonaktif' };
      if (edit) body.campaign_id = c.campaign_id;
      else {
        var nilai = Number($('#cf-nilai', f).value);
        if (!(nilai >= 1) || Math.floor(nilai) !== nilai) { UI.fieldError(f, 'cf-nilai', 'Isi bilangan bulat ≥ 1.'); return $('#cf-nilai', f).focus(); }
        body.durasi_nilai = nilai; body.durasi_satuan = $('#cf-satuan', f).value;
      }
      var btn = $('[type=submit]', f); UI.busyBtn(btn, true, 'Menyimpan…');
      var r = await App.api('campaignSave', body);
      UI.busyBtn(btn, false);
      if (!r.success) return UI.formError(f, r.message);
      m.close(true); UI.toast(edit ? r.message : r.message + ' Kode: ' + r.data.kode, 'ok'); load(el, true);
    });
  }

  // ---- Pengaturan
  function paintSet(el) {
    var c = A.d.config, adm = isAdmin();
    var h = '<form data-sform novalidate class="grid gap-3 max-w-xl"><div><h2 class="font-heading text-lg font-semibold">Aturan ' + esc(A.d.label) + '</h2><p class="text-sm text-ink-2">Berlaku untuk pengajuan berikutnya. Yang sudah disetujui tidak berubah.</p></div>' +
      UI.select({ id: 'cs-mode', label: 'Mode pendaftaran', value: c.mode, disabled: !adm, options: [{ value: 'Free', label: 'Gratis — tanpa batas waktu, disetujui admin' }, { value: 'Paid', label: 'Berbayar — bukti bayar & masa aktif' }] }) +
      '<div class="grid grid-cols-2 gap-3">' + UI.field({ id: 'cs-price', label: 'Harga (Rp)', type: 'number', value: String(c.price), min: 0, inputmode: 'numeric', disabled: !adm }) + UI.field({ id: 'cs-days', label: 'Masa aktif (hari)', type: 'number', value: String(c.duration_days), min: 1, inputmode: 'numeric', disabled: !adm }) + '</div>' +
      UI.field({ id: 'cs-grace', label: 'Toleransi setelah berakhir (hari)', type: 'number', value: String(c.grace_days), min: 0, inputmode: 'numeric', disabled: !adm, hint: '0 = langsung turun ke Member saat masa aktif habis.' }) +
      UI.field({ id: 'cs-rules', label: 'Pengingat sebelum berakhir (hari)', value: (c.reminder_rules || []).join(', '), placeholder: '7, 3, 1', inputmode: 'numeric', disabled: !adm, hint: 'Pisahkan dengan koma, maksimal 6. Dikirim lewat WhatsApp sekali per hari-H.' }) +
      '<div class="text-xs text-ink-2">Nama tingkat ("' + esc(A.d.label) + '") diubah di Pengaturan → Nama.</div><div data-form-error></div>' +
      (adm ? '<div><button type="submit" class="btn btn-primary">Simpan aturan</button></div>' : '<div class="text-xs text-ink-2">Hanya Admin yang dapat mengubah aturan.</div>') + '</form>';
    $('[data-panel]', el).innerHTML = h;
  }
})();
