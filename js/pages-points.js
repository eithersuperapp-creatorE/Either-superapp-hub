/**
 * pages-points.js — Poin: saldo & riwayat untuk Member/Community, serta ringkasan, pengaturan pengali,
 * dan koreksi manual untuk Admin (Owner hanya melihat).
 *
 * Semua perhitungan poin dilakukan server (Points.gs). Layar ini hanya menampilkan dan meneruskan perintah.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;
  var $ = UI.$;

  var CH_KIND = { POS: 'butter', 'E-commerce': 'info', Admin: 'blush' };
  function pts(n) { n = Number(n) || 0; return (n > 0 ? '+' : '') + UI.num(n); }
  function entryRow(r, admin) {
    var plus = r.points >= 0;
    return '<li class="card p-3.5 grid gap-1 sm:grid-cols-[1fr_auto] sm:items-center"><div class="min-w-0"><div class="flex flex-wrap items-center gap-x-2 gap-y-1">' +
      (admin ? '<b class="text-sm">' + esc(r.nama) + '</b><span class="font-mono tnum text-xs text-ink-2">' + esc(r.member_id) + '</span>' : '') +
      UI.chip(r.tipe === 'adjust' ? 'Koreksi' : r.tipe === 'redeem' ? 'Tukar' : 'Dapat poin', plus ? 'ok' : 'err') + UI.chip(r.channel, CH_KIND[r.channel] || 'neutral') +
      (r.ref ? '<span class="font-mono tnum text-xs text-ink-2">' + esc(r.ref) + '</span>' : '') + '</div>' +
      '<div class="text-xs text-ink-2 mt-0.5">' + UI.fmtDate(r.ts, true) + (r.base ? ' · ' + UI.num(r.base) + ' dasar × ' + esc(r.mult) + ' (' + esc(r.level) + ')' : '') + (r.alasan ? ' · “' + esc(r.alasan) + '”' : '') + (admin && r.oleh ? ' · oleh ' + esc(r.oleh) : '') + '</div></div>' +
      '<div class="text-right"><div class="font-heading text-xl font-semibold tnum ' + (plus ? 'text-ok' : 'text-err') + '">' + pts(r.points) + '</div><div class="text-xs text-ink-2 tnum">saldo ' + UI.num(r.saldo) + '</div></div></li>';
  }

  // ============================================================
  // MEMBER — Poin Saya
  // ============================================================
  Router.register('points', {
    access: ['customer'], layout: 'customer', title: 'Poin Saya',
    template: function () {
      return '<div class="max-w-xl mx-auto grid gap-5"><div class="flex items-center justify-between gap-2"><div><h1 class="font-heading text-2xl font-semibold">Poin Saya</h1><p class="text-sm text-ink-2">Riwayat poin dari belanja di kasir dan toko online.</p></div>' +
        '<a href="#/card" class="btn btn-outline btn-sm">' + UI.icon('idCard', 16) + 'Kartu</a></div>' +
        '<div class="grid grid-cols-2 gap-3"><div class="card p-4"><div class="text-xs font-semibold text-ink-2 flex items-center gap-1.5">' + UI.icon('star', 14, 'text-primary') + 'Saldo poin</div><div class="font-heading text-3xl font-semibold tnum mt-1" data-bal>—</div></div>' +
        '<div class="card p-4"><div class="text-xs font-semibold text-ink-2 flex items-center gap-1.5">' + UI.icon('sparkles', 14, 'text-primary') + 'Pengali poin</div><div class="font-heading text-3xl font-semibold tnum mt-1" data-mult>—</div><div class="text-xs text-ink-2" data-level></div></div></div>' +
        '<div data-off hidden class="note note-warn">' + UI.icon('info', 18, 'shrink-0 mt-0.5') + '<span>Sistem poin sedang dimatikan. Poin yang sudah terkumpul tetap tersimpan.</span></div>' +
        '<div class="note note-info">' + UI.icon('info', 18, 'shrink-0 mt-0.5') + '<span class="text-sm">Poin belanja online masuk saat pesanan berstatus <b>Diterima</b>; belanja di kasir langsung masuk. Tunjukkan kartu Member ke kasir.</span></div>' +
        '<div data-list></div></div>';
    },
    show: function (el) {
      var box = $('[data-list]', el);
      if (!box.innerHTML) box.innerHTML = UI.loading('Memuat poin…');
      App.swr('points:mine', 'pointsMine', {}, function (d) {
        $('[data-bal]', el).textContent = UI.num(d.balance);
        $('[data-mult]', el).textContent = '×' + d.multiplier; $('[data-level]', el).textContent = App.label('customer', d.level);
        $('[data-off]', el).hidden = d.enabled;
        if (S.user && S.user.points_balance !== d.balance) { S.user.points_balance = d.balance; App.setUser(S.user); }
        box.innerHTML = d.list.length ? '<ul class="grid gap-2">' + d.list.map(function (r) { return entryRow(r, false); }).join('') + '</ul>' :
          UI.empty({ icon: 'star', title: 'Belum ada poin', text: 'Belanja dan tunjukkan kartu Member ke kasir, atau pesan lewat toko saat sudah masuk akun.' });
      }, { fresh: 15000, onError: function (r) { box.innerHTML = UI.empty({ icon: 'alert', title: 'Gagal memuat poin', text: r.message }); } });
    }
  });

  // ============================================================
  // ADMIN — Poin
  // ============================================================
  var A = { q: '', tipe: '', channel: '', d: null };
  function isAdmin() { return S.user && S.user.role === 'admin'; }

  Router.register('admin/points', {
    access: ['admin', 'owner'], layout: 'admin', title: 'Poin',
    template: function () {
      return '<div class="grid gap-5 max-w-5xl"><div class="flex flex-wrap items-start justify-between gap-3"><div><h1 class="font-heading text-2xl font-semibold">Poin</h1><p class="text-sm text-ink-2">Ringkasan poin, pengali, dan koreksi manual. Semua tercatat di buku besar poin.</p></div>' +
        '<div class="flex flex-wrap gap-2">' + App.Export.bar() + '<button type="button" class="btn btn-primary" data-adjust hidden>' + UI.icon('plus', 16) + 'Koreksi poin</button></div></div>' +
        '<div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5" data-sum></div>' +
        '<section class="card p-5 grid gap-3" data-settings aria-labelledby="pt-h"></section>' +
        '<section class="grid gap-3"><div class="grid gap-2 sm:grid-cols-[1fr_9rem_9rem]"><div><label class="label" for="pt-q">Cari</label><input class="input" type="search" id="pt-q" placeholder="Nama, Member ID, atau no. transaksi" autocomplete="off"></div>' +
        '<div><label class="label" for="pt-tipe">Jenis</label><select class="select" id="pt-tipe"><option value="">Semua</option><option value="earn">Dapat poin</option><option value="adjust">Koreksi</option></select></div>' +
        '<div><label class="label" for="pt-ch">Kanal</label><select class="select" id="pt-ch"><option value="">Semua</option><option>POS</option><option>E-commerce</option><option>Admin</option></select></div></div>' +
        '<div data-list></div></section></div>';
    },
    init: function (el) {
      App.Export.bind($('[data-export-bar]', el), pointsSpec);
      var run = App.debounce(function () { A.q = $('#pt-q', el).value.trim(); load(el, true); }, 300);
      el.addEventListener('input', function (e) { if (e.target.id === 'pt-q') run(); });
      el.addEventListener('change', function (e) {
        if (e.target.id === 'pt-tipe') { A.tipe = e.target.value; load(el, true); }
        if (e.target.id === 'pt-ch') { A.channel = e.target.value; load(el, true); }
      });
      el.addEventListener('click', function (e) {
        if (e.target.closest('[data-adjust]')) adjust(el);
        if (e.target.closest('[data-reload]')) load(el, true);
      });
      el.addEventListener('submit', async function (e) {
        if (!e.target.matches('[data-pform]')) return;
        e.preventDefault();
        var f = e.target, num = function (id) { return Number($('#' + id, el).value); };
        UI.clearErrors(f);
        var ch = { points_system_enabled: $('#pt-on', el).checked };
        var bad = null;
        ['guest', 'member', 'community'].forEach(function (k) { var v = num('pt-m-' + k); if (!isFinite(v) || v < 0 || v > 100) bad = k; ch['points_multiplier_' + k] = v; });
        if (bad) { UI.fieldError(f, 'pt-m-' + bad, 'Isi angka 0 – 100.'); return $('#pt-m-' + bad, el).focus(); }
        var btn = $('[type=submit]', f); UI.busyBtn(btn, true, 'Menyimpan…');
        var res = await App.api('settingsUpdate', { changes: ch });
        UI.busyBtn(btn, false);
        if (!res.success) return UI.toast(res.message, 'err');
        App.refreshPublic();
        UI.toast('Pengaturan poin disimpan. Berlaku untuk transaksi berikutnya.', 'ok'); load(el, true);
      });
    },
    show: function (el) { $('[data-adjust]', el).hidden = !isAdmin(); load(el, false); }
  });

  function paintAdmin(el) {
    var d = A.d, s = d.summary, c = d.settings, adm = isAdmin();
    $('[data-sum]', el).innerHTML = [['Poin beredar', UI.num(s.outstanding), 'star'], ['Total diberikan', UI.num(s.earned), 'sparkles'], ['Koreksi manual', pts(s.adjusted), 'pencil'], ['Catatan', UI.num(s.entries), 'list']].map(function (x) {
      return '<div class="card p-3.5"><div class="text-xs font-semibold text-ink-2 flex items-center gap-1.5">' + UI.icon(x[2], 14, 'text-primary') + x[0] + '</div><div class="font-heading text-xl sm:text-2xl font-semibold tnum mt-1">' + x[1] + '</div></div>';
    }).join('') + '<div class="col-span-full text-xs text-ink-2">Dari kasir ' + UI.num(s.by_channel.POS || 0) + ' · dari toko online ' + UI.num(s.by_channel['E-commerce'] || 0) + '</div>';
    $('[data-settings]', el).innerHTML = '<div><h2 id="pt-h" class="font-heading text-lg font-semibold">Aturan poin</h2><p class="text-sm text-ink-2">Poin = jumlah × poin dasar produk × pengali. Perubahan hanya berlaku untuk transaksi berikutnya; transaksi toko online memakai aturan saat checkout.</p></div>' +
      '<form data-pform novalidate class="grid gap-3"><div class="divide-y divider">' + UI.switchRow({ id: 'pt-on', label: 'Sistem poin aktif', hint: 'Bila dimatikan, transaksi baru tidak menghasilkan poin.', checked: c.enabled }) + '</div>' +
      '<div class="grid grid-cols-3 gap-3">' + UI.field({ id: 'pt-m-guest', label: 'Pengali Guest', value: String(c.guest), inputmode: 'decimal' }) + UI.field({ id: 'pt-m-member', label: 'Pengali ' + App.label('customer', 'Member'), value: String(c.member), inputmode: 'decimal' }) + UI.field({ id: 'pt-m-community', label: 'Pengali ' + App.label('customer', 'Community'), value: String(c.community), inputmode: 'decimal' }) + '</div>' +
      (adm ? '<div><button type="submit" class="btn btn-primary">Simpan aturan poin</button></div>' : '<div class="text-xs text-ink-2">Hanya Admin yang dapat mengubah aturan poin.</div>') + '</form>';
    if (!adm) $$all(el, '[data-pform] input').forEach(function (i) { i.disabled = true; });
    var b = $('[data-list]', el);
    b.innerHTML = d.list.length ? '<ul class="grid gap-2">' + d.list.map(function (r) { return entryRow(r, true); }).join('') + '</ul>' : UI.empty({ icon: 'star', title: 'Belum ada catatan poin', text: 'Poin muncul di sini setelah ada transaksi Member di kasir atau pesanan online yang Diterima.' });
  }
  function $$all(el, sel) { return Array.prototype.slice.call(el.querySelectorAll(sel)); }

  function pointsSpec() {
    return App.api('pointsAdmin', { q: A.q, tipe: A.tipe, channel: A.channel, full: true }).then(function (r) {
      if (!r.success) throw new Error(r.message);
      var d = r.data, s = d.summary;
      return {
        title: 'Buku Besar Poin', subtitle: UI.num(d.total) + ' catatan sesuai filter', filename: 'poin', landscape: true,
        kpi: [['Poin beredar', UI.num(s.outstanding)], ['Total diberikan', UI.num(s.earned)], ['Koreksi manual', pts(s.adjusted)], ['Catatan', UI.num(s.entries)]],
        sections: [{
          name: 'Poin', heading: 'Catatan poin',
          columns: [{ get: function (x) { return UI.fmtDate(x.ts, true); }, label: 'Waktu', w: 3 }, { key: 'member_id', label: 'ID Member', w: 3 }, { key: 'nama', label: 'Nama', w: 3 }, { get: function (x) { return x.tipe === 'adjust' ? 'Koreksi' : x.tipe === 'redeem' ? 'Tukar' : 'Dapat poin'; }, label: 'Jenis', w: 2 }, { key: 'channel', label: 'Kanal', w: 2 }, { key: 'ref', label: 'Referensi', w: 3 }, { key: 'points', label: 'Poin', type: 'int' }, { key: 'saldo', label: 'Saldo', type: 'int' }, { key: 'alasan', label: 'Alasan', w: 4 }, { key: 'oleh', label: 'Oleh', w: 2 }],
          rows: d.list, note: d.truncated ? 'Dibatasi ' + UI.num(d.list.length) + ' catatan terbaru. Persempit filter untuk data lengkap.' : ''
        }]
      };
    });
  }
  function load(el, force) {
    var d = { q: A.q, tipe: A.tipe, channel: A.channel }, b = $('[data-list]', el);
    if (!A.d) b.innerHTML = UI.loading('Memuat poin…');
    return App.swr('points:admin:' + JSON.stringify(d), 'pointsAdmin', d, function (r) { A.d = r; paintAdmin(el); }, {
      fresh: force ? 0 : 10000, force: !!force,
      onError: function (r) { b.innerHTML = UI.empty({ icon: 'alert', title: 'Gagal memuat poin', text: r.message, html: '<button type="button" class="btn btn-primary" data-reload>Coba lagi</button>' }); }
    });
  }

  // ---- koreksi poin (alasan wajib)
  function adjust(el) {
    var picked = null;
    var m = UI.modal({
      title: 'Koreksi poin', wide: true,
      body: '<form data-aform novalidate class="grid gap-3"><div><label class="label" for="adj-q">Cari Member</label><input class="input" type="search" id="adj-q" placeholder="Nama, Member ID, email, atau WhatsApp" autocomplete="off"><div data-found class="mt-2 grid gap-1.5"></div></div>' +
        '<div data-pick hidden class="card-flat p-3 text-sm"></div>' +
        '<div class="grid sm:grid-cols-[10rem_1fr] gap-3">' + UI.field({ id: 'adj-delta', label: 'Jumlah poin', hint: 'Plus menambah, minus mengurangi.', inputmode: 'numeric', placeholder: 'mis. 50 atau -20' }) + UI.field({ id: 'adj-alasan', label: 'Alasan (wajib)', maxlength: 200, placeholder: 'Contoh: Bonus ulang tahun / koreksi salah input' }) + '</div>' +
        '<div data-aerr></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">Simpan koreksi</button></div></form>', focus: '#adj-q'
    });
    var form = $('[data-aform]', m.el), found = $('[data-found]', m.el);
    var search = App.debounce(async function () {
      var q = $('#adj-q', m.el).value.trim(); if (q.length < 2) { found.innerHTML = ''; return; }
      var res = await App.api('memberSearch', { q: q }, { silent: true });
      if (!res.success) { found.innerHTML = '<div class="text-xs text-err">' + esc(res.message) + '</div>'; return; }
      found.innerHTML = res.data.list.length ? res.data.list.map(function (u) {
        return '<button type="button" class="card p-2.5 text-left flex items-center justify-between gap-2" data-pickm=\'' + esc(JSON.stringify(u)) + '\'><span class="min-w-0"><b class="text-sm">' + esc(u.nama) + '</b> <span class="font-mono tnum text-xs text-ink-2">' + esc(u.member_id) + '</span></span><span class="text-xs tnum text-ink-2 shrink-0">' + UI.num(u.balance) + ' poin</span></button>';
      }).join('') : '<div class="text-xs text-ink-2">Tidak ada Member yang cocok.</div>';
    }, 280);
    $('#adj-q', m.el).addEventListener('input', search);
    m.el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pickm]'); if (!b) return;
      picked = JSON.parse(b.getAttribute('data-pickm'));
      found.innerHTML = ''; $('#adj-q', m.el).value = '';
      var pk = $('[data-pick]', m.el); pk.hidden = false;
      pk.innerHTML = '<b>' + esc(picked.nama) + '</b> <span class="font-mono tnum text-xs">' + esc(picked.member_id) + '</span> · saldo <b class="tnum">' + UI.num(picked.balance) + '</b> poin';
      $('#adj-delta', m.el).focus();
    });
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form); $('[data-aerr]', m.el).innerHTML = '';
      if (!picked) { $('[data-aerr]', m.el).innerHTML = '<div class="note note-warn">' + UI.icon('alert', 18, 'shrink-0 mt-0.5') + '<span>Pilih Member dulu.</span></div>'; return; }
      var delta = Number(String($('#adj-delta', m.el).value).replace(/\s/g, ''));
      if (!isFinite(delta) || !Math.round(delta) || Math.round(delta) !== delta) { UI.fieldError(form, 'adj-delta', 'Isi bilangan bulat selain 0.'); return $('#adj-delta', m.el).focus(); }
      var alasan = $('#adj-alasan', m.el).value.trim();
      if (alasan.length < 3) { UI.fieldError(form, 'adj-alasan', 'Alasan wajib diisi (min. 3 karakter).'); return $('#adj-alasan', m.el).focus(); }
      var btn = $('[type=submit]', form); UI.busyBtn(btn, true, 'Menyimpan…');
      var res = await App.api('pointsAdjust', { user_id: picked.user_id, delta: delta, alasan: alasan });
      UI.busyBtn(btn, false);
      if (!res.success) { $('[data-aerr]', m.el).innerHTML = '<div class="note note-err" role="alert">' + UI.icon('alert', 18, 'shrink-0 mt-0.5') + '<span>' + esc(res.message) + '</span></div>'; return; }
      m.close(true); UI.toast('Poin ' + esc(res.data.nama) + ' sekarang ' + UI.num(res.data.balance) + '.', 'ok'); load(el, true);
    });
  }
})();
