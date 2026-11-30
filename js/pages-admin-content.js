/**
 * pages-admin-content.js — Panel Konten (Admin kelola, Owner hanya melihat):
 * Artikel + editor blok, Tag, Pengumuman & Popup, Kampanye Quotes, Kiriman Popup Form.
 *
 * Validasi akhir ada di server (Content.gs); validasi di sini hanya untuk memberi tahu lebih cepat.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;
  var $ = UI.$, $$ = UI.$$;

  function isAdmin() { return S.user && S.user.role === 'admin'; }
  function errBox(r) { return UI.empty({ icon: 'alert', title: 'Gagal memuat', text: r.message, html: '<button type="button" class="btn btn-primary" data-reload>Coba lagi</button>' }); }
  var LINK_RE = /^(https:\/\/[^\s<>"']+|#\/[A-Za-z0-9_\-\/?=&%.]*)$/;
  var ACCESS = [{ value: 'Public', label: 'Terbuka (semua orang)' }, { value: 'Member', label: 'Member' }, { value: 'Community', label: 'Community' }];
  function accLabel(a) { return a === 'Public' ? 'Terbuka' : a === 'Member' ? App.label('customer', 'Member') : App.label('customer', 'Community'); }
  var STAT = { Published: ['Terbit', 'ok'], Draft: ['Draf', 'neutral'], Archived: ['Arsip', 'warn'] };
  function pad(n) { return String(n).padStart(2, '0'); }
  function toLocal(iso) { if (!iso) return ''; var d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function fromLocal(v) { if (!v) return ''; var d = new Date(v); return isNaN(d) ? '' : d.toISOString(); }
  function newId() { return 'b' + App.uid().replace(/[^A-Za-z0-9]/g, '').slice(0, 10); }
  function ta(id, label, o) {
    o = o || {};
    return '<div><label class="label" for="' + id + '">' + esc(label) + (o.required ? '<span class="req" aria-hidden="true">*</span>' : '') + '</label><textarea class="input" id="' + id + '" rows="' + (o.rows || 3) + '" maxlength="' + (o.max || 300) + '"' + (o.required ? ' required' : '') + (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : '') + '>' + esc(o.value || '') + '</textarea>' +
      (o.hint ? '<div class="hint">' + esc(o.hint) + '</div>' : '') + '<div data-err-for="' + id + '"></div></div>';
  }
  function thumb(url, size) {
    return '<div class="img-slot bg-tint grid place-items-center text-primary/30 rounded-md overflow-hidden shrink-0" style="width:' + size + 'px;height:' + size + 'px">' +
      (url ? '<img src="' + esc(url) + '" alt="" loading="lazy" decoding="async" class="content-img w-full h-full object-cover" referrerpolicy="no-referrer">' : UI.icon('image', 20)) + '</div>';
  }
  function invalidateReader() { App.invalidate('articles'); }

  // ============================================================
  // HALAMAN KONTEN (tab)
  // ============================================================
  var C = { tab: 'art', art: null, ann: null, quo: null, subs: null, f: { q: '', st: '' }, subArt: '' };
  var TABS = [['art', 'Artikel'], ['tag', 'Tag'], ['ann', 'Pengumuman'], ['quo', 'Kutipan QR'], ['sub', 'Kiriman Form']];

  Router.register('admin/content', {
    access: ['admin', 'owner'], layout: 'admin', title: 'Konten',
    template: function () {
      return '<div class="grid grid-cols-1 gap-5 max-w-5xl"><div class="flex flex-wrap items-start justify-between gap-3"><div><h1 class="font-heading text-2xl font-semibold">Konten</h1>' +
        '<p class="text-sm text-ink-2">Artikel, tag, pengumuman popup, dan kutipan yang bisa dipindai.</p></div>' +
        '<button type="button" class="btn btn-outline btn-sm" data-reload aria-label="Segarkan data">' + UI.icon('refresh', 16) + 'Segarkan</button></div>' +
        '<div class="card"><div class="tabs px-2" role="tablist" aria-label="Bagian Konten" data-tabs></div><div class="p-4 sm:p-5" data-panel role="tabpanel"></div></div></div>';
    },
    init: function (el) {
      el.addEventListener('click', function (e) {
        var t = e.target.closest('[data-tab]');
        if (t) { C.tab = t.getAttribute('data-tab'); return paint(el); }
        if (e.target.closest('[data-reload]')) return loadTab(el, true);
        var b;
        if ((b = e.target.closest('[data-astat]'))) return articleStatus(el, b);
        if (e.target.closest('[data-tagnew]')) return tagForm(el, null);
        if ((b = e.target.closest('[data-tagedit]'))) return tagForm(el, tagById(b.getAttribute('data-tagedit')));
        if (e.target.closest('[data-annnew]')) return annForm(el, null);
        if ((b = e.target.closest('[data-annedit]'))) return annForm(el, annById(b.getAttribute('data-annedit')));
        if ((b = e.target.closest('[data-annprev]'))) { var a = annById(b.getAttribute('data-annprev')); if (a) App.annModal(a, function () {}); return; }
        if ((b = e.target.closest('[data-anntoggle]'))) return annToggle(el, annById(b.getAttribute('data-anntoggle')), b);
        if (e.target.closest('[data-quonew]')) return quoForm(el, null);
        if ((b = e.target.closest('[data-quoedit]'))) return quoForm(el, quoById(b.getAttribute('data-quoedit')));
        if ((b = e.target.closest('[data-quoview]'))) return quoView(quoById(b.getAttribute('data-quoview')));
        if ((b = e.target.closest('[data-quotoggle]'))) return quoToggle(el, quoById(b.getAttribute('data-quotoggle')), b);
        if ((b = e.target.closest('[data-copy]'))) UI.copy(b.getAttribute('data-copy')).then(function (ok) { UI.toast(ok ? 'Disalin.' : 'Gagal menyalin.', ok ? 'ok' : 'err'); });
      });
      var run = App.debounce(function () { C.f.q = $('#ct-q', el).value.trim().toLowerCase(); paintArt(el); }, 200);
      el.addEventListener('input', function (e) { if (e.target.id === 'ct-q') run(); });
      el.addEventListener('change', function (e) {
        if (e.target.id === 'ct-st') { C.f.st = e.target.value; paintArt(el); }
        if (e.target.id === 'ct-subart') { C.subArt = e.target.value; loadSubs(el, true); }
      });
    },
    show: function (el) { loadTab(el, false); }
  });

  function paint(el) {
    $('[data-tabs]', el).innerHTML = TABS.map(function (t) { return '<button type="button" role="tab" class="tab" data-tab="' + t[0] + '" aria-selected="' + (C.tab === t[0]) + '">' + t[1] + '</button>'; }).join('');
    loadTab(el, false);
  }
  function loadTab(el, force) {
    $('[data-tabs]', el).innerHTML = TABS.map(function (t) { return '<button type="button" role="tab" class="tab" data-tab="' + t[0] + '" aria-selected="' + (C.tab === t[0]) + '">' + t[1] + '</button>'; }).join('');
    var p = $('[data-panel]', el);
    if (C.tab === 'art' || C.tab === 'tag') {
      if (!C.art) p.innerHTML = UI.loading('Memuat artikel…');
      return App.swr('content:articles', 'articleAdminList', {}, function (d) { C.art = d; if (C.tab === 'art') paintArt(el); else if (C.tab === 'tag') paintTag(el); }, { fresh: 0, force: !!force, onError: function (r) { p.innerHTML = errBox(r); } });
    }
    if (C.tab === 'ann') {
      if (!C.ann) p.innerHTML = UI.loading('Memuat pengumuman…');
      return App.swr('content:ann', 'announcementAdmin', {}, function (d) { C.ann = d; if (C.tab === 'ann') paintAnn(el); }, { fresh: 0, force: !!force, onError: function (r) { p.innerHTML = errBox(r); } });
    }
    if (C.tab === 'quo') {
      if (!C.quo) p.innerHTML = UI.loading('Memuat kutipan…');
      return App.swr('content:quotes', 'quoteList', {}, function (d) { C.quo = d; if (C.tab === 'quo') paintQuo(el); }, { fresh: 0, force: !!force, onError: function (r) { p.innerHTML = errBox(r); } });
    }
    if (!C.art) App.api('articleAdminList', {}, { silent: true }).then(function (r) { if (r.success) { C.art = r.data; if (C.tab === 'sub') paintSub(el); } });
    return loadSubs(el, force);
  }

  // ---------------- Artikel ----------------
  function paintArt(el) {
    var d = C.art; if (!d) return;
    var adm = isAdmin(), s = d.summary;
    var rows = d.list.filter(function (a) {
      if (C.f.st && a.status !== C.f.st) return false;
      if (C.f.q && (a.judul + ' ' + a.kategori).toLowerCase().indexOf(C.f.q) < 0) return false;
      return true;
    });
    $('[data-panel]', el).innerHTML = '<div class="grid gap-3"><div class="flex flex-wrap items-end gap-2"><div class="grow min-w-[11rem]"><label class="label" for="ct-q">Cari</label><input class="input" type="search" id="ct-q" placeholder="Judul atau kategori" autocomplete="off" value="' + esc(C.f.q) + '"></div>' +
      UI.select({ id: 'ct-st', label: 'Status', value: C.f.st, cls: 'w-40', options: [{ value: '', label: 'Semua (' + d.list.length + ')' }, { value: 'Published', label: 'Terbit (' + s.Published + ')' }, { value: 'Draft', label: 'Draf (' + s.Draft + ')' }, { value: 'Archived', label: 'Arsip (' + s.Archived + ')' }] }) +
      (adm ? '<a class="btn btn-primary" href="#/admin/content/edit">' + UI.icon('plus', 16) + 'Artikel baru</a>' : '') + '</div>' +
      (adm ? '' : '<p class="text-xs text-ink-2">Owner hanya dapat melihat. Pengelolaan konten dilakukan Admin.</p>') +
      (rows.length ? '<ul class="grid gap-2">' + rows.map(function (a) { return artRow(a, adm); }).join('') + '</ul>' :
        UI.empty({ icon: 'list', title: d.list.length ? 'Tidak ada yang cocok' : 'Belum ada artikel', text: d.list.length ? 'Ubah kata kunci atau status.' : (adm ? 'Mulai dengan membuat artikel pertama.' : 'Admin belum membuat artikel.') })) + '</div>';
  }
  function artRow(a, adm) {
    var st = STAT[a.status] || [a.status, 'neutral'];
    var next = a.status === 'Published' ? ['Archived', 'Arsipkan'] : ['Published', a.status === 'Archived' ? 'Terbitkan ulang' : 'Terbitkan'];
    return '<li class="card p-3 grid gap-3 grid-cols-[auto_1fr] sm:grid-cols-[auto_1fr_auto] items-center">' + thumb(a.cover, 64) +
      '<div class="min-w-0 grid gap-1"><div class="font-semibold truncate">' + esc(a.judul) + '</div><div class="flex flex-wrap items-center gap-1.5">' + UI.chip(st[0], st[1]) + UI.chip(accLabel(a.access), a.access === 'Public' ? 'ok' : a.access === 'Member' ? 'info' : 'butter') +
      (a.kategori ? UI.chip(a.kategori, 'blush') : '') + '</div><div class="text-xs text-ink-2">' + UI.num(a.blocks) + ' blok · ' + UI.num(a.submissions) + ' kiriman form · diubah ' + UI.fmtDate(a.updated_at) + '</div></div>' +
      '<div class="flex flex-wrap gap-2 col-span-full sm:col-span-1 sm:justify-end">' +
      (a.status === 'Published' ? '<a class="btn btn-outline btn-sm" href="#/article?slug=' + encodeURIComponent(a.slug) + '">' + UI.icon('eye', 16) + 'Lihat</a>' : '') +
      (adm ? '<a class="btn btn-outline btn-sm" href="#/admin/content/edit?id=' + encodeURIComponent(a.article_id) + '">' + UI.icon('pencil', 16) + 'Ubah</a>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-astat="' + esc(a.article_id) + '" data-to="' + next[0] + '">' + next[1] + '</button>' : '') + '</div></li>';
  }
  async function articleStatus(el, btn) {
    UI.busyBtn(btn, true, '…');
    var r = await App.api('articleStatus', { article_id: btn.getAttribute('data-astat'), status: btn.getAttribute('data-to') });
    UI.busyBtn(btn, false);
    if (!r.success) return UI.toast(r.message, 'err');
    invalidateReader(); UI.toast(r.message, 'ok'); loadTab(el, true);
  }

  // ---------------- Tag ----------------
  function tagById(id) { return ((C.art && C.art.tags) || []).filter(function (t) { return t.tag_id === id; })[0]; }
  function paintTag(el) {
    var adm = isAdmin(), tags = (C.art && C.art.tags) || [];
    $('[data-panel]', el).innerHTML = '<div class="grid gap-3"><div class="flex flex-wrap items-center justify-between gap-2"><p class="text-sm text-ink-2">Tag membantu pembaca menyaring artikel. Tag nonaktif tidak tampil di artikel.</p>' +
      (adm ? '<button type="button" class="btn btn-primary" data-tagnew>' + UI.icon('plus', 16) + 'Tag baru</button>' : '') + '</div>' +
      (tags.length ? '<ul class="flex flex-wrap gap-2">' + tags.map(function (t) {
        return '<li class="card-flat pl-3 pr-1.5 py-1.5 flex items-center gap-2 text-sm"><span class="font-semibold">#' + esc(t.nama) + '</span>' + (t.status === 'Aktif' ? '' : UI.chip('Nonaktif', 'neutral')) +
          (adm ? '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-tagedit="' + esc(t.tag_id) + '" aria-label="Ubah tag ' + esc(t.nama) + '">' + UI.icon('pencil', 16) + '</button>' : '') + '</li>';
      }).join('') + '</ul>' : UI.empty({ icon: 'tag', title: 'Belum ada tag', text: adm ? 'Buat tag lalu pilih di editor artikel.' : 'Admin belum membuat tag.' })) + '</div>';
  }
  function tagForm(el, t) {
    var m = UI.modal({
      title: t ? 'Ubah tag' : 'Tag baru',
      body: '<form data-tform novalidate class="grid gap-3">' + UI.field({ id: 'tg-nama', label: 'Nama tag', required: true, maxlength: 30, value: t ? t.nama : '', placeholder: 'mis. Resep' }) +
        '<div class="divide-y divider">' + UI.switchRow({ id: 'tg-aktif', label: 'Tag aktif', hint: 'Nonaktif = tidak tampil di artikel dan filter.', checked: t ? t.status === 'Aktif' : true }) + '</div>' +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">Simpan</button></div></form>'
    });
    var f = $('[data-tform]', m.el);
    f.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(f);
      var nama = $('#tg-nama', f).value.trim();
      if (nama.length < 2) { UI.fieldError(f, 'tg-nama', 'Isi nama tag (minimal 2 huruf).'); return $('#tg-nama', f).focus(); }
      var btn = $('[type=submit]', f); UI.busyBtn(btn, true, 'Menyimpan…');
      var r = await App.api('tagSave', { tag_id: t ? t.tag_id : '', nama: nama, status: $('#tg-aktif', f).checked ? 'Aktif' : 'Nonaktif' });
      UI.busyBtn(btn, false);
      if (!r.success) return UI.formError(f, r.message);
      invalidateReader(); m.close(true); UI.toast(r.message, 'ok'); loadTab(el, true);
    });
  }

  // ---------------- Pengumuman ----------------
  function annById(id) { return ((C.ann && C.ann.list) || []).filter(function (a) { return a.announcement_id === id; })[0]; }
  var KEADAAN = { Tayang: 'ok', Terjadwal: 'info', Berakhir: 'neutral', Nonaktif: 'neutral' };
  function paintAnn(el) {
    var adm = isAdmin(), list = (C.ann && C.ann.list) || [];
    $('[data-panel]', el).innerHTML = '<div class="grid gap-3"><div class="flex flex-wrap items-center justify-between gap-2"><p class="text-sm text-ink-2">Popup muncul di halaman toko untuk target yang dipilih, sesuai jadwal dan frekuensinya.</p>' +
      (adm ? '<button type="button" class="btn btn-primary" data-annnew>' + UI.icon('plus', 16) + 'Pengumuman baru</button>' : '') + '</div>' +
      (list.length ? '<ul class="grid gap-3 md:grid-cols-2">' + list.map(function (a) { return annCard(a, adm); }).join('') + '</ul>' :
        UI.empty({ icon: 'bell', title: 'Belum ada pengumuman', text: adm ? 'Buat pengumuman untuk promo, info libur, atau kabar lain.' : 'Admin belum membuat pengumuman.' })) + '</div>';
  }
  function annCard(a, adm) {
    var freq = a.frekuensi === 'Berulang' ? 'Berulang tiap ' + UI.num(a.interval_jam) + ' jam' : 'Sekali per pengguna';
    return '<li class="card p-4 grid gap-2 content-start"><div class="flex flex-wrap items-center gap-1.5"><b class="font-heading text-lg mr-auto">' + esc(a.judul) + '</b>' + UI.chip(a.keadaan, KEADAAN[a.keadaan] || 'neutral') + '</div>' +
      (a.teks ? '<p class="text-sm text-ink-2 line-clamp-2">' + esc(a.teks) + '</p>' : '') +
      '<dl class="kv" style="grid-template-columns:6rem 1fr"><dt>Target</dt><dd>' + esc(a.target === 'Public' ? 'Semua pengunjung' : accLabel(a.target)) + '</dd>' +
      '<dt>Jadwal</dt><dd>' + UI.fmtDate(a.mulai, true) + ' → ' + (a.berakhir ? UI.fmtDate(a.berakhir, true) : 'tanpa akhir') + '</dd>' +
      '<dt>Frekuensi</dt><dd>' + freq + ' · prioritas ' + a.prioritas + '</dd><dt>Tayang</dt><dd class="tnum">' + UI.num(a.tayang) + '× ke ' + UI.num(a.pengunjung) + ' pengunjung</dd></dl>' +
      '<div class="flex flex-wrap gap-2 pt-1"><button type="button" class="btn btn-outline btn-sm" data-annprev="' + esc(a.announcement_id) + '">' + UI.icon('eye', 16) + 'Pratinjau</button>' +
      (adm ? '<button type="button" class="btn btn-outline btn-sm" data-annedit="' + esc(a.announcement_id) + '">' + UI.icon('pencil', 16) + 'Ubah</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-anntoggle="' + esc(a.announcement_id) + '">' + (a.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan') + '</button>' : '') + '</div></li>';
  }
  function annBody(a, over) {
    var b = { announcement_id: a.announcement_id, judul: a.judul, teks: a.teks, target: a.target, mulai: a.mulai, berakhir: a.berakhir, frekuensi: a.frekuensi, interval_jam: a.interval_jam, prioritas: a.prioritas, cta_label: a.cta_label, cta_url: a.cta_url, status: a.status };
    return Object.assign(b, over || {});
  }
  async function annToggle(el, a, btn) {
    if (!a) return;
    UI.busyBtn(btn, true, '…');
    var r = await App.api('announcementSave', annBody(a, { status: a.status === 'Aktif' ? 'Nonaktif' : 'Aktif' }));
    UI.busyBtn(btn, false);
    if (!r.success) return UI.toast(r.message, 'err');
    UI.toast(a.status === 'Aktif' ? 'Pengumuman dinonaktifkan.' : 'Pengumuman diaktifkan.', 'ok'); loadTab(el, true);
  }
  function annForm(el, a) {
    var edit = !!a, img = { data: '', rm: false }, now = new Date();
    var m = UI.modal({
      title: edit ? 'Ubah pengumuman' : 'Pengumuman baru', wide: true,
      body: '<form data-aform novalidate class="grid gap-3">' + UI.field({ id: 'an-judul', label: 'Judul', required: true, maxlength: 80, value: edit ? a.judul : '' }) +
        ta('an-teks', 'Teks', { max: 600, rows: 3, value: edit ? a.teks : '', hint: 'Boleh kosong bila memakai gambar.' }) +
        '<div class="flex items-center gap-3">' + '<div class="rounded-lg overflow-hidden bg-tint grid place-items-center text-primary/40 w-20 h-20 shrink-0" data-prev>' + (edit && a.gambar ? '<img src="' + esc(a.gambar) + '" alt="" class="content-img w-full h-full object-cover" referrerpolicy="no-referrer">' : UI.icon('image', 28)) + '</div>' +
        '<div class="grid gap-1.5"><label class="btn btn-outline btn-sm cursor-pointer">' + UI.icon('upload', 16) + '<span data-lbl>' + (edit && a.gambar ? 'Ganti gambar' : 'Unggah gambar (opsional)') + '</span><input type="file" class="sr-only" accept="image/png,image/jpeg,image/webp" id="an-file"></label>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-rmimg ' + (edit && a.gambar ? '' : 'hidden') + '>Hapus gambar</button></div></div><div data-err-for="an-file"></div>' +
        '<div class="grid sm:grid-cols-2 gap-3">' + UI.field({ id: 'an-cta', label: 'Label tombol (opsional)', maxlength: 30, value: edit ? a.cta_label : '' }) + UI.field({ id: 'an-url', label: 'Tautan tombol', maxlength: 300, value: edit ? a.cta_url : '', placeholder: 'https://… atau #/shop', hint: 'Hanya https:// atau tautan dalam aplikasi (#/…).' }) + '</div>' +
        '<div class="grid sm:grid-cols-3 gap-3">' + UI.select({ id: 'an-target', label: 'Target', required: true, value: edit ? a.target : 'Public', options: [{ value: 'Public', label: 'Semua pengunjung' }, { value: 'Member', label: App.label('customer', 'Member') + ' ke atas' }, { value: 'Community', label: App.label('customer', 'Community') }] }) +
        UI.field({ id: 'an-mulai', label: 'Mulai tayang', type: 'datetime-local', required: true, value: toLocal(edit ? a.mulai : now.toISOString()) }) + UI.field({ id: 'an-akhir', label: 'Berakhir (opsional)', type: 'datetime-local', value: edit ? toLocal(a.berakhir) : '' }) + '</div>' +
        '<div class="grid sm:grid-cols-3 gap-3">' + UI.select({ id: 'an-frek', label: 'Frekuensi', value: edit ? a.frekuensi : 'Sekali', options: [{ value: 'Sekali', label: 'Sekali per pengguna' }, { value: 'Berulang', label: 'Berulang' }] }) +
        UI.field({ id: 'an-int', label: 'Ulangi tiap (jam)', type: 'number', min: 1, max: 720, inputmode: 'numeric', value: edit && a.interval_jam ? String(a.interval_jam) : '24', cls: 'an-int' }) +
        UI.field({ id: 'an-pri', label: 'Prioritas (1–100)', type: 'number', min: 1, max: 100, inputmode: 'numeric', value: edit ? String(a.prioritas) : '50', hint: 'Lebih besar tampil lebih dulu.' }) + '</div>' +
        '<div class="divide-y divider">' + UI.switchRow({ id: 'an-aktif', label: 'Pengumuman aktif', checked: edit ? a.status === 'Aktif' : true }) + '</div>' +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">' + (edit ? 'Simpan' : 'Buat pengumuman') + '</button></div></form>'
    });
    var f = $('[data-aform]', m.el);
    function syncFreq() { var rep = $('#an-frek', f).value === 'Berulang'; $('.an-int', f).hidden = !rep; }
    syncFreq();
    f.addEventListener('change', async function (e) {
      if (e.target.id === 'an-frek') return syncFreq();
      if (e.target.id !== 'an-file') return;
      var file = e.target.files && e.target.files[0]; if (!file) return;
      UI.fieldError(f, 'an-file', '');
      try {
        img.data = await App.compressImage(file, 1200, 0.82); img.rm = false;
        $('[data-prev]', f).innerHTML = '<img src="' + img.data + '" alt="" class="w-full h-full object-cover">'; $('[data-lbl]', f).textContent = 'Ganti gambar'; $('[data-rmimg]', f).hidden = false;
      } catch (err) { img.data = ''; UI.fieldError(f, 'an-file', err.message); }
    });
    f.addEventListener('click', function (e) {
      if (!e.target.closest('[data-rmimg]')) return;
      img.data = ''; img.rm = true; $('[data-prev]', f).innerHTML = UI.icon('image', 28); $('[data-lbl]', f).textContent = 'Unggah gambar (opsional)'; e.target.closest('[data-rmimg]').hidden = true;
    });
    f.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(f);
      var v = function (id) { return $('#' + id, f).value.trim(); }, bad = false;
      function err(id, msg) { UI.fieldError(f, id, msg); if (!bad) $('#' + id, f).focus(); bad = true; }
      var rep = v('an-frek') === 'Berulang', intv = Number(v('an-int')), pri = Number(v('an-pri')), mulai = fromLocal(v('an-mulai')), akhir = fromLocal(v('an-akhir')), url = v('an-url'), lab = v('an-cta');
      if (v('an-judul').length < 2) err('an-judul', 'Isi judul (minimal 2 huruf).');
      if (!v('an-teks') && !img.data && !(edit && a.gambar && !img.rm)) err('an-teks', 'Isi teks atau unggah gambar.');
      if (!mulai) err('an-mulai', 'Isi waktu mulai.');
      if (akhir && mulai && Date.parse(akhir) <= Date.parse(mulai)) err('an-akhir', 'Harus setelah waktu mulai.');
      if (rep && !(intv >= 1 && intv <= 720 && Math.floor(intv) === intv)) err('an-int', 'Isi 1 – 720 jam.');
      if (!(pri >= 1 && pri <= 100 && Math.floor(pri) === pri)) err('an-pri', 'Isi 1 – 100.');
      if (lab && !url) err('an-url', 'Isi tautan untuk tombol.');
      if (url && !LINK_RE.test(url)) err('an-url', 'Harus diawali https:// atau #/');
      if (url && !lab) err('an-cta', 'Isi label tombol.');
      if (bad) return;
      var body = { announcement_id: edit ? a.announcement_id : '', judul: v('an-judul'), teks: v('an-teks'), target: v('an-target'), mulai: mulai, berakhir: akhir, frekuensi: rep ? 'Berulang' : 'Sekali', interval_jam: rep ? intv : 0, prioritas: pri, cta_label: lab, cta_url: url, status: $('#an-aktif', f).checked ? 'Aktif' : 'Nonaktif' };
      if (img.data) body.gambar = img.data; else if (img.rm) body.hapus_gambar = true;
      var btn = $('[type=submit]', f); UI.busyBtn(btn, true, 'Menyimpan…');
      var r = await App.api('announcementSave', body);
      UI.busyBtn(btn, false);
      if (!r.success) return UI.formError(f, r.message);
      m.close(true); UI.toast(r.message, 'ok'); loadTab(el, true);
    });
  }

  // ---------------- Kutipan QR ----------------
  function quoById(id) { return ((C.quo && C.quo.list) || []).filter(function (q) { return q.campaign_id === id; })[0]; }
  function quoLink(kode) { return location.origin + location.pathname + '#/quote?kode=' + encodeURIComponent(kode); }
  function paintQuo(el) {
    var adm = isAdmin(), list = (C.quo && C.quo.list) || [];
    $('[data-panel]', el).innerHTML = '<div class="grid gap-3"><div class="flex flex-wrap items-center justify-between gap-2"><p class="text-sm text-ink-2">Kutipan yang tampil saat QR dipindai — cocok untuk kemasan, kartu ucapan, atau meja.</p>' +
      (adm ? '<button type="button" class="btn btn-primary" data-quonew>' + UI.icon('plus', 16) + 'Kutipan baru</button>' : '') + '</div>' +
      (list.length ? '<ul class="grid gap-3 md:grid-cols-2">' + list.map(function (c) {
        var win = c.jendela === 'Berlaku';
        return '<li class="card p-4 grid gap-2 content-start"><div class="flex flex-wrap items-center gap-1.5"><b class="font-heading text-lg mr-auto">' + esc(c.nama) + '</b>' + UI.chip(c.status === 'Aktif' ? 'Aktif' : 'Nonaktif', c.status === 'Aktif' ? 'ok' : 'neutral') + (c.status === 'Aktif' && !win ? UI.chip('Di luar jadwal', 'warn') : '') + '</div>' +
          '<p class="text-sm line-clamp-3">“' + esc(c.teks) + '”' + (c.sumber ? ' <span class="text-ink-2">— ' + esc(c.sumber) + '</span>' : '') + '</p>' +
          '<div class="flex items-center gap-2"><span class="font-mono tnum text-lg font-bold tracking-wider">' + esc(c.kode) + '</span><button type="button" class="btn btn-ghost btn-icon" data-copy="' + esc(c.kode) + '" aria-label="Salin kode ' + esc(c.kode) + '">' + UI.icon('copy', 18) + '</button></div>' +
          '<div class="text-xs text-ink-2">' + (c.berlaku_dari || c.berlaku_sampai ? esc(c.berlaku_dari || 'sekarang') + ' → ' + esc(c.berlaku_sampai || 'tanpa akhir') : 'Berlaku kapan saja') + '</div>' +
          '<div class="flex flex-wrap gap-2 pt-1"><button type="button" class="btn btn-outline btn-sm" data-quoview="' + esc(c.campaign_id) + '">' + UI.icon('barcode', 16) + 'Barcode & QR</button>' +
          (adm ? '<button type="button" class="btn btn-outline btn-sm" data-quoedit="' + esc(c.campaign_id) + '">' + UI.icon('pencil', 16) + 'Ubah</button><button type="button" class="btn btn-ghost btn-sm" data-quotoggle="' + esc(c.campaign_id) + '">' + (c.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan') + '</button>' : '') + '</div></li>';
      }).join('') + '</ul>' : UI.empty({ icon: 'barcode', title: 'Belum ada kutipan', text: adm ? 'Buat kutipan, lalu cetak QR-nya.' : 'Admin belum membuat kutipan.' })) + '</div>';
  }
  function quoView(c) {
    if (!c) return;
    var link = quoLink(c.kode), qr = '';
    try { qr = window.QR.svg(link, { label: 'QR kutipan ' + c.kode, size: 176 }); } catch (e) { qr = '<div class="text-xs text-ink-2">QR tidak dapat dibuat.</div>'; }
    UI.modal({
      title: c.nama, wide: true,
      body: '<div class="grid gap-4"><figure class="art-quote"><blockquote>' + esc(c.teks) + '</blockquote>' + (c.sumber ? '<figcaption>— ' + esc(c.sumber) + '</figcaption>' : '') + '</figure>' +
        '<div class="grid sm:grid-cols-2 gap-4"><div class="bg-white rounded-md p-4 border divider grid gap-2 content-center"><div class="text-center text-xs text-ink-2">Barcode kode</div>' + window.Barcode.svg(c.kode, { height: 80, cssHeight: '90px' }) +
        '<div class="text-center font-mono tnum text-lg font-bold tracking-wider text-black">' + esc(c.kode) + '</div></div>' +
        '<div class="bg-white rounded-md p-4 border divider grid gap-2 justify-items-center"><div class="text-xs text-ink-2">QR (dipindai kamera HP)</div>' + qr + '</div></div><div class="text-xs text-ink-2 break-all">Tautan: ' + esc(link) + '</div></div>'
    });
  }
  function quoBody(c, over) { return Object.assign({ campaign_id: c.campaign_id, nama: c.nama, teks: c.teks, sumber: c.sumber, berlaku_dari: c.berlaku_dari, berlaku_sampai: c.berlaku_sampai, status: c.status }, over || {}); }
  async function quoToggle(el, c, btn) {
    if (!c) return;
    UI.busyBtn(btn, true, '…');
    var r = await App.api('quoteSave', quoBody(c, { status: c.status === 'Aktif' ? 'Nonaktif' : 'Aktif' }));
    UI.busyBtn(btn, false);
    if (!r.success) return UI.toast(r.message, 'err');
    UI.toast(c.status === 'Aktif' ? 'Kutipan dinonaktifkan.' : 'Kutipan diaktifkan.', 'ok'); loadTab(el, true);
  }
  function quoForm(el, c) {
    var edit = !!c;
    var m = UI.modal({
      title: edit ? 'Ubah kutipan' : 'Kutipan baru',
      body: '<form data-qform novalidate class="grid gap-3">' + UI.field({ id: 'qt-nama', label: 'Nama kampanye', required: true, maxlength: 80, value: edit ? c.nama : '', placeholder: 'mis. Kutipan Jumat' }) +
        ta('qt-teks', 'Kutipan', { required: true, max: 300, rows: 3, value: edit ? c.teks : '' }) + UI.field({ id: 'qt-sumber', label: 'Sumber (opsional)', maxlength: 60, value: edit ? c.sumber : '' }) +
        '<div class="grid sm:grid-cols-2 gap-3">' + UI.field({ id: 'qt-dari', label: 'Berlaku dari (opsional)', type: 'date', value: edit ? c.berlaku_dari : '' }) + UI.field({ id: 'qt-sampai', label: 'Berlaku sampai (opsional)', type: 'date', value: edit ? c.berlaku_sampai : '' }) + '</div>' +
        (edit ? '<div class="text-xs text-ink-2">Kode <b class="font-mono">' + esc(c.kode) + '</b> tidak berubah, jadi QR yang sudah dicetak tetap berfungsi.</div>' : '') +
        '<div class="divide-y divider">' + UI.switchRow({ id: 'qt-aktif', label: 'Kutipan aktif', checked: edit ? c.status === 'Aktif' : true }) + '</div>' +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">' + (edit ? 'Simpan' : 'Buat kutipan') + '</button></div></form>'
    });
    var f = $('[data-qform]', m.el);
    f.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(f);
      var v = function (id) { return $('#' + id, f).value.trim(); };
      if (v('qt-nama').length < 2) { UI.fieldError(f, 'qt-nama', 'Isi nama kampanye.'); return $('#qt-nama', f).focus(); }
      if (v('qt-teks').length < 3) { UI.fieldError(f, 'qt-teks', 'Isi kutipan (minimal 3 karakter).'); return $('#qt-teks', f).focus(); }
      if (v('qt-dari') && v('qt-sampai') && v('qt-sampai') < v('qt-dari')) { UI.fieldError(f, 'qt-sampai', 'Tidak boleh sebelum tanggal mulai.'); return; }
      var btn = $('[type=submit]', f); UI.busyBtn(btn, true, 'Menyimpan…');
      var r = await App.api('quoteSave', { campaign_id: edit ? c.campaign_id : '', nama: v('qt-nama'), teks: v('qt-teks'), sumber: v('qt-sumber'), berlaku_dari: v('qt-dari'), berlaku_sampai: v('qt-sampai'), status: $('#qt-aktif', f).checked ? 'Aktif' : 'Nonaktif' });
      UI.busyBtn(btn, false);
      if (!r.success) return UI.formError(f, r.message);
      m.close(true); UI.toast(edit ? r.message : r.message + ' Kode: ' + r.data.kode, 'ok'); loadTab(el, true);
    });
  }

  // ---------------- Kiriman Form ----------------
  function loadSubs(el, force) {
    var p = $('[data-panel]', el);
    if (!C.subs) p.innerHTML = UI.loading('Memuat kiriman…');
    return App.swr('content:subs:' + C.subArt, 'popupSubmissions', { article_id: C.subArt }, function (d) { C.subs = d; if (C.tab === 'sub') paintSub(el); }, { fresh: 0, force: !!force, onError: function (r) { p.innerHTML = errBox(r); } });
  }
  function paintSub(el) {
    var list = (C.subs && C.subs.list) || [], arts = ((C.art && C.art.list) || []).filter(function (a) { return a.submissions > 0; });
    $('[data-panel]', el).innerHTML = '<div class="grid gap-3"><div class="flex flex-wrap items-end gap-2">' +
      UI.select({ id: 'ct-subart', label: 'Artikel', value: C.subArt, cls: 'w-full sm:w-72', options: [{ value: '', label: 'Semua artikel' }].concat(arts.map(function (a) { return { value: a.article_id, label: a.judul + ' (' + a.submissions + ')' }; })) }) +
      '<div class="text-xs text-ink-2 pb-2">' + UI.num(list.length) + ' kiriman terbaru (maks. 300)</div></div>' +
      (list.length ? '<ul class="grid gap-2">' + list.map(function (s) {
        return '<li class="card p-3 grid gap-1"><div class="flex flex-wrap items-center gap-x-2 gap-y-1"><b class="text-sm">' + esc(s.nama || '(tanpa nama)') + '</b>' + (s.member_id ? '<span class="font-mono tnum text-xs text-ink-2">' + esc(s.member_id) + '</span>' : UI.chip('Tamu', 'neutral')) +
          '<span class="text-xs text-ink-2 ml-auto">' + UI.fmtDate(s.ts, true) + '</span></div><div class="text-xs text-ink-2">' + esc(s.artikel) + ' › ' + esc(s.form) + '</div>' +
          '<div class="text-sm">' + [s.wa, s.email].filter(Boolean).map(esc).join(' · ') + '</div>' + (s.pesan ? '<div class="text-sm text-ink-2">“' + esc(s.pesan) + '”</div>' : '') + '</li>';
      }).join('') + '</ul>' : UI.empty({ icon: 'list', title: 'Belum ada kiriman', text: 'Kiriman dari blok Popup Form di artikel akan tercatat di sini.' })) + '</div>';
  }

  // ============================================================
  // EDITOR ARTIKEL
  // ============================================================
  var E = null;
  var BTYPES = [['CTA', 'Tombol ajakan (CTA)', 'sparkles'], ['Popup Form', 'Popup Form', 'list'], ['Promo Banner', 'Promo Banner', 'image'], ['Quote', 'Kutipan', 'type']];

  Router.register('admin/content/edit', {
    access: ['admin'], layout: 'admin', title: 'Editor Artikel',
    template: function () { return '<div class="grid grid-cols-1 gap-4 max-w-4xl" data-ed>' + UI.loading('Memuat editor…') + '</div>'; },
    init: function (el) {
      el.addEventListener('click', function (e) {
        var b;
        if (e.target.closest('[data-ed-back]')) return back();
        if (e.target.closest('[data-reload]')) return Router.resolve();
        if ((b = e.target.closest('[data-tagpick]'))) { toggleTag(b.getAttribute('data-tagpick')); return paintTags(el); }
        if ((b = e.target.closest('[data-addblock]'))) { return blockForm(el, { id: newId(), tipe: b.getAttribute('data-addblock') }, true); }
        if ((b = e.target.closest('[data-bedit]'))) { var blk = E.blocks[Number(b.getAttribute('data-bedit'))]; if (blk) blockForm(el, blk, false); return; }
        if ((b = e.target.closest('[data-bup]'))) return moveBlock(el, Number(b.getAttribute('data-bup')), -1);
        if ((b = e.target.closest('[data-bdown]'))) return moveBlock(el, Number(b.getAttribute('data-bdown')), 1);
        if ((b = e.target.closest('[data-bdel]'))) return delBlock(el, Number(b.getAttribute('data-bdel')));
        if (e.target.closest('[data-ed-preview]')) return preview(el);
      });
      el.addEventListener('input', function (e) {
        if (!E) return; E.dirty = true;
        if (e.target.id) UI.fieldError($('[data-ed-form]', el), e.target.id, '');
        if (e.target.id === 'ar-isi') $('[data-isicount]', el).textContent = UI.num(e.target.value.length) + ' / 20.000';
      });
      el.addEventListener('change', async function (e) {
        if (!E || e.target.id !== 'ar-cover') return;
        var f = e.target.files && e.target.files[0], form = $('[data-ed-form]', el); if (!f) return;
        UI.fieldError(form, 'ar-cover', '');
        try {
          E.cover = await App.compressImage(f, 1200, 0.82); E.dirty = true;
          $('[data-cover]', el).innerHTML = '<img src="' + E.cover + '" alt="Cover" class="w-full h-full object-cover">';
        } catch (err) { UI.fieldError(form, 'ar-cover', err.message); }
      });
      el.addEventListener('submit', function (e) { if (e.target.matches('[data-ed-form]')) { e.preventDefault(); save(el); } });
    },
    show: async function (el, params) {
      var box = $('[data-ed]', el), id = String((params && params.id) || '');
      box.innerHTML = UI.loading('Memuat editor…');
      var cats = [], tags = [];
      var lr = await App.api('articleAdminList', {}, { silent: true });
      if (!lr.success) { box.innerHTML = errBox(lr); return; }
      cats = lr.data.categories; tags = lr.data.tags;
      var a = { judul: '', ringkasan: '', kategori: '', access_level: 'Public', status: 'Draft', isi: '', tag_ids: [], blocks: [], cover: '' };
      if (id) {
        var gr = await App.api('articleGet', { article_id: id }, { silent: true });
        if (!gr.success) { box.innerHTML = UI.empty({ icon: 'alert', title: 'Artikel tidak ditemukan', text: gr.message, html: '<a class="btn btn-primary" href="#/admin/content">Kembali</a>' }); return; }
        a = gr.data.article;
      }
      E = { id: id, judul: a.judul, ringkasan: a.ringkasan, kategori: a.kategori, access: a.access, status: a.status || 'Draft', isi: a.isi || '', tag_ids: (a.tag_ids || []).slice(), blocks: (a.blocks || []).map(function (b) { return Object.assign({}, b); }),
        coverUrl: a.cover || '', cover: '', cats: cats, tags: tags, dirty: false, busy: false };
      E.access = a.access || a.access_level || 'Public';
      paintEditor(el);
    }
  });

  function back() {
    if (E && E.dirty && !window.confirm('Perubahan belum disimpan. Tetap keluar?')) return;
    if (E) E.dirty = false;
    Router.go('admin/content');
  }
  function toggleTag(id) { var i = E.tag_ids.indexOf(id); if (i < 0) E.tag_ids.push(id); else E.tag_ids.splice(i, 1); E.dirty = true; }
  function paintTags(el) {
    var act = E.tags.filter(function (t) { return t.status === 'Aktif' || E.tag_ids.indexOf(t.tag_id) > -1; });
    $('[data-tagpick-box]', el).innerHTML = act.length ? act.map(function (t) {
      var on = E.tag_ids.indexOf(t.tag_id) > -1;
      return '<button type="button" class="chip ' + (on ? 'chip-info' : 'chip-neutral') + ' cursor-pointer" data-tagpick="' + esc(t.tag_id) + '" aria-pressed="' + on + '">' + (on ? '✓ ' : '') + '#' + esc(t.nama) + '</button>';
    }).join('') : '<span class="text-sm text-ink-2">Belum ada tag. Buat di tab Tag pada halaman Konten.</span>';
  }

  function paintEditor(el) {
    var box = $('[data-ed]', el);
    box.innerHTML = '<div class="flex flex-wrap items-center justify-between gap-2"><div class="flex items-center gap-2"><button type="button" class="btn btn-ghost btn-sm -ml-2" data-ed-back>' + UI.icon('chevronLeft', 16) + 'Konten</button>' +
      '<h1 class="font-heading text-2xl font-semibold">' + (E.id ? 'Ubah artikel' : 'Artikel baru') + '</h1></div></div>' +
      '<form data-ed-form novalidate class="grid gap-4"><div class="card p-4 sm:p-5 grid gap-3">' +
      UI.field({ id: 'ar-judul', label: 'Judul', required: true, maxlength: 120, value: E.judul }) +
      ta('ar-ring', 'Ringkasan', { max: 240, rows: 2, value: E.ringkasan, hint: 'Tampil di daftar artikel.' }) +
      '<div class="grid sm:grid-cols-3 gap-3"><div><label class="label" for="ar-kat">Kategori<span class="req" aria-hidden="true">*</span></label><input class="input" id="ar-kat" list="ar-kat-list" maxlength="40" required value="' + esc(E.kategori) + '" autocomplete="off"><datalist id="ar-kat-list">' + E.cats.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist><div data-err-for="ar-kat"></div></div>' +
      UI.select({ id: 'ar-akses', label: 'Siapa yang boleh membaca', required: true, value: E.access, options: ACCESS.map(function (o) { return { value: o.value, label: o.value === 'Public' ? o.label : accLabel(o.value) + ' saja' }; }) }) +
      UI.select({ id: 'ar-status', label: 'Status', value: E.status, options: [{ value: 'Draft', label: 'Draf (belum tampil)' }, { value: 'Published', label: 'Terbit' }, { value: 'Archived', label: 'Arsip (disembunyikan)' }] }) + '</div>' +
      '<div><div class="label">Tag</div><div class="flex flex-wrap gap-1.5" data-tagpick-box></div></div></div>' +
      '<div class="card p-4 sm:p-5 grid gap-2"><div class="label">Cover<span class="req" aria-hidden="true">*</span></div><div class="flex items-center gap-3">' +
      '<div class="rounded-lg overflow-hidden bg-tint grid place-items-center text-primary/40 w-40 aspect-[16/9] shrink-0" data-cover>' + (E.coverUrl ? '<img src="' + esc(E.coverUrl) + '" alt="Cover" class="content-img w-full h-full object-cover" referrerpolicy="no-referrer">' : UI.icon('image', 32)) + '</div>' +
      '<div class="grid gap-1"><label class="btn btn-outline btn-sm cursor-pointer w-fit">' + UI.icon('upload', 16) + '<span>' + (E.coverUrl ? 'Ganti cover' : 'Unggah cover') + '</span><input type="file" class="sr-only" id="ar-cover" accept="image/png,image/jpeg,image/webp"></label>' +
      '<span class="text-xs text-ink-2">PNG/JPG/WebP, otomatis dikecilkan. Wajib untuk artikel baru.</span></div></div><div data-err-for="ar-cover"></div></div>' +
      '<div class="card p-4 sm:p-5 grid gap-2">' + ta('ar-isi', 'Isi artikel', { max: 20000, rows: 14, value: E.isi, hint: '## Judul bagian · ### Sub-judul · - daftar · 1. daftar berurut · > kutipan · **tebal** · *miring* · [teks](https://…)' }) +
      '<div class="text-xs text-ink-2 text-right" data-isicount>' + UI.num(E.isi.length) + ' / 20.000</div></div>' +
      '<div class="card p-4 sm:p-5 grid gap-3"><div><h2 class="font-heading text-lg font-semibold">Blok</h2><p class="text-xs text-ink-2">Tampil berurutan di bawah isi artikel. Maksimal 20 blok.</p></div><div data-blocks></div>' +
      '<div class="flex flex-wrap gap-2">' + BTYPES.map(function (t) { return '<button type="button" class="btn btn-outline btn-sm" data-addblock="' + t[0] + '">' + UI.icon('plus', 16) + esc(t[1]) + '</button>'; }).join('') + '</div></div>' +
      '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sticky bottom-0 py-3 px-1 -mx-1 bg-[#fdfbf7] border-t border-line z-10"><button type="button" class="btn btn-outline" data-ed-back>Batal</button>' +
      '<button type="button" class="btn btn-outline" data-ed-preview>' + UI.icon('eye', 16) + 'Pratinjau</button><button type="submit" class="btn btn-primary">Simpan artikel</button></div></form>';
    paintTags(el); paintBlocks(el);
  }

  function blockSummary(b) {
    if (b.tipe === 'CTA') return [b.judul, b.label + ' → ' + b.tautan];
    if (b.tipe === 'Popup Form') return [b.judul, 'Isian: ' + ['nama', 'wa', 'email', 'pesan'].filter(function (k) { return b['ask_' + k]; }).join(', ')];
    if (b.tipe === 'Promo Banner') return [b.judul, (b.gambar || b._img ? 'dengan gambar' : 'tanpa gambar') + (b.label ? ' · tombol ' + b.label : '')];
    return ['“' + b.teks + '”', b.sumber ? '— ' + b.sumber : ''];
  }
  function paintBlocks(el) {
    var n = E.blocks.length;
    $('[data-blocks]', el).innerHTML = n ? '<ol class="grid gap-2">' + E.blocks.map(function (b, i) {
      var s = blockSummary(b), meta = BTYPES.filter(function (t) { return t[0] === b.tipe; })[0] || ['', b.tipe, 'list'];
      return '<li class="card-flat p-2.5 grid grid-cols-[auto_1fr_auto] gap-2.5 items-center"><span class="chip chip-neutral">' + (i + 1) + '</span><div class="min-w-0"><div class="text-xs text-ink-2">' + esc(meta[1]) + '</div><div class="text-sm font-semibold truncate">' + esc(s[0]) + '</div>' + (s[1] ? '<div class="text-xs text-ink-2 truncate">' + esc(s[1]) + '</div>' : '') + '</div>' +
        '<div class="flex items-center"><button type="button" class="btn btn-ghost btn-icon btn-sm" data-bup="' + i + '" ' + (i === 0 ? 'disabled' : '') + ' aria-label="Naikkan blok ' + (i + 1) + '"><span style="display:inline-flex;transform:rotate(180deg)">' + UI.icon('chevronDown', 18) + '</span></button>' +
        '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-bdown="' + i + '" ' + (i === n - 1 ? 'disabled' : '') + ' aria-label="Turunkan blok ' + (i + 1) + '">' + UI.icon('chevronDown', 18) + '</button>' +
        '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-bedit="' + i + '" aria-label="Ubah blok ' + (i + 1) + '">' + UI.icon('pencil', 16) + '</button>' +
        '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-bdel="' + i + '" aria-label="Hapus blok ' + (i + 1) + '">' + UI.icon('trash', 16) + '</button></div></li>';
    }).join('') + '</ol>' : '<p class="text-sm text-ink-2">Belum ada blok. Tambahkan tombol ajakan, formulir, banner promo, atau kutipan.</p>';
  }
  function moveBlock(el, i, d) {
    var j = i + d; if (j < 0 || j >= E.blocks.length) return;
    var t = E.blocks[i]; E.blocks[i] = E.blocks[j]; E.blocks[j] = t; E.dirty = true; paintBlocks(el);
  }
  async function delBlock(el, i) {
    var b = E.blocks[i]; if (!b) return;
    var ok = await UI.confirm({ title: 'Hapus blok?', message: 'Blok “' + blockSummary(b)[0] + '” akan dihapus dari artikel setelah Anda menyimpan.', okText: 'Hapus', danger: true });
    if (!ok) return;
    E.blocks.splice(i, 1); E.dirty = true; paintBlocks(el);
  }

  function blockForm(el, b, isNew) {
    var t = b.tipe, img = { data: b._img || '', rm: !!b._rm };
    var fields = '';
    if (t === 'CTA') fields = UI.field({ id: 'bl-judul', label: 'Judul', required: true, maxlength: 80, value: b.judul || '' }) + ta('bl-teks', 'Teks (opsional)', { max: 300, rows: 2, value: b.teks || '' }) +
      '<div class="grid sm:grid-cols-2 gap-3">' + UI.field({ id: 'bl-label', label: 'Label tombol', required: true, maxlength: 30, value: b.label || '' }) + UI.field({ id: 'bl-url', label: 'Tautan', required: true, maxlength: 300, value: b.tautan || '', placeholder: 'https://… atau #/shop', hint: 'https:// atau tautan dalam aplikasi (#/…).' }) + '</div>';
    else if (t === 'Popup Form') fields = UI.field({ id: 'bl-judul', label: 'Judul formulir', required: true, maxlength: 80, value: b.judul || '' }) + ta('bl-desk', 'Deskripsi (opsional)', { max: 300, rows: 2, value: b.deskripsi || '' }) +
      UI.field({ id: 'bl-label', label: 'Label tombol', required: true, maxlength: 30, value: b.label || 'Kirim' }) +
      '<div><div class="label">Kolom isian (minimal satu)</div><div class="divide-y divider">' + UI.switchRow({ id: 'bl-nama', label: 'Nama', checked: b.ask_nama !== undefined ? b.ask_nama : true }) + UI.switchRow({ id: 'bl-wa', label: 'Nomor WhatsApp', checked: !!b.ask_wa }) +
      UI.switchRow({ id: 'bl-email', label: 'Email', checked: !!b.ask_email }) + UI.switchRow({ id: 'bl-pesan', label: 'Pesan / pertanyaan', checked: !!b.ask_pesan }) + '</div><div data-err-for="bl-nama"></div></div>' +
      UI.field({ id: 'bl-lpesan', label: 'Label kolom pesan', maxlength: 60, value: b.label_pesan || 'Pesan' }) + UI.field({ id: 'bl-sukses', label: 'Pesan setelah terkirim', maxlength: 200, value: b.sukses || 'Terima kasih, data Anda sudah kami terima.' });
    else if (t === 'Promo Banner') fields = UI.field({ id: 'bl-judul', label: 'Judul', required: true, maxlength: 80, value: b.judul || '' }) + ta('bl-teks', 'Teks (opsional)', { max: 200, rows: 2, value: b.teks || '' }) +
      '<div class="grid sm:grid-cols-2 gap-3">' + UI.field({ id: 'bl-label', label: 'Label tombol (opsional)', maxlength: 30, value: b.label || '' }) + UI.field({ id: 'bl-url', label: 'Tautan tombol', maxlength: 300, value: b.tautan || '', placeholder: 'https://… atau #/shop' }) + '</div>' +
      '<div class="flex items-center gap-3"><div class="rounded-lg overflow-hidden bg-tint grid place-items-center text-primary/40 w-28 aspect-[16/9] shrink-0" data-prev>' + (b._img ? '<img src="' + b._img + '" alt="" class="w-full h-full object-cover">' : (b.gambar && !b._rm ? '<img src="' + esc(b.gambar) + '" alt="" class="content-img w-full h-full object-cover" referrerpolicy="no-referrer">' : UI.icon('image', 24))) + '</div>' +
      '<div class="grid gap-1.5"><label class="btn btn-outline btn-sm cursor-pointer w-fit">' + UI.icon('upload', 16) + '<span>Unggah gambar (opsional)</span><input type="file" class="sr-only" id="bl-file" accept="image/png,image/jpeg,image/webp"></label><button type="button" class="btn btn-ghost btn-sm w-fit" data-rmimg ' + (b._img || (b.gambar && !b._rm) ? '' : 'hidden') + '>Hapus gambar</button></div></div><div data-err-for="bl-file"></div>';
    else fields = ta('bl-teks', 'Kutipan', { required: true, max: 300, rows: 3, value: b.teks || '' }) + UI.field({ id: 'bl-sumber', label: 'Sumber (opsional)', maxlength: 60, value: b.sumber || '' });
    var meta = BTYPES.filter(function (x) { return x[0] === t; })[0];
    var m = UI.modal({ title: (isNew ? 'Tambah blok: ' : 'Ubah blok: ') + meta[1], wide: true, body: '<form data-bform novalidate class="grid gap-3">' + fields +
      '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">' + (isNew ? 'Tambahkan' : 'Simpan blok') + '</button></div></form>' });
    var f = $('[data-bform]', m.el);
    f.addEventListener('change', async function (e) {
      if (e.target.id !== 'bl-file') return;
      var file = e.target.files && e.target.files[0]; if (!file) return;
      UI.fieldError(f, 'bl-file', '');
      try { img.data = await App.compressImage(file, 1200, 0.82); img.rm = false; $('[data-prev]', f).innerHTML = '<img src="' + img.data + '" alt="" class="w-full h-full object-cover">'; $('[data-rmimg]', f).hidden = false; }
      catch (err) { UI.fieldError(f, 'bl-file', err.message); }
    });
    f.addEventListener('click', function (e) {
      var r = e.target.closest('[data-rmimg]'); if (!r) return;
      img.data = ''; img.rm = true; $('[data-prev]', f).innerHTML = UI.icon('image', 24); r.hidden = true;
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault(); UI.clearErrors(f);
      var v = function (id) { var x = $('#' + id, f); return x ? x.value.trim() : ''; }, on = function (id) { return $('#' + id, f).checked; }, bad = false;
      function err(id, msg) { UI.fieldError(f, id, msg); if (!bad && $('#' + id, f)) $('#' + id, f).focus(); bad = true; }
      var o = { id: b.id, tipe: t };
      if (t === 'CTA') {
        if (!v('bl-judul')) err('bl-judul', 'Isi judul.'); if (!v('bl-label')) err('bl-label', 'Isi label tombol.');
        if (!LINK_RE.test(v('bl-url'))) err('bl-url', 'Isi tautan https:// atau #/…');
        o.judul = v('bl-judul'); o.teks = v('bl-teks'); o.label = v('bl-label'); o.tautan = v('bl-url');
      } else if (t === 'Popup Form') {
        if (!v('bl-judul')) err('bl-judul', 'Isi judul formulir.'); if (!v('bl-label')) err('bl-label', 'Isi label tombol.');
        if (!(on('bl-nama') || on('bl-wa') || on('bl-email') || on('bl-pesan'))) err('bl-nama', 'Pilih minimal satu kolom isian.');
        o.judul = v('bl-judul'); o.deskripsi = v('bl-desk'); o.label = v('bl-label'); o.ask_nama = on('bl-nama'); o.ask_wa = on('bl-wa'); o.ask_email = on('bl-email'); o.ask_pesan = on('bl-pesan'); o.label_pesan = v('bl-lpesan') || 'Pesan'; o.sukses = v('bl-sukses') || 'Terima kasih, data Anda sudah kami terima.';
      } else if (t === 'Promo Banner') {
        if (!v('bl-judul')) err('bl-judul', 'Isi judul.');
        if (v('bl-url') && !LINK_RE.test(v('bl-url'))) err('bl-url', 'Harus diawali https:// atau #/'); if (v('bl-url') && !v('bl-label')) err('bl-label', 'Isi label tombol.'); if (v('bl-label') && !v('bl-url')) err('bl-url', 'Isi tautan tombol.');
        o.judul = v('bl-judul'); o.teks = v('bl-teks'); o.label = v('bl-label'); o.tautan = v('bl-url');
        o.gambar = img.data ? img.data : (img.rm ? '' : b.gambar || ''); o._img = img.data; o._rm = img.rm && !img.data;
      } else {
        if (!v('bl-teks')) err('bl-teks', 'Isi kutipan.');
        o.teks = v('bl-teks'); o.sumber = v('bl-sumber');
      }
      if (bad) return;
      var i = E.blocks.indexOf(b);
      if (i > -1) E.blocks[i] = o; else E.blocks.push(o);
      E.dirty = true; m.close(true); paintBlocks(el);
    });
  }

  function currentFields(el) {
    var v = function (id) { return $('#' + id, el).value; };
    E.judul = v('ar-judul').trim(); E.ringkasan = v('ar-ring').trim(); E.kategori = v('ar-kat').trim(); E.access = v('ar-akses'); E.status = v('ar-status'); E.isi = v('ar-isi');
  }
  function previewBlocks() {
    return E.blocks.map(function (b) { var o = Object.assign({}, b); if (b.tipe === 'Promo Banner') o.gambar = b._img || (b._rm ? '' : b.gambar || ''); return o; });
  }
  function preview(el) {
    currentFields(el);
    var art = { judul: E.judul || '(tanpa judul)', ringkasan: E.ringkasan, kategori: E.kategori, access: E.access, penulis: S.user && S.user.nama, published_at: new Date().toISOString(), tags: E.tags.filter(function (t) { return E.tag_ids.indexOf(t.tag_id) > -1; }), isi: E.isi, blocks: previewBlocks() };
    var cover = E.cover || E.coverUrl;
    UI.modal({
      title: 'Pratinjau artikel', wide: true,
      body: '<article class="grid gap-4"><div class="img-slot bg-tint aspect-[16/9] rounded-lg overflow-hidden grid place-items-center text-primary/30">' + (cover ? '<img src="' + esc(cover) + '" alt="" class="content-img w-full h-full object-cover" referrerpolicy="no-referrer">' : UI.icon('image', 32)) + '</div>' +
        '<header class="grid gap-2"><div class="flex flex-wrap gap-1.5">' + (art.kategori ? UI.chip(art.kategori, 'blush') : '') + UI.chip(accLabel(art.access), art.access === 'Public' ? 'ok' : art.access === 'Member' ? 'info' : 'butter') + '</div>' +
        '<h1 class="font-heading text-2xl font-semibold leading-tight">' + esc(art.judul) + '</h1>' + (art.ringkasan ? '<p class="text-ink-2">' + esc(art.ringkasan) + '</p>' : '') +
        (art.tags.length ? '<div class="flex flex-wrap gap-1.5">' + art.tags.map(function (t) { return UI.chip('#' + t.nama, 'neutral'); }).join('') + '</div>' : '') + '</header>' + App.articleBodyHtml(art) + '</article>'
    });
  }

  async function save(el) {
    if (!E || E.busy) return;
    var form = $('[data-ed-form]', el); UI.clearErrors(form); currentFields(el);
    var bad = false;
    function err(id, msg) { UI.fieldError(form, id, msg); if (!bad) { var x = $('#' + id, form); if (x) x.focus(); } bad = true; }
    if (E.judul.length < 3) err('ar-judul', 'Isi judul (minimal 3 huruf).');
    if (E.kategori.length < 2) err('ar-kat', 'Isi kategori.');
    if (!E.cover && !E.coverUrl) err('ar-cover', 'Cover wajib diunggah.');
    if (E.status === 'Published' && !E.isi.trim() && !E.blocks.length) err('ar-isi', 'Isi artikel atau tambahkan blok sebelum menerbitkan.');
    if (E.blocks.length > 20) err('ar-isi', 'Maksimal 20 blok.');
    if (bad) return;
    var blocks = E.blocks.map(function (b) {
      var o = Object.assign({}, b); delete o.gambar; delete o._img; delete o._rm;
      if (b.tipe === 'Promo Banner') { if (b._img) o.gambar = b._img; else if (b._rm) o.hapus_gambar = true; }
      return o;
    });
    var body = { article_id: E.id, judul: E.judul, ringkasan: E.ringkasan, kategori: E.kategori, access_level: E.access, status: E.status, isi: E.isi, tag_ids: E.tag_ids, blocks: blocks };
    if (E.cover) body.cover = E.cover;
    var btn = $('[type=submit]', form); E.busy = true; UI.busyBtn(btn, true, 'Menyimpan…');
    var r = await App.api('articleSave', body);
    E.busy = false; UI.busyBtn(btn, false);
    if (!r.success) return UI.formError(form, r.message);
    E.dirty = false; invalidateReader(); App.invalidate('content:articles'); App.invalidate('article:' + r.data.slug);
    UI.toast(r.message, 'ok'); Router.go('admin/content');
  }
})();
