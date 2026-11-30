/**
 * pages-admin-events.js — Admin Event: daftar, form (pembicara, bundel data, poster), peserta & verifikasi pembayaran,
 * kehadiran, dan pemindai tiket (kamera bila browser mendukung + input kode manual).
 * Owner hanya melihat (tanpa tombol ubah). Semua aturan dicek ulang di server.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;
  var $ = UI.$, $$ = UI.$$;

  function isAdmin() { return S.user && S.user.role === 'admin'; }
  function errBox(r) { return UI.empty({ icon: 'alert', title: 'Gagal memuat', text: r.message, html: '<button type="button" class="btn btn-primary" data-reload>Coba lagi</button>' }); }
  var ST = { Draft: ['Draft', 'neutral', 'pencil'], Published: ['Terbit', 'ok', 'check'], Dibatalkan: ['Dibatalkan', 'err', 'x'] };
  function stChip(s) { var x = ST[s] || [s, 'neutral']; return UI.chip(x[0], x[1], x[2]); }
  var REG = { 'Menunggu Pembayaran': 'warn', 'Menunggu Verifikasi': 'info', 'Terdaftar': 'ok', 'Ditolak': 'err', 'Dibatalkan': 'neutral' };
  function regChip(s) { return UI.chip(s, REG[s] || 'neutral'); }

  // waktu selalu dibaca & ditulis sebagai WIB (UTC+7), apa pun zona browser
  function toInput(iso) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d)) return '';
    var p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d), m = {};
    p.forEach(function (x) { m[x.type] = x.value; });
    return m.year + '-' + m.month + '-' + m.day + 'T' + (m.hour === '24' ? '00' : m.hour) + ':' + m.minute;
  }
  function fromInput(v) { return v ? new Date(v + ':00+07:00').toISOString() : ''; }
  function todayWib() { return toInput(new Date().toISOString()).slice(0, 10); }

  // ============================================================
  // DAFTAR EVENT
  // ============================================================
  var L = { d: null, st: '' };

  function row(e) {
    var adm = isAdmin();
    var acts = '<a class="btn btn-outline btn-sm" href="#/admin/events/peserta?id=' + encodeURIComponent(e.event_id) + '">' + UI.icon('users', 14) + 'Peserta' + (e.verifikasi ? ' <span class="chip chip-warn ml-1">' + e.verifikasi + '</span>' : '') + '</a>';
    if (adm) {
      acts += '<a class="btn btn-outline btn-sm" href="#/admin/events/edit?id=' + encodeURIComponent(e.event_id) + '">' + UI.icon('pencil', 14) + 'Ubah</a>';
      if (e.status === 'Published') acts += '<a class="btn btn-outline btn-sm" href="#/admin/events/scan?id=' + encodeURIComponent(e.event_id) + '">' + UI.icon('barcode', 14) + 'Pindai</a>';
      if (e.status === 'Draft') acts += '<button type="button" class="btn btn-primary btn-sm" data-estat="Published" data-id="' + esc(e.event_id) + '">Terbitkan</button>';
      if (e.status === 'Published') acts += '<button type="button" class="btn btn-ghost btn-sm" data-estat="Draft" data-id="' + esc(e.event_id) + '">Jadikan Draft</button>';
      if (e.status !== 'Dibatalkan') acts += '<button type="button" class="btn btn-ghost btn-sm text-err" data-estat="Dibatalkan" data-id="' + esc(e.event_id) + '">Batalkan</button>';
    }
    return '<li class="card p-4 grid gap-2"><div class="flex flex-wrap items-start justify-between gap-2"><div class="min-w-0"><div class="font-heading text-lg font-semibold leading-snug break-words">' + esc(e.judul) + '</div>' +
      '<div class="text-sm text-ink-2">' + esc(UI.fmtDate(e.mulai, true)) + (e.lokasi ? ' · ' + esc(e.lokasi) : '') + '</div></div>' +
      '<div class="flex flex-wrap items-center gap-1.5">' + stChip(e.status) + (e.tipe === 'Berbayar' ? UI.chip(UI.rp(e.harga), 'butter', 'tag') : UI.chip('Gratis', 'ok')) + (e.min_level === 'Community' ? UI.chip('Community', 'blush', 'star') : '') + '</div></div>' +
      '<div class="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2"><span>Terdaftar <b class="text-ink tnum">' + UI.num(e.terdaftar) + '</b>' + (e.kuota > 0 ? ' / ' + UI.num(e.kuota) : '') + '</span>' +
      '<span>Menunggu verifikasi <b class="text-ink tnum">' + UI.num(e.verifikasi) + '</b></span><span>Hadir <b class="text-ink tnum">' + UI.num(e.hadir) + '</b></span></div>' +
      '<div class="flex flex-wrap gap-2 pt-1">' + acts + '</div></li>';
  }
  function paintList(el, d) {
    L.d = d;
    var rows = d.list.filter(function (e) { return !L.st || e.status === L.st; });
    var counts = { '': d.list.length };
    d.list.forEach(function (e) { counts[e.status] = (counts[e.status] || 0) + 1; });
    $('[data-sts]', el).innerHTML = [['', 'Semua'], ['Published', 'Terbit'], ['Draft', 'Draft'], ['Dibatalkan', 'Dibatalkan']].map(function (t) {
      return '<button type="button" role="tab" class="tab" data-st="' + t[0] + '" aria-selected="' + (L.st === t[0]) + '">' + t[1] + ' (' + (counts[t[0]] || 0) + ')</button>';
    }).join('');
    $('[data-list]', el).innerHTML = rows.length ? '<ul class="grid gap-3">' + rows.map(row).join('') + '</ul>' :
      UI.empty({ icon: 'calendar', title: d.list.length ? 'Tidak ada event di filter ini' : 'Belum ada event', text: d.list.length ? '' : (isAdmin() ? 'Buat event pertama kamu.' : 'Belum ada event yang dibuat Admin.') });
  }
  function loadList(el, force) {
    var box = $('[data-list]', el);
    if (!L.d) box.innerHTML = UI.loading('Memuat event…');
    return App.swr('admin:events', 'eventAdminList', {}, function (d) { paintList(el, d); }, { fresh: 0, force: !!force, onError: function (r) { box.innerHTML = errBox(r); } });
  }

  Router.register('admin/events', {
    access: ['admin', 'owner'], layout: 'admin', title: 'Event',
    template: function () {
      return '<div class="grid grid-cols-1 gap-5 max-w-5xl"><div class="flex flex-wrap items-start justify-between gap-3"><div><h1 class="font-heading text-2xl font-semibold">Event</h1>' +
        '<p class="text-sm text-ink-2">Event, pendaftaran, verifikasi pembayaran, dan kehadiran.</p></div><div class="flex gap-2">' +
        '<button type="button" class="btn btn-outline btn-sm" data-reload aria-label="Segarkan data">' + UI.icon('refresh', 16) + 'Segarkan</button>' +
        '<a class="btn btn-primary btn-sm" href="#/admin/events/edit" data-adm hidden>' + UI.icon('plus', 16) + 'Event baru</a></div></div>' +
        '<div class="tabs" role="tablist" aria-label="Filter status" data-st-tabs><div data-sts class="contents"></div></div><div data-list></div></div>';
    },
    init: function (el) {
      el.addEventListener('click', async function (e) {
        if (e.target.closest('[data-reload]')) return loadList(el, true);
        var t = e.target.closest('button[data-st]');
        if (t) { L.st = t.getAttribute('data-st'); return paintList(el, L.d); }
        var b = e.target.closest('[data-estat]');
        if (!b) return;
        var to = b.getAttribute('data-estat'), id = b.getAttribute('data-id'), alasan = '';
        var ev = L.d.list.find(function (x) { return x.event_id === id; });
        if (to === 'Dibatalkan') {
          var res = await askReason('Batalkan event?', 'Semua pendaftaran akan dibatalkan dan peserta diberi tahu. Pengembalian dana (bila ada) diurus manual; jurnal keuangan tidak dibalik.', 'Alasan pembatalan', 'Ya, batalkan event');
          if (!res) return; alasan = res;
        } else if (to === 'Draft' && ev && ev.terdaftar + ev.hold > 0) {
          if (!(await UI.confirm({ title: 'Jadikan Draft?', message: 'Event akan disembunyikan dari publik. Peserta yang sudah terdaftar tetap tercatat.', okText: 'Ya' }))) return;
        }
        UI.busyBtn(b, true, 'Memproses…');
        var r = await App.api('eventStatus', { event_id: id, status: to, alasan: alasan });
        UI.busyBtn(b, false);
        if (!r.success) return UI.toast(r.message, 'err');
        UI.toast(r.message, 'ok'); App.invalidate('admin:events'); loadList(el, true);
      });
    },
    show: function (el) { $('[data-adm]', el).hidden = !isAdmin(); loadList(el, false); }
  });

  /** Modal alasan satu baris. Mengembalikan teks, atau '' bila dibatalkan. */
  function askReason(title, msg, label, okText) {
    return new Promise(function (resolve) {
      var m = UI.modal({
        title: title,
        body: '<form novalidate class="grid gap-3"><p class="text-sm text-ink-2">' + esc(msg) + '</p>' + UI.field({ id: 'rs-t', label: label, required: true, maxlength: 150, autocomplete: 'off' }) +
          '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button>' +
          '<button type="submit" class="btn btn-danger">' + esc(okText) + '</button></div></form>'
      });
      $('form', m.el).addEventListener('submit', function (e) {
        e.preventDefault();
        var v = $('#rs-t', m.el).value.trim();
        if (v.length < 3) return UI.fieldError(m.el, 'rs-t', 'Isi alasan minimal 3 karakter.');
        m.close(v);
      });
      m.closed.then(function (v) { resolve(v || ''); });
    });
  }

  // ============================================================
  // FORM EVENT
  // ============================================================
  var F = { id: '', poster: '', hapus: false, orig: null };

  function spkRow(s) {
    s = s || {};
    return '<div class="card-flat p-3 grid gap-2" data-spk><div class="grid sm:grid-cols-2 gap-2"><div><label class="label">Nama</label><input class="input" data-k="nama" maxlength="60" value="' + esc(s.nama || '') + '"></div>' +
      '<div><label class="label">Jabatan</label><input class="input" data-k="jabatan" maxlength="80" value="' + esc(s.jabatan || '') + '"></div></div>' +
      '<div><label class="label">Bio singkat</label><input class="input" data-k="bio" maxlength="300" value="' + esc(s.bio || '') + '"></div>' +
      '<div><button type="button" class="btn btn-ghost btn-sm text-err" data-rm>' + UI.icon('trash', 14) + 'Hapus</button></div></div>';
  }
  function bdlRow(b) {
    b = b || {};
    return '<div class="card-flat p-3 grid gap-2" data-bdl><div class="grid sm:grid-cols-[1fr_9rem] gap-2"><div><label class="label">Nama bundel</label><input class="input" data-k="nama" maxlength="60" value="' + esc(b.nama || '') + '"></div>' +
      '<div><label class="label">Harga (Rp)</label><input class="input" data-k="harga" inputmode="numeric" maxlength="10" value="' + esc(b.harga || '') + '"></div></div>' +
      '<div><label class="label">Keterangan</label><input class="input" data-k="keterangan" maxlength="200" value="' + esc(b.keterangan || '') + '"></div>' +
      '<div><button type="button" class="btn btn-ghost btn-sm text-err" data-rm>' + UI.icon('trash', 14) + 'Hapus</button></div></div>';
  }

  function paintForm(el, d) {
    var e = d ? d.event : { tipe: 'Gratis', min_level: 'Member', kuota: 0, metode: ['Transfer'] };
    F.orig = d; F.poster = ''; F.hapus = false;
    var locked = !!(d && e.regs > 0);
    var paid = e.tipe === 'Berbayar';
    $('[data-title]', el).textContent = d ? 'Ubah event' : 'Event baru';
    $('[data-form-box]', el).innerHTML = '<form data-form novalidate class="grid gap-5 max-w-3xl">' +
      '<section class="card p-4 grid gap-3"><h2 class="font-heading text-lg font-semibold">Informasi</h2>' +
      UI.field({ id: 'ev-judul', label: 'Judul', required: true, maxlength: 100, value: e.judul }) +
      '<div><label class="label" for="ev-desk">Deskripsi</label><textarea class="input" id="ev-desk" rows="5" maxlength="3000">' + esc(e.deskripsi || '') + '</textarea></div>' +
      UI.field({ id: 'ev-lokasi', label: 'Lokasi', required: true, maxlength: 120, value: e.lokasi }) +
      '<div class="grid sm:grid-cols-2 gap-3">' + UI.field({ id: 'ev-mulai', label: 'Mulai (WIB)', type: 'datetime-local', required: true, value: toInput(e.mulai) }) +
      UI.field({ id: 'ev-selesai', label: 'Selesai (WIB)', type: 'datetime-local', required: true, value: toInput(e.selesai) }) + '</div>' +
      '<div><span class="label">Poster</span><div class="flex items-center gap-3"><label class="btn btn-outline cursor-pointer">' + UI.icon('upload', 16) + '<span data-plbl>' + (e.poster ? 'Ganti poster' : 'Pilih poster') + '</span>' +
      '<input type="file" id="ev-file" accept="image/png,image/jpeg,image/webp" class="sr-only"></label>' +
      '<img data-prev alt="Pratinjau poster" class="h-16 w-28 rounded-md object-cover border divider" ' + (e.poster ? 'src="' + esc(e.poster) + '"' : 'hidden') + '>' +
      (e.poster ? '<button type="button" class="btn btn-ghost btn-sm" data-delposter>Hapus</button>' : '') + '</div><div data-err-for="ev-file"></div></div></section>' +
      '<section class="card p-4 grid gap-3"><h2 class="font-heading text-lg font-semibold">Tiket & akses</h2>' +
      '<div class="grid sm:grid-cols-3 gap-3">' +
      UI.select({ id: 'ev-tipe', label: 'Jenis tiket', value: e.tipe, disabled: !!(d && locked), options: [{ value: 'Gratis', label: 'Gratis' }, { value: 'Berbayar', label: 'Berbayar' }] }) +
      UI.field({ id: 'ev-harga', label: 'Harga (Rp)', inputmode: 'numeric', maxlength: 10, value: e.harga || '', readonly: !!(d && locked), cls: paid ? '' : 'hidden', hint: d && locked ? 'Dikunci karena sudah ada pendaftar.' : '' }) +
      UI.field({ id: 'ev-kuota', label: 'Kuota (0 = tanpa batas)', inputmode: 'numeric', maxlength: 6, value: String(e.kuota || 0) }) + '</div>' +
      UI.select({ id: 'ev-level', label: 'Boleh mendaftar', value: e.min_level, options: [{ value: 'Member', label: 'Semua ' + App.label('customer', 'Member') }, { value: 'Community', label: 'Khusus ' + App.label('customer', 'Community') }] }) +
      '<div data-paid-box class="' + (paid ? 'grid gap-1' : 'hidden') + '"><div class="divide-y divider">' +
      UI.switchRow({ id: 'ev-m-tf', label: 'Transfer / QRIS', hint: 'Peserta memilih metode dari Pengaturan, lalu mengunggah bukti.', checked: (e.metode || []).indexOf('Transfer') > -1 }) +
      UI.switchRow({ id: 'ev-m-ln', label: 'Link pembayaran', hint: 'Peserta dibawa ke link, lalu tetap mengunggah bukti.', checked: (e.metode || []).indexOf('Link') > -1 }) + '</div>' +
      UI.field({ id: 'ev-link', label: 'Tautan pembayaran', type: 'url', maxlength: 300, value: e.link_bayar, placeholder: 'https://', cls: (e.metode || []).indexOf('Link') > -1 ? '' : 'hidden' }) + '</div></section>' +
      '<section class="card p-4 grid gap-3"><div class="flex items-center justify-between gap-2"><h2 class="font-heading text-lg font-semibold">Pembicara</h2><button type="button" class="btn btn-outline btn-sm" data-addspk>' + UI.icon('plus', 14) + 'Tambah</button></div>' +
      '<div class="grid gap-2" data-spks>' + ((d && d.speakers) || []).map(spkRow).join('') + '</div></section>' +
      '<section class="card p-4 grid gap-3"><div class="flex items-center justify-between gap-2"><h2 class="font-heading text-lg font-semibold">Bundel tiket + produk</h2><button type="button" class="btn btn-outline btn-sm" data-addbdl>' + UI.icon('plus', 14) + 'Tambah</button></div>' +
      '<p class="text-xs text-ink-2">Hanya disimpan sebagai data. Bundel belum tampil ke peserta dan belum dipakai di checkout.</p><div class="grid gap-2" data-bdls>' + ((d && d.bundles) || []).map(bdlRow).join('') + '</div></section>' +
      '<div data-form-error></div>' +
      '<div class="sticky bottom-0 py-3 px-1 -mx-1 bg-[#fdfbf7] border-t border-line z-10 flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><a class="btn btn-outline" href="#/admin/events">Batal</a><button type="submit" class="btn btn-primary">Simpan</button></div></form>';
  }

  function collect(form) {
    var spk = $$('[data-spk]', form).map(function (r) { return { nama: $('[data-k=nama]', r).value.trim(), jabatan: $('[data-k=jabatan]', r).value.trim(), bio: $('[data-k=bio]', r).value.trim() }; });
    var bdl = $$('[data-bdl]', form).map(function (r) { return { nama: $('[data-k=nama]', r).value.trim(), keterangan: $('[data-k=keterangan]', r).value.trim(), harga: $('[data-k=harga]', r).value.replace(/\D/g, '') || '0' }; });
    var paid = $('#ev-tipe', form).value === 'Berbayar', metode = [];
    if (paid) { if ($('#ev-m-tf', form).checked) metode.push('Transfer'); if ($('#ev-m-ln', form).checked) metode.push('Link'); }
    return {
      event_id: F.id || undefined, judul: $('#ev-judul', form).value.trim(), deskripsi: $('#ev-desk', form).value.trim(), lokasi: $('#ev-lokasi', form).value.trim(),
      mulai: fromInput($('#ev-mulai', form).value), selesai: fromInput($('#ev-selesai', form).value), tipe: $('#ev-tipe', form).value,
      harga: paid ? $('#ev-harga', form).value.replace(/\D/g, '') : 0, kuota: $('#ev-kuota', form).value.replace(/\D/g, '') || 0, min_level: $('#ev-level', form).value,
      metode: metode, link_bayar: $('#ev-link', form).value.trim(), speakers: spk, bundles: bdl,
      poster: F.poster || undefined, hapus_poster: F.hapus || undefined
    };
  }

  Router.register('admin/events/edit', {
    access: ['admin'], layout: 'admin', title: 'Ubah Event',
    template: function () {
      return '<div class="grid gap-4"><div><a href="#/admin/events" class="btn btn-ghost btn-sm -ml-2">' + UI.icon('chevronLeft', 16) + 'Event</a></div>' +
        '<h1 class="font-heading text-2xl font-semibold" data-title>Event</h1><div data-form-box></div></div>';
    },
    init: function (el) {
      el.addEventListener('click', function (e) {
        if (e.target.closest('[data-reload]')) return load(el, F.id);
        var form = $('[data-form]', el); if (!form) return;
        if (e.target.closest('[data-addspk]')) { if ($$('[data-spk]', form).length >= 12) return UI.toast('Maksimal 12 pembicara.', 'warn'); $('[data-spks]', form).insertAdjacentHTML('beforeend', spkRow()); return; }
        if (e.target.closest('[data-addbdl]')) { if ($$('[data-bdl]', form).length >= 10) return UI.toast('Maksimal 10 bundel.', 'warn'); $('[data-bdls]', form).insertAdjacentHTML('beforeend', bdlRow()); return; }
        var rm = e.target.closest('[data-rm]'); if (rm) { rm.closest('[data-spk],[data-bdl]').remove(); return; }
        if (e.target.closest('[data-delposter]')) { F.hapus = true; F.poster = ''; var img = $('[data-prev]', form); img.hidden = true; e.target.closest('[data-delposter]').remove(); }
      });
      el.addEventListener('change', async function (e) {
        var form = $('[data-form]', el); if (!form) return;
        if (e.target.id === 'ev-tipe') { var p = e.target.value === 'Berbayar'; $('[data-paid-box]', form).className = p ? 'grid gap-1' : 'hidden'; $('#ev-harga', form).closest('div').classList.toggle('hidden', !p); }
        if (e.target.id === 'ev-m-ln') $('#ev-link', form).closest('div').classList.toggle('hidden', !e.target.checked);
        if (e.target.id === 'ev-file') {
          var f = e.target.files && e.target.files[0]; if (!f) return;
          UI.fieldError(form, 'ev-file', '');
          try { F.poster = await App.compressImage(f, 1400, 0.82); F.hapus = false; var img = $('[data-prev]', form); img.src = F.poster; img.hidden = false; $('[data-plbl]', form).textContent = 'Ganti poster'; }
          catch (err) { F.poster = ''; UI.fieldError(form, 'ev-file', err.message); }
        }
      });
      el.addEventListener('input', function (e) { if (e.target.id && $('[data-err-for="' + e.target.id + '"]', el)) UI.fieldError($('[data-form]', el), e.target.id, ''); });
      el.addEventListener('submit', async function (e) {
        e.preventDefault();
        var form = e.target, btn = $('[type=submit]', form); UI.clearErrors(form);
        var d = collect(form), bad = false;
        function need(id, msg) { UI.fieldError(form, id, msg); if (!bad) $('#' + id, form).focus(); bad = true; }
        if (d.judul.length < 3) need('ev-judul', 'Judul minimal 3 karakter.');
        if (d.lokasi.length < 2) need('ev-lokasi', 'Isi lokasi.');
        if (!d.mulai) need('ev-mulai', 'Isi waktu mulai.');
        if (!d.selesai) need('ev-selesai', 'Isi waktu selesai.');
        if (d.mulai && d.selesai && d.selesai <= d.mulai) need('ev-selesai', 'Waktu selesai harus setelah mulai.');
        if (d.tipe === 'Berbayar') {
          if (!(Number(d.harga) > 0)) need('ev-harga', 'Isi harga tiket.');
          if (!d.metode.length) { UI.formError(form, 'Pilih minimal satu cara pembayaran.'); bad = true; }
          if (d.metode.indexOf('Link') > -1 && !/^https:\/\//i.test(d.link_bayar)) need('ev-link', 'Tautan harus diawali https://');
        }
        if (bad) return;
        UI.busyBtn(btn, true, 'Menyimpan…');
        var r = await App.api('eventSave', d);
        UI.busyBtn(btn, false);
        if (!r.success) return UI.formError(form, r.message);
        UI.toast(r.message, 'ok'); App.invalidate('admin:events'); App.invalidate('events:list:upcoming'); Router.go('admin/events');
      });
    },
    show: function (el, params) { F.id = String((params && params.id) || ''); load(el, F.id); }
  });
  async function load(el, id) {
    var box = $('[data-form-box]', el);
    if (!id) return paintForm(el, null);
    box.innerHTML = UI.loading('Memuat event…');
    var r = await App.api('eventAdminGet', { event_id: id });
    if (!r.success) { box.innerHTML = errBox(r); return; }
    paintForm(el, r.data);
  }

  // ============================================================
  // PESERTA & KEHADIRAN
  // ============================================================
  var P = { id: '', tab: 'peserta', f: { st: '', q: '' }, d: null, att: null };

  function regRow(r, adm) {
    var acts = '';
    if (r.status === 'Menunggu Verifikasi' && adm) acts += '<button type="button" class="btn btn-primary btn-sm" data-review="' + esc(r.reg_id) + '">Periksa bukti</button>';
    if (adm && ['Menunggu Pembayaran', 'Menunggu Verifikasi', 'Terdaftar'].indexOf(r.status) > -1 && !(r.ticket && r.ticket.status === 'Dipakai'))
      acts += '<button type="button" class="btn btn-ghost btn-sm text-err" data-rcancel="' + esc(r.reg_id) + '">Batalkan</button>';
    return '<li class="card p-3.5 grid gap-1.5"><div class="flex flex-wrap items-start justify-between gap-2"><div class="min-w-0"><div class="font-semibold break-words">' + esc(r.nama) + '</div>' +
      '<div class="text-xs text-ink-2">' + esc(r.member_id || '') + (r.wa ? ' · ' + esc(r.wa) : '') + '</div></div><div class="flex flex-wrap items-center gap-1.5">' + regChip(r.status) +
      (r.ticket && r.ticket.status === 'Dipakai' ? UI.chip('Hadir', 'ok', 'check') : '') + '</div></div>' +
      '<div class="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-ink-2"><span>Daftar ' + esc(UI.fmtDate(r.ts, true)) + '</span>' + (r.nominal > 0 ? '<span>' + UI.rp(r.nominal) + (r.metode ? ' · ' + esc(r.metode) : '') + '</span>' : '') +
      (r.ticket_code ? '<span class="font-mono tnum">' + esc(r.ticket_code) + '</span>' : '') + (r.referensi_bayar ? '<span>Ref: ' + esc(r.referensi_bayar) + '</span>' : '') + '</div>' +
      (r.catatan ? '<div class="text-xs text-ink-2">' + esc(r.catatan) + '</div>' : '') + (acts ? '<div class="flex flex-wrap gap-2 pt-1">' + acts + '</div>' : '') + '</li>';
  }
  function paintPeserta(el) {
    var d = P.d; if (!d) return;
    var c = d.counts, adm = isAdmin();
    $('[data-ptitle]', el).textContent = d.event.judul;
    $('[data-pmeta]', el).innerHTML = UI.fmtDate(d.event.mulai, true) + ' · ' + stChip(d.event.status);
    $('[data-pscan]', el).hidden = !(adm && d.event.status === 'Published');
    $('[data-sum]', el).innerHTML = [['Terdaftar', c.terdaftar + (d.event.kuota > 0 ? ' / ' + d.event.kuota : '')], ['Menunggu verifikasi', c.verifikasi], ['Kuota tertahan', c.hold], ['Hadir', c.hadir]].map(function (x) {
      return '<div class="card p-3"><div class="text-xs text-ink-2">' + x[0] + '</div><div class="font-heading text-xl font-semibold tnum">' + (typeof x[1] === 'number' ? UI.num(x[1]) : esc(x[1])) + '</div></div>';
    }).join('');
    $('[data-plist]', el).innerHTML = d.list.length ? '<ul class="grid gap-2">' + d.list.map(function (r) { return regRow(r, adm); }).join('') + '</ul>' + (d.truncated ? '<p class="text-xs text-ink-2 mt-2">Menampilkan sebagian. Persempit dengan pencarian atau filter.</p>' : '') :
      UI.empty({ icon: 'users', title: 'Belum ada peserta', text: P.f.st || P.f.q ? 'Tidak ada yang cocok dengan filter.' : 'Belum ada yang mendaftar.' });
  }
  function paintAtt(el) {
    var d = P.att; if (!d) return;
    var s = d.summary;
    $('[data-apanel]', el).innerHTML = '<div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4"><div class="card p-3"><div class="text-xs text-ink-2">Terdaftar</div><div class="font-heading text-xl font-semibold tnum">' + UI.num(d.terdaftar) + '</div></div>' +
      '<div class="card p-3"><div class="text-xs text-ink-2">Hadir</div><div class="font-heading text-xl font-semibold tnum">' + UI.num(d.hadir) + '</div></div>' +
      '<div class="card p-3"><div class="text-xs text-ink-2">Pemindaian ditolak</div><div class="font-heading text-xl font-semibold tnum">' + UI.num(s.Duplikat + s['Salah Event'] + s.Batal + s['Tidak Dikenal']) + '</div></div>' +
      '<div class="card p-3"><div class="text-xs text-ink-2">Tingkat hadir</div><div class="font-heading text-xl font-semibold tnum">' + (d.terdaftar ? Math.round(d.hadir / d.terdaftar * 100) : 0) + '%</div></div></div>' +
      (d.list.length ? '<ul class="grid gap-1.5">' + d.list.map(function (a) {
        return '<li class="flex flex-wrap items-center justify-between gap-2 py-2 border-b divider last:border-0"><div class="min-w-0"><div class="text-sm font-semibold break-words">' + esc(a.nama || '(tidak dikenal)') + '</div>' +
          '<div class="text-xs text-ink-2"><span class="font-mono tnum">' + esc(a.ticket_code) + '</span> · ' + esc(UI.fmtDate(a.ts, true)) + (a.petugas ? ' · ' + esc(a.petugas) : '') + '</div></div>' +
          UI.chip(a.hasil, a.hasil === 'Valid' ? 'ok' : a.hasil === 'Duplikat' ? 'warn' : 'err') + '</li>';
      }).join('') + '</ul>' : UI.empty({ icon: 'barcode', title: 'Belum ada pemindaian', text: 'Riwayat pemindaian di pintu masuk muncul di sini.' }));
  }
  function pesertaSpec() {
    if (P.tab === 'hadir') {
      return App.api('attendanceList', { event_id: P.id, full: true }).then(function (r) {
        if (!r.success) throw new Error(r.message);
        var d = r.data;
        return {
          title: 'Kehadiran · ' + d.event.judul, subtitle: UI.fmtDate(d.event.mulai, true) + (d.event.lokasi ? ' · ' + d.event.lokasi : ''), filename: 'kehadiran-event',
          kpi: [['Terdaftar', UI.num(d.terdaftar)], ['Hadir', UI.num(d.hadir)], ['Tingkat hadir', (d.terdaftar ? Math.round(d.hadir / d.terdaftar * 100) : 0) + '%']],
          sections: [{ name: 'Kehadiran', heading: 'Riwayat pemindaian tiket', columns: [{ get: function (a) { return UI.fmtDate(a.ts, true); }, label: 'Waktu', w: 3 }, { key: 'ticket_code', label: 'Kode tiket', w: 3 }, { key: 'nama', label: 'Nama', w: 4 }, { key: 'hasil', label: 'Hasil', w: 2 }, { key: 'petugas', label: 'Petugas', w: 3 }], rows: d.list }]
        };
      });
    }
    if (!P.d) { UI.toast('Data belum siap.', 'warn'); return null; }
    var d = P.d, bayar = d.list.filter(function (x) { return x.status === 'Terdaftar'; }).reduce(function (n, x) { return n + x.nominal; }, 0);
    return {
      title: 'Peserta · ' + d.event.judul, subtitle: UI.fmtDate(d.event.mulai, true) + (d.event.lokasi ? ' · ' + d.event.lokasi : ''), filename: 'peserta-event', landscape: true,
      kpi: [['Terdaftar', UI.num(d.counts.terdaftar)], ['Hadir', UI.num(d.counts.hadir)]],
      sections: [{ name: 'Peserta', heading: 'Daftar peserta', columns: [{ key: 'nama', label: 'Nama', w: 3 }, { key: 'member_id', label: 'ID Member', w: 3 }, { key: 'wa', label: 'WhatsApp', w: 3 }, { key: 'email', label: 'Email', w: 4 }, { key: 'status', label: 'Status', w: 3 }, { key: 'metode', label: 'Metode', w: 2 }, { key: 'ticket_code', label: 'Kode tiket', w: 3 }, { get: function (x) { return x.ticket ? (x.ticket.used_at ? 'Sudah dipakai' : 'Belum dipakai') : ''; }, label: 'Tiket', w: 2 }, { key: 'nominal', label: 'Nominal', type: 'rp', w: 2 }], rows: d.list, total: { label: 'Terdaftar (berbayar)', values: { nominal: bayar } }, note: d.truncated ? 'Dibatasi 500 pendaftaran terbaru.' : '' }]
    };
  }
  function loadPeserta(el, force) {
    var box = $('[data-plist]', el);
    if (!P.d) box.innerHTML = UI.loading('Memuat peserta…');
    return App.api('eventRegistrations', { event_id: P.id, status: P.f.st, q: P.f.q }, { silent: !!P.d }).then(function (r) {
      if (!r.success) { if (!P.d) box.innerHTML = errBox(r); else UI.toast(r.message, 'err'); return; }
      P.d = r.data; paintPeserta(el);
    });
  }
  function loadAtt(el) {
    var box = $('[data-apanel]', el);
    if (!P.att) box.innerHTML = UI.loading('Memuat kehadiran…');
    return App.api('attendanceList', { event_id: P.id }).then(function (r) {
      if (!r.success) { box.innerHTML = errBox(r); return; }
      P.att = r.data; paintAtt(el);
    });
  }
  function syncPTabs(el) {
    $$('[data-ptab]', el).forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-ptab') === P.tab)); });
    $('[data-ppeserta]', el).hidden = P.tab !== 'peserta'; $('[data-patt]', el).hidden = P.tab !== 'hadir';
  }

  function review(el, regId) {
    var r = P.d.list.find(function (x) { return x.reg_id === regId; }); if (!r) return;
    var m = UI.modal({
      title: 'Periksa bukti pembayaran', wide: true,
      body: '<div class="grid gap-4"><dl class="kv"><dt>Peserta</dt><dd>' + esc(r.nama) + '</dd><dt>Nominal</dt><dd class="font-semibold tnum">' + UI.rp(r.nominal) + '</dd><dt>Metode</dt><dd>' + esc(r.metode || '-') + '</dd>' +
        (r.referensi_bayar ? '<dt>Referensi</dt><dd>' + esc(r.referensi_bayar) + '</dd>' : '') + '</dl>' +
        '<div class="bg-tint rounded-md grid place-items-center min-h-40 overflow-hidden" data-proof>' + UI.loading('Memuat bukti…') + '</div>' +
        '<form novalidate data-dec class="grid gap-3">' + UI.field({ id: 'rv-tgl', label: 'Tanggal pembayaran', type: 'date', value: todayWib(), max: todayWib(), required: true, hint: 'Dipakai sebagai tanggal pendapatan di laporan keuangan.' }) +
        UI.field({ id: 'rv-cat', label: 'Catatan / alasan (wajib bila menolak)', maxlength: 150, autocomplete: 'off' }) + '<div data-form-error></div>' +
        '<div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-reject>Tolak bukti</button><button type="submit" class="btn btn-primary" data-approve>Terima & terbitkan tiket</button></div></form></div>'
    });
    App.api('eventProofView', { reg_id: regId }, { silent: true }).then(function (res) {
      var box = $('[data-proof]', m.el); if (!box) return;
      box.innerHTML = res.success ? '<img src="' + res.data.data_url + '" alt="Bukti pembayaran ' + esc(r.nama) + '" class="max-h-64 object-contain w-full">' : '<div class="text-sm text-err p-4">' + esc(res.message) + '</div>';
    });
    async function decide(keputusan, btn) {
      var form = $('[data-dec]', m.el); UI.clearErrors(form);
      var cat = $('#rv-cat', form).value.trim(), tgl = $('#rv-tgl', form).value;
      if (keputusan === 'reject' && cat.length < 3) return UI.fieldError(form, 'rv-cat', 'Isi alasan penolakan.');
      if (keputusan === 'approve' && !tgl) return UI.fieldError(form, 'rv-tgl', 'Isi tanggal pembayaran.');
      UI.busyBtn(btn, true, 'Memproses…');
      var res = await App.api('eventPaymentDecide', { reg_id: regId, keputusan: keputusan, catatan: cat, tanggal_bayar: tgl });
      UI.busyBtn(btn, false);
      if (!res.success) return UI.formError(form, res.message);
      UI.toast(res.message, 'ok'); m.close(true); App.invalidate('admin:events'); loadPeserta(el);
    }
    $('[data-dec]', m.el).addEventListener('submit', function (e) { e.preventDefault(); decide('approve', $('[data-approve]', m.el)); });
    $('[data-reject]', m.el).addEventListener('click', function (e) { decide('reject', e.currentTarget); });
  }

  Router.register('admin/events/peserta', {
    access: ['admin', 'owner'], layout: 'admin', title: 'Peserta Event',
    template: function () {
      return '<div class="grid gap-4 max-w-5xl"><div><a href="#/admin/events" class="btn btn-ghost btn-sm -ml-2">' + UI.icon('chevronLeft', 16) + 'Event</a></div>' +
        '<div class="flex flex-wrap items-start justify-between gap-3"><div class="min-w-0"><h1 class="font-heading text-2xl font-semibold break-words" data-ptitle>Peserta</h1><p class="text-sm text-ink-2 flex flex-wrap items-center gap-2" data-pmeta>&nbsp;</p></div>' +
        '<div class="flex flex-wrap gap-2">' + App.Export.bar() + '<button type="button" class="btn btn-outline btn-sm" data-reload aria-label="Segarkan data">' + UI.icon('refresh', 16) + 'Segarkan</button>' +
        '<a class="btn btn-primary btn-sm" data-pscan hidden href="#/admin/events/scan">' + UI.icon('barcode', 16) + 'Pindai tiket</a></div></div>' +
        '<div class="grid grid-cols-2 sm:grid-cols-4 gap-3" data-sum></div>' +
        '<div class="card"><div class="tabs px-2" role="tablist"><button type="button" role="tab" class="tab" data-ptab="peserta">Peserta</button><button type="button" role="tab" class="tab" data-ptab="hadir">Kehadiran</button></div>' +
        '<div class="p-4 sm:p-5"><div data-ppeserta class="grid gap-3"><div class="flex flex-wrap items-end gap-2"><div class="grow min-w-[11rem]"><label class="label" for="pe-q">Cari</label><input class="input" id="pe-q" type="search" maxlength="60" placeholder="Nama, ID member, WA, kode tiket" autocomplete="off"></div>' +
        UI.select({ id: 'pe-st', label: 'Status', cls: 'w-48', options: [{ value: '', label: 'Semua' }, 'Menunggu Pembayaran', 'Menunggu Verifikasi', 'Terdaftar', 'Dibatalkan'] }) + '</div><div data-plist></div></div>' +
        '<div data-patt hidden><div data-apanel></div></div></div></div></div>';
    },
    init: function (el) {
      App.Export.bind($('[data-export-bar]', el), pesertaSpec);
      el.addEventListener('click', async function (e) {
        if (e.target.closest('[data-reload]')) { P.att = null; return P.tab === 'hadir' ? loadAtt(el) : loadPeserta(el); }
        var t = e.target.closest('[data-ptab]');
        if (t) { P.tab = t.getAttribute('data-ptab'); syncPTabs(el); return P.tab === 'hadir' ? loadAtt(el) : paintPeserta(el); }
        var b;
        if ((b = e.target.closest('[data-review]'))) return review(el, b.getAttribute('data-review'));
        if ((b = e.target.closest('[data-rcancel]'))) {
          var a = await askReason('Batalkan pendaftaran?', 'Kuota dilepas dan tiket (bila ada) tidak berlaku lagi. Pengembalian dana diurus manual.', 'Alasan pembatalan', 'Ya, batalkan');
          if (!a) return;
          UI.busyBtn(b, true, 'Membatalkan…');
          var r = await App.api('eventRegCancelAdmin', { reg_id: b.getAttribute('data-rcancel'), alasan: a });
          UI.busyBtn(b, false);
          if (!r.success) return UI.toast(r.message, 'err');
          UI.toast(r.message, 'ok'); loadPeserta(el);
        }
      });
      var run = App.debounce(function () { P.f.q = $('#pe-q', el).value.trim(); loadPeserta(el); }, 300);
      el.addEventListener('input', function (e) { if (e.target.id === 'pe-q') run(); });
      el.addEventListener('change', function (e) { if (e.target.id === 'pe-st') { P.f.st = e.target.value; loadPeserta(el); } });
    },
    show: function (el, params) {
      var id = String((params && params.id) || '');
      if (id !== P.id) { P.id = id; P.d = null; P.att = null; P.tab = 'peserta'; P.f = { st: '', q: '' }; $('#pe-q', el).value = ''; $('#pe-st', el).value = ''; }
      $('[data-pscan]', el).setAttribute('href', '#/admin/events/scan?id=' + encodeURIComponent(id));
      syncPTabs(el); P.tab === 'hadir' ? loadAtt(el) : loadPeserta(el);
    }
  });

  // ============================================================
  // PEMINDAI TIKET
  // ============================================================
  var SC = { id: '', ev: null, busy: false, stream: null, timer: 0, last: '', lastAt: 0, log: [] };

  function stopCam(el) {
    clearInterval(SC.timer); SC.timer = 0;
    if (SC.stream) { SC.stream.getTracks().forEach(function (t) { t.stop(); }); SC.stream = null; }
    if (el) { var v = $('[data-video]', el); if (v) { v.srcObject = null; } var w = $('[data-camwrap]', el); if (w) w.hidden = true; var b = $('[data-cam]', el); if (b) b.querySelector('span').textContent = 'Nyalakan kamera'; }
  }
  var RES = {
    Valid: ['ok', 'check', 'TIKET VALID'], Duplikat: ['warn', 'alert', 'SUDAH DIPAKAI'], 'Salah Event': ['err', 'x', 'SALAH EVENT'], Batal: ['err', 'x', 'TIKET BATAL'], 'Tidak Dikenal': ['err', 'x', 'TIDAK DIKENAL']
  };
  function showResult(el, d) {
    var x = RES[d.hasil] || ['err', 'x', d.hasil], tone = x[0];
    $('[data-result]', el).innerHTML = '<div class="rounded-xl p-5 text-center grid gap-1.5 justify-items-center border-2" style="border-color:' + (tone === 'ok' ? '#2e7d4f' : tone === 'warn' ? '#8a5a00' : '#b3261e') + ';background:' + (tone === 'ok' ? '#E2F2E8' : tone === 'warn' ? '#FDF0CF' : '#FBE3E0') + '" role="status">' +
      '<span class="' + (tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : 'text-err') + '">' + UI.icon(x[1], 44) + '</span>' +
      '<div class="font-heading text-2xl font-bold tracking-wide">' + esc(x[2]) + '</div>' +
      (d.nama ? '<div class="text-lg font-semibold break-words">' + esc(d.nama) + '</div>' : '') +
      '<div class="text-sm">' + esc(d.pesan || '') + '</div>' + (d.used_at ? '<div class="text-xs text-ink-2">Dipakai ' + esc(UI.fmtDate(d.used_at, true)) + (d.used_by ? ' oleh ' + esc(d.used_by) : '') + '</div>' : '') +
      '<div class="font-mono tnum text-xs text-ink-2">' + esc(d.kode || '') + '</div></div>';
    SC.log.unshift({ kode: d.kode, hasil: d.hasil, nama: d.nama || '', t: new Date().toISOString() });
    SC.log = SC.log.slice(0, 8);
    $('[data-log]', el).innerHTML = SC.log.map(function (l) {
      return '<li class="flex items-center justify-between gap-2 py-1.5 border-b divider last:border-0 text-sm"><span class="min-w-0 truncate">' + esc(l.nama || l.kode) + '</span>' + UI.chip(l.hasil, l.hasil === 'Valid' ? 'ok' : l.hasil === 'Duplikat' ? 'warn' : 'err') + '</li>';
    }).join('');
    if (d.valid) { SC.hadir++; }
    $('[data-hadir]', el).textContent = UI.num(SC.hadir) + ' / ' + UI.num(SC.terdaftar);
    try { if (navigator.vibrate) navigator.vibrate(d.valid ? 80 : [60, 40, 60]); } catch (e) { /* abaikan */ }
  }
  async function scan(el, kode) {
    kode = String(kode || '').trim();
    if (!kode || SC.busy) return;
    SC.busy = true;
    var btn = $('[data-scanbtn]', el); UI.busyBtn(btn, true, 'Memeriksa…');
    var r = await App.api('ticketScan', { kode: kode, event_id: SC.id });
    UI.busyBtn(btn, false); SC.busy = false;
    if (!r.success) { UI.toast(r.message, 'err'); return; }
    showResult(el, r.data);
    var inp = $('#sc-kode', el); inp.value = ''; inp.focus();
    App.invalidate('admin:events');
  }
  async function startCam(el) {
    var wrap = $('[data-camwrap]', el), v = $('[data-video]', el);
    try {
      var det = new window.BarcodeDetector({ formats: ['qr_code'] });
      SC.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      v.srcObject = SC.stream; await v.play(); wrap.hidden = false;
      $('[data-cam]', el).querySelector('span').textContent = 'Matikan kamera';
      SC.timer = setInterval(async function () {
        if (SC.busy || v.readyState < 2) return;
        try {
          var codes = await det.detect(v);
          if (codes.length) {
            var val = codes[0].rawValue;
            if (val === SC.last && Date.now() - SC.lastAt < 4000) return;
            SC.last = val; SC.lastAt = Date.now(); scan(el, val);
          }
        } catch (e) { /* frame gagal dibaca — lanjut */ }
      }, 300);
    } catch (err) {
      stopCam(el);
      UI.toast(err && err.name === 'NotAllowedError' ? 'Izin kamera ditolak. Pakai input kode manual.' : 'Kamera tidak bisa dibuka. Pakai input kode manual.', 'warn');
    }
  }

  Router.register('admin/events/scan', {
    access: ['admin'], layout: 'admin', title: 'Pindai Tiket',
    template: function () {
      return '<div class="grid gap-4 max-w-xl mx-auto"><div><a href="#/admin/events" class="btn btn-ghost btn-sm -ml-2">' + UI.icon('chevronLeft', 16) + 'Event</a></div>' +
        '<div><h1 class="font-heading text-2xl font-semibold break-words" data-stitle>Pindai tiket</h1><p class="text-sm text-ink-2">Hadir: <b class="tnum text-ink" data-hadir>0 / 0</b></p></div>' +
        '<div class="card p-4 grid gap-3"><form data-sform novalidate class="grid sm:grid-cols-[1fr_auto] gap-2 sm:items-end">' +
        UI.field({ id: 'sc-kode', label: 'Kode tiket', placeholder: 'TKT-XXXX-XXXX', maxlength: 40, autocomplete: 'off', cls: 'min-w-0' }) +
        '<button type="submit" class="btn btn-primary" data-scanbtn>Periksa</button></form>' +
        '<div><button type="button" class="btn btn-outline btn-sm" data-cam>' + UI.icon('camera', 16) + '<span>Nyalakan kamera</span></button></div>' +
        '<div data-camwrap hidden class="rounded-lg overflow-hidden bg-black"><video data-video playsinline muted class="w-full max-h-72 object-cover"></video></div>' +
        '<p class="text-xs text-ink-2" data-camhint></p></div>' +
        '<div data-result aria-live="polite"></div>' +
        '<section class="card p-4"><h2 class="font-heading text-lg font-semibold mb-1">Pemindaian terakhir</h2><ul data-log></ul></section></div>';
    },
    init: function (el) {
      el.addEventListener('submit', function (e) { e.preventDefault(); scan(el, $('#sc-kode', el).value); });
      el.addEventListener('click', function (e) {
        if (!e.target.closest('[data-cam]')) return;
        if (SC.stream) return stopCam(el);
        if (!('BarcodeDetector' in window) || !navigator.mediaDevices) return UI.toast('Browser ini belum mendukung pemindai kamera. Pakai input kode manual.', 'warn');
        startCam(el);
      });
      window.addEventListener('hashchange', function () { if (SC.stream) stopCam(el); });
    },
    show: function (el, params) {
      var id = String((params && params.id) || '');
      stopCam(el);
      if (id !== SC.id) { SC.id = id; SC.log = []; SC.hadir = 0; SC.terdaftar = 0; $('[data-result]', el).innerHTML = ''; $('[data-log]', el).innerHTML = ''; }
      $('[data-camhint]', el).textContent = ('BarcodeDetector' in window) ? 'Arahkan kamera ke QR tiket. Tiket sah satu kali.' : 'Browser ini tidak punya pemindai kamera bawaan — ketik atau tempel kode tiket.';
      App.api('attendanceList', { event_id: id }, { silent: true }).then(function (r) {
        if (!r.success) return UI.toast(r.message, 'err');
        SC.ev = r.data.event; SC.hadir = r.data.hadir; SC.terdaftar = r.data.terdaftar;
        $('[data-stitle]', el).textContent = r.data.event.judul; $('[data-hadir]', el).textContent = UI.num(SC.hadir) + ' / ' + UI.num(SC.terdaftar);
      });
      setTimeout(function () { var i = $('#sc-kode', el); if (i) i.focus(); }, 60);
    }
  });
})();
