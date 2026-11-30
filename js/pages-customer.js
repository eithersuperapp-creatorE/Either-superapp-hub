/**
 * pages-customer.js — Kartu Member (W-14) dan Akun (semua peran).
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;

  // ============================================================
  // KARTU MEMBER
  // ============================================================
  function cardHtml(u, s) {
    var level = App.label('customer', u.membership_level), isComm = u.membership_level === 'Community';
    return '<div class="member-card p-4 sm:p-6 flex flex-col justify-between" data-card>' +
      '<div class="relative z-10 flex items-center justify-between gap-2">' +
      '<div class="flex items-center gap-2 min-w-0">' + UI.logo(34, 'rounded-md bg-white/90 p-0.5') + '<span class="font-heading font-semibold truncate">' + esc((s && s.brand_name) || (s && s.app_name) || '') + '</span></div>' +
      '<span class="chip ' + (isComm ? 'chip-apricot' : 'chip-butter') + '">' + UI.icon('star', 12) + esc(level) + '</span></div>' +
      '<div class="relative z-10"><div class="font-heading text-lg sm:text-2xl font-semibold leading-tight truncate">' + esc(u.nama) + '</div>' +
      '<div class="font-mono tnum text-xs sm:text-sm tracking-wider text-white/85 mt-0.5">' + esc(u.member_id) + '</div></div>' +
      '<div class="relative z-10 barcode-strip">' + window.Barcode.svg(u.member_id, { height: 50, cssHeight: '40px' }) +
      '<div class="text-center font-mono tnum text-[10px] tracking-[.2em] mt-0.5">' + esc(u.member_id) + '</div></div></div>';
  }

  function paintCard(el) {
    var u = S.user, s = S.settings || {};
    UI.$('[data-card-slot]', el).innerHTML = cardHtml(u, s);
    UI.$('[data-points]', el).textContent = UI.num(u.points_balance);
    UI.$('[data-level]', el).textContent = App.label('customer', u.membership_level);
    UI.$('[data-community-lbl]', el).textContent = App.label('customer', 'Community');
    var sub = UI.$('[data-level-sub]', el);
    sub.hidden = !(u.membership_level === 'Community' && u.community_end);
    sub.textContent = sub.hidden ? '' : 'sampai ' + UI.fmtDate(u.community_end);
    var pts = UI.$('[data-points-box]', el);
    pts.hidden = s.points_system_enabled === false;
  }

  function enlarge() {
    var u = S.user;
    UI.modal({
      title: 'Barcode Member', wide: false,
      body: '<p class="text-sm text-ink-2 mb-3">Tunjukkan ke kasir untuk dipindai. Naikkan kecerahan layar bila sulit terbaca.</p>' +
        '<div class="bg-white rounded-md p-4 border divider">' + window.Barcode.svg(u.member_id, { height: 90, cssHeight: '130px' }) +
        '<div class="text-center font-mono tnum text-lg font-bold tracking-[.25em] mt-2 text-black">' + esc(u.member_id) + '</div></div>' +
        '<div class="mt-4 text-center font-semibold text-ink">' + esc(u.nama) + '</div>'
    });
  }

  function printCard(el) {
    var root = UI.$('#print-root');
    root.innerHTML = UI.$('[data-card]', el).outerHTML;
    document.body.classList.add('printing-card');
    var clean = function () { document.body.classList.remove('printing-card'); root.innerHTML = ''; window.removeEventListener('afterprint', clean); };
    window.addEventListener('afterprint', clean);
    setTimeout(function () { window.print(); setTimeout(clean, 1500); }, 60);
  }

  Router.register('card', {
    access: ['customer'], layout: 'customer', title: 'Kartu Member',
    template: function () {
      return '<div class="max-w-xl mx-auto grid gap-5">' +
        '<div><h1 class="font-heading text-2xl font-semibold">Kartu Member</h1><p class="text-sm text-ink-2">Tunjukkan barcode ini ke kasir untuk mengumpulkan poin.</p></div>' +
        '<div data-card-slot></div>' +
        '<div class="flex flex-wrap gap-2"><button class="btn btn-primary" type="button" data-enlarge>' + UI.icon('maximize', 16) + 'Perbesar barcode</button>' +
        '<button class="btn btn-outline" type="button" data-print>' + UI.icon('printer', 16) + 'Cetak / Simpan PDF</button>' +
        '<a class="btn btn-outline" href="#/points" data-points-link>' + UI.icon('star', 16) + 'Riwayat poin</a>' +
        '<a class="btn btn-outline" href="#/community" data-community-link>' + UI.icon('users', 16) + '<span data-community-lbl>Community</span></a>' +
        '<a class="btn btn-outline" href="#/articles">' + UI.icon('list', 16) + 'Artikel</a>' +
        '<a class="btn btn-outline" href="#/tickets">' + UI.icon('tag', 16) + 'Tiket Saya</a></div>' +
        '<div class="grid grid-cols-2 gap-3"><div class="card p-4" data-points-box><div class="text-xs font-semibold text-ink-2 flex items-center gap-1.5">' + UI.icon('star', 14, 'text-primary') + 'Saldo poin</div><div class="font-heading text-3xl font-semibold tnum mt-1" data-points>0</div></div>' +
        '<div class="card p-4"><div class="text-xs font-semibold text-ink-2 flex items-center gap-1.5">' + UI.icon('idCard', 14, 'text-primary') + 'Status</div><div class="font-heading text-xl font-semibold mt-2" data-level>Member</div><div class="text-xs text-ink-2 mt-0.5" data-level-sub hidden></div></div></div>' +
        '</div>';
    },
    init: function (el) {
      UI.$('[data-enlarge]', el).addEventListener('click', enlarge);
      UI.$('[data-print]', el).addEventListener('click', function () { printCard(el); });
    },
    show: function (el) {
      paintCard(el);
      // segarkan poin/level di latar; render ulang hanya bila berubah
      App.swr('me', 'me', {}, function (d, fromCache) {
        if (fromCache) return;
        App.setUser(d.user); paintCard(el);
      }, { fresh: 30000 });
    }
  });

  // ============================================================
  // AKUN (semua peran)
  // ============================================================
  Router.register('account', {
    access: 'auth', layout: function (u) { return u && (u.role === 'customer' || u.role === 'investor') ? 'customer' : 'admin'; }, title: 'Akun Saya',
    template: function () {
      return '<div class="max-w-2xl mx-auto grid gap-5">' +
        '<div class="flex items-center gap-4"><div class="w-14 h-14 rounded-full bg-primary text-on-primary font-heading text-2xl font-semibold grid place-items-center shrink-0" data-avatar></div>' +
        '<div class="min-w-0"><h1 class="font-heading text-2xl font-semibold truncate" data-name></h1><div class="flex flex-wrap items-center gap-2 mt-1" data-meta></div></div></div>' +
        '<section class="card p-5 sm:p-6" aria-labelledby="ac-h1"><h2 id="ac-h1" class="font-heading text-lg font-semibold mb-4">Profil</h2>' +
        '<form novalidate data-profile class="grid gap-4">' +
        UI.field({ id: 'ac-nama', label: 'Nama lengkap', autocomplete: 'name', required: true, maxlength: 60 }) +
        UI.field({ id: 'ac-email', label: 'Email', type: 'email', readonly: true, hint: 'Email dipakai untuk masuk dan tidak dapat diubah di sini.' }) +
        '<div data-member-row>' + UI.field({ id: 'ac-mid', label: 'ID Member', readonly: true }) + '</div>' +
        UI.field({ id: 'ac-wa', label: 'Nomor WhatsApp', type: 'tel', autocomplete: 'tel', inputmode: 'tel', placeholder: '0812 3456 7890', maxlength: 20 }) +
        '<div data-form-error></div><div><button class="btn btn-primary" type="submit">Simpan profil</button></div></form></section>' +
        '<section class="card p-5 sm:p-6" aria-labelledby="ac-h2"><h2 id="ac-h2" class="font-heading text-lg font-semibold mb-1">Keamanan</h2>' +
        '<p class="text-sm text-ink-2 mb-4">Mengganti password akan mengeluarkan perangkat lain.</p>' +
        '<form novalidate data-pw class="grid gap-4">' +
        UI.password({ id: 'ac-cur', label: 'Password saat ini', autocomplete: 'current-password', required: true, maxlength: 100 }) +
        UI.password({ id: 'ac-new', label: 'Password baru', autocomplete: 'new-password', required: true, hint: 'Minimal 8 karakter dan memuat angka.', maxlength: 100 }) +
        UI.password({ id: 'ac-new2', label: 'Ulangi password baru', autocomplete: 'new-password', required: true, maxlength: 100 }) +
        '<div data-form-error></div><div><button class="btn btn-primary" type="submit">Ganti password</button></div></form></section>' +
        '<section class="card p-5 sm:p-6" aria-labelledby="ac-h3"><h2 id="ac-h3" class="font-heading text-lg font-semibold mb-3">Sesi</h2>' +
        '<div class="flex flex-col sm:flex-row gap-2"><button class="btn btn-outline" type="button" data-logout>' + UI.icon('logout', 16) + 'Keluar</button>' +
        '<button class="btn btn-ghost" type="button" data-logout-all>' + UI.icon('shield', 16) + 'Keluar dari semua perangkat</button></div></section></div>';
    },
    init: function (el) {
      var pf = UI.$('[data-profile]', el), pw = UI.$('[data-pw]', el);

      pf.addEventListener('submit', async function (e) {
        e.preventDefault(); UI.clearErrors(pf);
        var nama = UI.$('#ac-nama', el).value.trim(), wa = UI.$('#ac-wa', el).value.trim();
        if (nama.length < 2) { UI.fieldError(pf, 'ac-nama', 'Nama minimal 2 karakter.'); return UI.$('#ac-nama', el).focus(); }
        if (wa && wa.replace(/\D/g, '').length < 9) { UI.fieldError(pf, 'ac-wa', 'Nomor WhatsApp terlalu pendek.'); return UI.$('#ac-wa', el).focus(); }
        var btn = UI.$('button[type=submit]', pf); UI.busyBtn(btn, true, 'Menyimpan…');
        var res = await App.api('profileUpdate', { nama: nama, wa: wa });
        UI.busyBtn(btn, false);
        if (!res.success) return UI.formError(pf, res.message);
        App.setUser(Object.assign({}, S.user, res.data.user));
        fill(el); UI.toast('Profil diperbarui.', 'ok');
      });

      pw.addEventListener('submit', async function (e) {
        e.preventDefault(); UI.clearErrors(pw);
        var cur = UI.$('#ac-cur', el).value, nw = UI.$('#ac-new', el).value, nw2 = UI.$('#ac-new2', el).value, first = null;
        function bad(id, m) { UI.fieldError(pw, id, m); if (!first) first = id; }
        if (!cur) bad('ac-cur', 'Isi password saat ini.');
        if (nw.length < 8 || !/\d/.test(nw)) bad('ac-new', 'Minimal 8 karakter dan memuat angka.');
        else if (nw === cur) bad('ac-new', 'Password baru harus berbeda dari yang lama.');
        else if (nw !== nw2) bad('ac-new2', 'Password tidak sama.');
        if (first) return UI.$('#' + first, el).focus();
        var btn = UI.$('button[type=submit]', pw); UI.busyBtn(btn, true, 'Menyimpan…');
        var res = await App.api('passwordChange', { current: cur, next: nw });
        UI.busyBtn(btn, false);
        if (!res.success) return UI.formError(pw, res.message);
        pw.reset(); App.setSession(res.data);
        UI.toast('Password diperbarui. Perangkat lain dikeluarkan.', 'ok');
      });

      UI.$('[data-logout]', el).addEventListener('click', function () { App.logout(); });
      UI.$('[data-logout-all]', el).addEventListener('click', async function () {
        var yes = await UI.confirm({ title: 'Keluar dari semua perangkat?', message: 'Semua sesi akan diakhiri, termasuk di perangkat ini. Anda perlu masuk lagi.', okText: 'Ya, keluarkan semua' });
        if (!yes) return;
        var res = await App.api('logoutAll', {});
        if (!res.success) return UI.toast(res.message, 'err');
        App.clearSession(); Router.go('login', true); UI.toast('Semua perangkat sudah dikeluarkan.', 'ok');
      });
    },
    show: function (el) {
      fill(el);
      App.swr('me', 'me', {}, function (d, fromCache) { if (fromCache) return; App.setUser(d.user); fill(el); }, { fresh: 60000 });
    }
  });

  function fill(el) {
    var u = S.user; if (!u) return;
    UI.$('[data-avatar]', el).textContent = String(u.nama || '?').trim().charAt(0).toUpperCase();
    UI.$('[data-name]', el).textContent = u.nama;
    var meta = UI.chip(App.label(u.role, u.membership_level), u.role === 'customer' ? (u.membership_level === 'Community' ? 'apricot' : 'butter') : 'blush', 'shield');
    if (u.member_id) meta += '<span class="font-mono tnum text-xs text-ink-2">' + esc(u.member_id) + '</span>';
    UI.$('[data-meta]', el).innerHTML = meta;
    UI.$('#ac-nama', el).value = u.nama || '';
    UI.$('#ac-email', el).value = u.email || '';
    UI.$('#ac-wa', el).value = u.wa || '';
    UI.$('[data-member-row]', el).hidden = !u.member_id;
    if (u.member_id) UI.$('#ac-mid', el).value = u.member_id;
  }
})();
