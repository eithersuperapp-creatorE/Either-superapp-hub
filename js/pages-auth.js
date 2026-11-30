/**
 * pages-auth.js — Masuk (W-12), Daftar Member, dan Ganti Password Wajib.
 * Validasi di klien hanya untuk kenyamanan; server tetap memvalidasi ulang semuanya.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;

  function validEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }
  function validPw(v) { return v.length >= 8 && /\d/.test(v); }

  function brandBlock() {
    var s = S.settings || {};
    var sub = s.brand_cook && s.brand_you ? esc(s.brand_cook) + ' × ' + esc(s.brand_you) : '';
    return '<div class="mb-3">' + UI.logo(56) + '</div><div class="font-heading text-2xl font-semibold text-primary">' + esc(s.app_name || 'Either Superapp') + '</div>' +
      (sub ? '<div class="text-xs font-semibold tracking-wide text-ink-2 mt-1">' + sub + '</div>' : '');
  }
  function fillBrand(el) { var b = UI.$('[data-brand]', el); if (b) b.innerHTML = brandBlock(); }

  function setupNotice(el) {
    var n = UI.$('[data-setup-notice]', el); if (!n) return;
    n.hidden = App.configured();
  }
  var NOTICE = '<div data-setup-notice class="form-error mb-4" hidden role="alert">' + window.Icons.svg('alert', 18, 'shrink-0 mt-0.5') +
    '<span><strong>Server belum tersambung.</strong> Isi <code>GAS_URL</code> di <code>js/config.js</code> dengan URL Web App Apps Script (berakhiran <code>/exec</code>), lalu muat ulang halaman.</span></div>';

  function afterAuth(data, welcome) {
    App.setSession(data);
    var first = String(data.user.nama || '').split(' ')[0];
    if (welcome !== false) UI.toast('Selamat datang, ' + first + '!', 'ok');
    var redirect = App.Store.get('redirect', null); App.Store.del('redirect');
    if (data.user.must_change_password) return Router.go('change-password', true);
    if (redirect && /^#\/[a-z\/-]+$/.test(redirect) && redirect !== '#/login' && redirect !== '#/register') { location.hash = redirect; return; }
    Router.go(Router.landing(data.user), true);
  }

  // ============================================================
  // MASUK
  // ============================================================
  Router.register('login', {
    access: 'guest', layout: 'auth', title: 'Masuk',
    template: function () {
      return '<div class="w-full max-w-md mx-auto">' +
        '<div class="flex flex-col items-center text-center mb-6" data-brand></div>' +
        '<div class="glass rounded-2xl p-6 sm:p-8">' +
        '<h1 class="font-heading text-2xl font-semibold mb-1">Masuk</h1>' +
        '<p class="text-sm text-ink-2 mb-6">Gunakan email atau ID Member Anda.</p>' + NOTICE +
        '<form novalidate data-form class="grid gap-4" aria-label="Form masuk">' +
        UI.field({ id: 'li-id', label: 'Email atau ID Member', autocomplete: 'username', placeholder: 'nama@email.com atau MBR-2026-0001', required: true, maxlength: 120 }) +
        UI.password({ id: 'li-pw', label: 'Password', autocomplete: 'current-password', required: true, maxlength: 100 }) +
        '<div data-form-error></div>' +
        '<button class="btn btn-primary btn-block" type="submit">Masuk</button></form>' +
        '<div class="mt-6 pt-5 border-t divider text-sm text-center text-ink-2">Belum punya akun? <a class="font-semibold text-primary underline underline-offset-2" href="#/register">Daftar sebagai Member</a></div></div>' +
        '<p class="text-xs text-ink-2 text-center mt-4">Lupa password? Hubungi pihak toko untuk bantuan mengatur ulang.</p></div>';
    },
    init: function (el) {
      var form = UI.$('[data-form]', el), id = UI.$('#li-id', el), pw = UI.$('#li-pw', el);
      form.addEventListener('submit', async function (e) {
        e.preventDefault(); UI.clearErrors(form);
        var v = id.value.trim(), p = pw.value, bad = false;
        if (!v) { UI.fieldError(form, 'li-id', 'Isi email atau ID Member.'); bad = true; }
        if (!p) { UI.fieldError(form, 'li-pw', 'Isi password.'); bad = true; }
        if (bad) return (v ? pw : id).focus();
        var btn = UI.$('button[type=submit]', form); UI.busyBtn(btn, true, 'Masuk…');
        var res = await App.api('login', { identifier: v, password: p });
        UI.busyBtn(btn, false);
        if (!res.success) { UI.formError(form, res.message); pw.value = ''; pw.focus(); return; }
        pw.value = ''; id.value = '';
        afterAuth(res.data);
      });
    },
    show: function (el) {
      fillBrand(el); setupNotice(el);
      UI.clearErrors(UI.$('[data-form]', el));
      setTimeout(function () { var i = UI.$('#li-id', el); if (i) i.focus(); }, 50);
    }
  });

  // ============================================================
  // DAFTAR
  // ============================================================
  Router.register('register', {
    access: 'guest', layout: 'auth', title: 'Daftar',
    template: function () {
      return '<div class="w-full max-w-md mx-auto">' +
        '<div class="flex flex-col items-center text-center mb-6" data-brand></div>' +
        '<div class="glass rounded-2xl p-6 sm:p-8" data-card>' +
        '<div data-step="form"><h1 class="font-heading text-2xl font-semibold mb-1">Daftar Member</h1>' +
        '<p class="text-sm text-ink-2 mb-6">Dapatkan kartu Member digital dan kumpulkan poin di setiap pembelian.</p>' + NOTICE +
        '<form novalidate data-form class="grid gap-4" aria-label="Form pendaftaran">' +
        UI.field({ id: 'rg-nama', label: 'Nama lengkap', autocomplete: 'name', required: true, maxlength: 60 }) +
        UI.field({ id: 'rg-email', label: 'Email', type: 'email', autocomplete: 'email', inputmode: 'email', required: true, maxlength: 120 }) +
        UI.field({ id: 'rg-wa', label: 'Nomor WhatsApp', type: 'tel', autocomplete: 'tel', inputmode: 'tel', placeholder: '0812 3456 7890', hint: 'Opsional sekarang, tetapi dibutuhkan saat checkout pesanan online.', maxlength: 20 }) +
        UI.password({ id: 'rg-pw', label: 'Password', autocomplete: 'new-password', required: true, hint: 'Minimal 8 karakter dan memuat angka.', maxlength: 100 }) +
        UI.password({ id: 'rg-pw2', label: 'Ulangi password', autocomplete: 'new-password', required: true, maxlength: 100 }) +
        '<div data-form-error></div>' +
        '<button class="btn btn-primary btn-block" type="submit">Daftar</button></form>' +
        '<div class="mt-6 pt-5 border-t divider text-sm text-center text-ink-2">Sudah punya akun? <a class="font-semibold text-primary underline underline-offset-2" href="#/login">Masuk</a></div></div>' +
        '<div data-step="done" hidden></div></div></div>';
    },
    init: function (el) {
      var form = UI.$('[data-form]', el), held = null;
      form.addEventListener('submit', async function (e) {
        e.preventDefault(); UI.clearErrors(form);
        var nama = UI.$('#rg-nama', el).value.trim(), email = UI.$('#rg-email', el).value.trim().toLowerCase(),
          wa = UI.$('#rg-wa', el).value.trim(), pw = UI.$('#rg-pw', el).value, pw2 = UI.$('#rg-pw2', el).value, first = null;
        function bad(id, m) { UI.fieldError(form, id, m); if (!first) first = id; }
        if (nama.length < 2) bad('rg-nama', 'Nama minimal 2 karakter.');
        if (!validEmail(email)) bad('rg-email', 'Format email belum benar.');
        if (wa && wa.replace(/\D/g, '').length < 9) bad('rg-wa', 'Nomor WhatsApp terlalu pendek.');
        if (!validPw(pw)) bad('rg-pw', 'Minimal 8 karakter dan memuat angka.');
        else if (pw !== pw2) bad('rg-pw2', 'Password tidak sama.');
        if (first) return UI.$('#' + first, el).focus();
        var btn = UI.$('button[type=submit]', form); UI.busyBtn(btn, true, 'Mendaftarkan…');
        var res = await App.api('register', { nama: nama, email: email, wa: wa, password: pw });
        UI.busyBtn(btn, false);
        if (!res.success) { UI.formError(form, res.message); return; }
        held = { identifier: email, password: pw };
        showDone(el, res.data, held);
        form.reset();
      });
    },
    show: function (el) {
      fillBrand(el); setupNotice(el);
      UI.$('[data-step=form]', el).hidden = false; UI.$('[data-step=done]', el).hidden = true;
      UI.clearErrors(UI.$('[data-form]', el));
      setTimeout(function () { var i = UI.$('#rg-nama', el); if (i) i.focus(); }, 50);
    }
  });

  function showDone(el, d, creds) {
    UI.$('[data-step=form]', el).hidden = true;
    var box = UI.$('[data-step=done]', el); box.hidden = false;
    box.innerHTML = '<div class="text-center"><div class="w-14 h-14 mx-auto rounded-full bg-ok-bg text-ok grid place-items-center mb-3">' + UI.icon('check', 28) + '</div>' +
      '<h1 class="font-heading text-2xl font-semibold mb-1">Selamat datang, ' + esc(String(d.nama).split(' ')[0]) + '!</h1>' +
      '<p class="text-sm text-ink-2 mb-5">Pendaftaran berhasil. Ini ID Member Anda:</p>' +
      '<div class="font-mono tnum text-xl font-bold tracking-wider text-primary bg-tint rounded-md py-2 px-3 mb-3" data-mid>' + esc(d.member_id) + '</div>' +
      '<div class="barcode-strip mb-5">' + window.Barcode.svg(d.barcode, { height: 60, cssHeight: '56px' }) + '</div>' +
      '<button class="btn btn-primary btn-block mb-2" type="button" data-enter>Masuk sekarang</button>' +
      '<button class="btn btn-ghost btn-block" type="button" data-copy>' + UI.icon('copy', 16) + 'Salin ID Member</button></div>';
    UI.$('[data-enter]', box).addEventListener('click', async function (e) {
      var btn = e.currentTarget; UI.busyBtn(btn, true, 'Masuk…');
      var res = await App.api('login', creds);
      UI.busyBtn(btn, false);
      if (!res.success) { UI.toast(res.message, 'err'); Router.go('login'); return; }
      creds.password = '';
      afterAuth(res.data);
    });
    UI.$('[data-copy]', box).addEventListener('click', async function () {
      UI.toast((await UI.copy(d.member_id)) ? 'ID Member disalin.' : 'Tidak dapat menyalin otomatis.', 'info');
    });
    UI.$('[data-enter]', box).focus();
  }

  // ============================================================
  // GANTI PASSWORD WAJIB (password sementara)
  // ============================================================
  Router.register('change-password', {
    access: 'auth', layout: 'auth', title: 'Ganti Password',
    template: function () {
      return '<div class="w-full max-w-md mx-auto"><div class="flex flex-col items-center text-center mb-6" data-brand></div>' +
        '<div class="glass rounded-2xl p-6 sm:p-8"><div class="w-12 h-12 rounded-full bg-accent text-primary-dark grid place-items-center mb-4">' + UI.icon('key', 24) + '</div>' +
        '<h1 class="font-heading text-2xl font-semibold mb-1">Buat password baru</h1>' +
        '<p class="text-sm text-ink-2 mb-6">Akun Anda memakai password sementara. Demi keamanan, ganti dengan password pribadi sebelum melanjutkan.</p>' +
        '<form novalidate data-form class="grid gap-4" aria-label="Form ganti password">' +
        UI.password({ id: 'cp-cur', label: 'Password sementara', autocomplete: 'current-password', required: true, maxlength: 100 }) +
        UI.password({ id: 'cp-new', label: 'Password baru', autocomplete: 'new-password', required: true, hint: 'Minimal 8 karakter dan memuat angka.', maxlength: 100 }) +
        UI.password({ id: 'cp-new2', label: 'Ulangi password baru', autocomplete: 'new-password', required: true, maxlength: 100 }) +
        '<div data-form-error></div><button class="btn btn-primary btn-block" type="submit">Simpan password</button></form>' +
        '<button class="btn btn-ghost btn-block mt-3" type="button" data-logout>' + UI.icon('logout', 16) + 'Keluar</button></div></div>';
    },
    init: function (el) {
      var form = UI.$('[data-form]', el);
      UI.$('[data-logout]', el).addEventListener('click', function () { App.logout(); });
      form.addEventListener('submit', async function (e) {
        e.preventDefault(); UI.clearErrors(form);
        var cur = UI.$('#cp-cur', el).value, nw = UI.$('#cp-new', el).value, nw2 = UI.$('#cp-new2', el).value, first = null;
        function bad(id, m) { UI.fieldError(form, id, m); if (!first) first = id; }
        if (!cur) bad('cp-cur', 'Isi password sementara Anda.');
        if (!validPw(nw)) bad('cp-new', 'Minimal 8 karakter dan memuat angka.');
        else if (nw === cur) bad('cp-new', 'Password baru harus berbeda dari yang lama.');
        else if (nw !== nw2) bad('cp-new2', 'Password tidak sama.');
        if (first) return UI.$('#' + first, el).focus();
        var btn = UI.$('button[type=submit]', form); UI.busyBtn(btn, true, 'Menyimpan…');
        var res = await App.api('passwordChange', { current: cur, next: nw });
        UI.busyBtn(btn, false);
        if (!res.success) { UI.formError(form, res.message); return; }
        form.reset();
        App.setSession(res.data);
        UI.toast('Password diperbarui.', 'ok');
        Router.go(Router.landing(res.data.user), true);
      });
    },
    show: function (el) { fillBrand(el); setTimeout(function () { var i = UI.$('#cp-cur', el); if (i) i.focus(); }, 50); }
  });
})();
