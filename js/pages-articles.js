/**
 * pages-articles.js — Konten untuk pengunjung & Member: daftar artikel, pembaca artikel (blok CTA / Popup Form / Promo Banner / Quote),
 * halaman kutipan dari QR, dan popup Pengumuman.
 *
 * Hak baca dicek server (articleRead). Layar ini hanya menampilkan hasilnya (terkunci → ajakan masuk / daftar Community).
 * Teks artikel ditulis dalam Markdown ringkas; semuanya di-escape lebih dulu, lalu hanya pola aman yang diubah menjadi HTML.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state, Store = App.Store;
  var $ = UI.$, $$ = UI.$$;

  var ACC = { Public: ['Terbuka', 'ok', 'eye'], Member: ['Member', 'info', 'user'], Community: ['Community', 'butter', 'star'] };
  function accName(a) { return a === 'Member' ? App.label('customer', 'Member') : a === 'Community' ? App.label('customer', 'Community') : 'Terbuka'; }
  function accChip(a) { var x = ACC[a] || ACC.Public; return UI.chip(accName(a), x[1], x[2]); }
  function errBox(r) { return UI.empty({ icon: 'alert', title: 'Gagal memuat', text: r.message, html: '<button type="button" class="btn btn-primary" data-reload>Coba lagi</button>' }); }

  // ------------------------------------------------------------
  // Tautan aman & Markdown ringkas
  // ------------------------------------------------------------
  function safeHref(u) { return /^(https:\/\/[^\s<>"']+|#\/[A-Za-z0-9_\-\/?=&%.]*)$/.test(String(u || '')) ? String(u) : ''; }
  function linkAttrs(u) { return /^https:/.test(u) ? ' target="_blank" rel="noopener noreferrer"' : ''; }

  function inline(t) {
    var s = esc(t);
    s = s.replace(/\[([^\]]{1,120})\]\((https:\/\/[^\s<>"')]+|#\/[A-Za-z0-9_\-\/?=&%.]*)\)/g, function (m, a, u) { return '<a href="' + u + '"' + linkAttrs(u) + '>' + a + '</a>'; });
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,!?:;])/g, '$1<em>$2</em>');
    return s;
  }
  /** Teks → HTML aman: ## / ### judul, - daftar, 1. daftar berurut, > kutipan, **tebal**, *miring*, [teks](https://…), paragraf. */
  function markdown(src) {
    var lines = String(src || '').replace(/\r/g, '').split('\n'), out = [], i = 0;
    function flushPara(buf) { if (buf.length) out.push('<p>' + buf.map(inline).join('<br>') + '</p>'); }
    var para = [];
    while (i < lines.length) {
      var l = lines[i], m;
      if (!l.trim()) { flushPara(para); para = []; i++; continue; }
      if ((m = l.match(/^(#{2,3})\s+(.+)$/))) { flushPara(para); para = []; out.push('<h' + m[1].length + '>' + inline(m[2]) + '</h' + m[1].length + '>'); i++; continue; }
      if (/^[-*]\s+/.test(l)) { flushPara(para); para = []; var ul = []; while (i < lines.length && /^[-*]\s+/.test(lines[i])) { ul.push('<li>' + inline(lines[i].replace(/^[-*]\s+/, '')) + '</li>'); i++; } out.push('<ul>' + ul.join('') + '</ul>'); continue; }
      if (/^\d+[.)]\s+/.test(l)) { flushPara(para); para = []; var ol = []; while (i < lines.length && /^\d+[.)]\s+/.test(lines[i])) { ol.push('<li>' + inline(lines[i].replace(/^\d+[.)]\s+/, '')) + '</li>'); i++; } out.push('<ol>' + ol.join('') + '</ol>'); continue; }
      if (/^>\s?/.test(l)) { flushPara(para); para = []; var q = []; while (i < lines.length && /^>\s?/.test(lines[i])) { q.push(lines[i].replace(/^>\s?/, '')); i++; } out.push('<blockquote>' + q.map(inline).join('<br>') + '</blockquote>'); continue; }
      para.push(l); i++;
    }
    flushPara(para);
    return out.join('');
  }
  App.markdown = markdown;

  // ------------------------------------------------------------
  // Blok artikel (dipakai pembaca & pratinjau admin)
  // ------------------------------------------------------------
  function ctaBtn(label, href, cls) {
    var h = safeHref(href); if (!h || !label) return '';
    return '<a class="btn ' + (cls || 'btn-primary') + '" href="' + esc(h) + '"' + linkAttrs(h) + '>' + esc(label) + '</a>';
  }
  function blockHtml(b) {
    if (b.tipe === 'CTA') return '<aside class="card p-4 sm:p-5 grid gap-2 art-block" data-block="' + esc(b.id) + '"><h3 class="font-heading text-lg font-semibold">' + esc(b.judul) + '</h3>' +
      (b.teks ? '<p class="text-sm text-ink-2">' + esc(b.teks) + '</p>' : '') + '<div>' + ctaBtn(b.label, b.tautan) + '</div></aside>';
    if (b.tipe === 'Popup Form') return '<aside class="card p-4 sm:p-5 grid gap-2 art-block" data-block="' + esc(b.id) + '"><h3 class="font-heading text-lg font-semibold">' + esc(b.judul) + '</h3>' +
      (b.deskripsi ? '<p class="text-sm text-ink-2">' + esc(b.deskripsi) + '</p>' : '') + '<div><button type="button" class="btn btn-primary" data-popform="' + esc(b.id) + '">' + esc(b.label) + '</button></div></aside>';
    if (b.tipe === 'Promo Banner') return '<aside class="card overflow-hidden art-block" data-block="' + esc(b.id) + '">' +
      (b.gambar ? '<div class="img-slot bg-tint"><img src="' + esc(b.gambar) + '" alt="" loading="lazy" decoding="async" class="content-img w-full max-h-64 object-cover" referrerpolicy="no-referrer"></div>' : '') +
      '<div class="p-4 sm:p-5 grid gap-2"><h3 class="font-heading text-lg font-semibold">' + esc(b.judul) + '</h3>' + (b.teks ? '<p class="text-sm text-ink-2">' + esc(b.teks) + '</p>' : '') +
      (b.label && b.tautan ? '<div>' + ctaBtn(b.label, b.tautan, 'btn-accent') + '</div>' : '') + '</div></aside>';
    if (b.tipe === 'Quote') return '<figure class="art-quote art-block" data-block="' + esc(b.id) + '"><blockquote>' + esc(b.teks) + '</blockquote>' + (b.sumber ? '<figcaption>— ' + esc(b.sumber) + '</figcaption>' : '') + '</figure>';
    return '';
  }
  App.articleBlocksHtml = function (blocks) { return (blocks || []).map(blockHtml).join(''); };
  App.articleBodyHtml = function (a) {
    return '<div class="prose-either">' + markdown(a.isi) + '</div>' + (a.blocks && a.blocks.length ? '<div class="grid gap-4 mt-6">' + App.articleBlocksHtml(a.blocks) + '</div>' : '');
  };

  function coverHtml(url, cls) {
    return '<div class="img-slot bg-tint grid place-items-center text-primary/30 ' + (cls || '') + '">' +
      (url ? '<img src="' + esc(url) + '" alt="" loading="lazy" decoding="async" class="content-img w-full h-full object-cover" referrerpolicy="no-referrer">' : UI.icon('image', 32)) + '</div>';
  }

  // ============================================================
  // DAFTAR ARTIKEL
  // ============================================================
  var L = { d: null, q: '', cat: '', tag: '' };

  Router.register('articles', {
    access: 'public', layout: 'customer', title: 'Artikel',
    template: function () {
      return '<div class="grid grid-cols-1 gap-4"><div class="flex flex-wrap items-end justify-between gap-3"><div><h1 class="font-heading text-2xl font-semibold">Artikel</h1>' +
        '<p class="text-sm text-ink-2" data-count aria-live="polite">&nbsp;</p></div>' +
        '<div class="relative w-full sm:w-72"><span class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-2 pointer-events-none">' + UI.icon('search', 18) + '</span>' +
        '<input type="search" class="input pl-10" placeholder="Cari artikel…" aria-label="Cari artikel" data-q maxlength="60" autocomplete="off"></div></div>' +
        '<div class="tabs" role="tablist" aria-label="Kategori" data-cats></div><div class="flex flex-wrap gap-1.5" data-tags aria-label="Tag"></div>' +
        '<div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4" data-grid>' + new Array(7).join('<div class="card overflow-hidden"><div class="skel aspect-[4/3]"></div><div class="p-3.5"><div class="skel h-4 mb-2"></div><div class="skel h-4 w-1/2"></div></div></div>') + '</div></div>';
    },
    init: function (el) {
      el.addEventListener('click', function (e) {
        var c = e.target.closest('[data-cat]'); if (c) { L.cat = c.getAttribute('data-cat'); return paintList(el); }
        var t = e.target.closest('[data-tag]'); if (t) { var id = t.getAttribute('data-tag'); L.tag = L.tag === id ? '' : id; return paintList(el); }
        if (e.target.closest('[data-reload]')) load(el, true);
      });
      $('[data-q]', el).addEventListener('input', App.debounce(function (e) { L.q = e.target.value.trim().toLowerCase(); paintList(el); }, 200));
    },
    show: function (el) { $('[data-q]', el).value = L.q; load(el, false); }
  });

  function load(el, force) {
    return App.swr('articles', 'articleList', {}, function (d) { L.d = d; paintList(el); }, {
      fresh: force ? 0 : 60000, force: !!force,
      onError: function (r) { $('[data-grid]', el).innerHTML = '<div class="col-span-full">' + errBox(r) + '</div>'; }
    });
  }

  function paintList(el) {
    var d = L.d; if (!d) return;
    var cats = [''].concat(d.categories);
    $('[data-cats]', el).innerHTML = d.categories.length ? cats.map(function (c) {
      return '<button type="button" role="tab" class="tab" data-cat="' + esc(c) + '" aria-selected="' + (L.cat === c) + '">' + (c ? esc(c) : 'Semua') + '</button>';
    }).join('') : '';
    $('[data-tags]', el).innerHTML = d.tags.map(function (t) {
      var on = L.tag === t.tag_id;
      return '<button type="button" class="chip ' + (on ? 'chip-info' : 'chip-neutral') + ' cursor-pointer" data-tag="' + esc(t.tag_id) + '" aria-pressed="' + on + '">#' + esc(t.nama) + '</button>';
    }).join('');
    var rows = d.list.filter(function (a) {
      if (L.cat && a.kategori !== L.cat) return false;
      if (L.tag && !a.tags.some(function (t) { return t.tag_id === L.tag; })) return false;
      if (L.q && (a.judul + ' ' + a.ringkasan + ' ' + a.kategori).toLowerCase().indexOf(L.q) < 0) return false;
      return true;
    });
    $('[data-count]', el).textContent = rows.length + ' artikel';
    $('[data-grid]', el).innerHTML = rows.length ? rows.map(card).join('') :
      '<div class="col-span-full">' + UI.empty({ icon: 'search', title: d.list.length ? 'Tidak ada yang cocok' : 'Belum ada artikel', text: d.list.length ? 'Ubah kata kunci atau kategori.' : 'Artikel akan muncul di sini setelah diterbitkan.' }) + '</div>';
  }

  function card(a) {
    return '<a class="card overflow-hidden grid content-start hover:shadow-md transition-shadow" href="#/article?slug=' + encodeURIComponent(a.slug) + '">' +
      '<div class="relative">' + coverHtml(a.cover, 'aspect-[4/3]') + (a.locked ? '<span class="absolute top-2 right-2">' + UI.chip(accName(a.access), 'neutral', 'lock') + '</span>' : '') + '</div>' +
      '<div class="p-3.5 grid gap-1.5"><div class="flex flex-wrap items-center gap-1.5">' + (a.kategori ? UI.chip(a.kategori, 'blush') : '') + (a.access !== 'Public' && !a.locked ? accChip(a.access) : '') + '</div>' +
      '<h2 class="font-heading text-lg font-semibold leading-snug line-clamp-2">' + esc(a.judul) + '</h2>' +
      (a.ringkasan ? '<p class="text-sm text-ink-2 line-clamp-2">' + esc(a.ringkasan) + '</p>' : '') +
      '<div class="text-xs text-ink-2">' + esc(a.penulis || '') + (a.published_at ? ' · ' + UI.fmtDate(a.published_at) : '') + '</div></div></a>';
  }

  // ============================================================
  // PEMBACA ARTIKEL
  // ============================================================
  var R = { d: null, slug: '' };

  Router.register('article', {
    access: 'public', layout: 'customer', title: 'Artikel',
    template: function () {
      return '<div class="max-w-3xl mx-auto grid grid-cols-1 gap-4"><div><a class="btn btn-ghost btn-sm -ml-2" href="#/articles">' + UI.icon('chevronLeft', 16) + 'Semua artikel</a></div><div data-art>' + UI.loading('Memuat artikel…') + '</div></div>';
    },
    init: function (el) {
      el.addEventListener('click', function (e) {
        if (e.target.closest('[data-reload]')) return open(el, R.slug, true);
        var b = e.target.closest('[data-popform]');
        if (b && R.d && R.d.article) popForm(R.d.article, b.getAttribute('data-popform'));
      });
    },
    show: function (el, params) {
      var slug = String((params && params.slug) || '');
      if (slug !== R.slug) { R.d = null; $('[data-art]', el).innerHTML = UI.loading('Memuat artikel…'); }
      R.slug = slug;
      if (!slug) { $('[data-art]', el).innerHTML = UI.empty({ icon: 'search', title: 'Artikel tidak ditemukan', text: 'Tautan tidak lengkap.' }); return; }
      open(el, slug, false);
    }
  });

  function open(el, slug, force) {
    var box = $('[data-art]', el);
    return App.swr('article:' + slug, 'articleRead', { slug: slug }, function (d) {
      if (slug !== R.slug) return;
      R.d = d; paintArticle(el, d); document.title = d.article.judul + ' · ' + ((S.settings && S.settings.app_name) || 'Either Superapp');
    }, {
      fresh: force ? 0 : 60000, force: !!force,
      onError: function (r) { if (slug === R.slug) box.innerHTML = r.code === 'NOT_FOUND' ? UI.empty({ icon: 'search', title: 'Artikel tidak ditemukan', text: 'Artikel ini tidak ada atau belum diterbitkan.', html: '<a class="btn btn-primary" href="#/articles">Lihat semua artikel</a>' }) : errBox(r); }
    });
  }

  function header(a) {
    return '<header class="grid gap-2"><div class="flex flex-wrap items-center gap-1.5">' + (a.kategori ? UI.chip(a.kategori, 'blush') : '') + accChip(a.access) + '</div>' +
      '<h1 class="font-heading text-2xl sm:text-3xl font-semibold leading-tight">' + esc(a.judul) + '</h1>' +
      (a.ringkasan ? '<p class="text-ink-2">' + esc(a.ringkasan) + '</p>' : '') +
      '<div class="text-xs text-ink-2">' + esc(a.penulis || '') + (a.published_at ? ' · ' + UI.fmtDate(a.published_at) : '') + '</div>' +
      (a.tags.length ? '<div class="flex flex-wrap gap-1.5">' + a.tags.map(function (t) { return UI.chip('#' + t.nama, 'neutral'); }).join('') + '</div>' : '') + '</header>';
  }

  function paintArticle(el, d) {
    var a = d.article, box = $('[data-art]', el);
    if (d.locked) {
      var who = S.user && S.user.role === 'customer', comm = d.need === 'Community';
      box.innerHTML = '<article class="grid gap-4">' + coverHtml(a.cover, 'aspect-[16/9] rounded-lg overflow-hidden') + header(a) +
        '<div class="card p-5 grid gap-3 justify-items-start"><div class="flex items-center gap-2 font-heading text-lg font-semibold">' + UI.icon('lock', 20, 'text-primary') + 'Artikel khusus ' + esc(accName(d.need)) + '</div>' +
        '<p class="text-sm text-ink-2">' + (comm ? (who ? 'Gabung ' + esc(accName('Community')) + ' untuk membaca artikel ini.' : 'Masuk dengan akun ' + esc(accName('Community')) + ' untuk membaca artikel ini.') : 'Masuk atau daftar gratis sebagai ' + esc(accName('Member')) + ' untuk membaca artikel ini.') + '</p>' +
        '<div class="flex flex-wrap gap-2">' + (comm && who ? '<a class="btn btn-primary" href="#/community">' + UI.icon('star', 16) + 'Lihat ' + esc(accName('Community')) + '</a>' :
          '<a class="btn btn-primary" href="#/login">Masuk</a><a class="btn btn-outline" href="#/register">Daftar</a>') + '</div></div></article>';
      return;
    }
    box.innerHTML = '<article class="grid gap-4">' + coverHtml(a.cover, 'aspect-[16/9] rounded-lg overflow-hidden') + header(a) + App.articleBodyHtml(a) + '</article>';
  }

  // ------------------------------------------------------------
  // Popup Form (blok)
  // ------------------------------------------------------------
  function visitorId() {
    var v = Store.get('visitor', '');
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(v)) { v = 'v' + App.uid().replace(/[^A-Za-z0-9]/g, '').slice(0, 20); Store.set('visitor', v); }
    return v;
  }
  App.visitorId = visitorId;

  function popForm(article, bid) {
    var b = (article.blocks || []).filter(function (x) { return x.id === bid; })[0]; if (!b) return;
    var u = S.user && S.user.role === 'customer' ? S.user : null;
    var m = UI.modal({
      title: b.judul,
      body: '<form data-pform novalidate class="grid gap-3">' + (b.deskripsi ? '<p class="text-sm text-ink-2">' + esc(b.deskripsi) + '</p>' : '') +
        (b.ask_nama ? UI.field({ id: 'pf-nama', label: 'Nama', required: true, maxlength: 60, autocomplete: 'name', value: u ? u.nama : '' }) : '') +
        (b.ask_wa ? UI.field({ id: 'pf-wa', label: 'Nomor WhatsApp', type: 'tel', required: true, inputmode: 'tel', autocomplete: 'tel', placeholder: '0812xxxxxxxx', value: u ? (u.wa || '') : '' }) : '') +
        (b.ask_email ? UI.field({ id: 'pf-email', label: 'Email', type: 'email', required: true, maxlength: 120, autocomplete: 'email', value: u ? (u.email || '') : '' }) : '') +
        (b.ask_pesan ? '<div><label class="label" for="pf-pesan">' + esc(b.label_pesan || 'Pesan') + '<span class="req" aria-hidden="true">*</span></label><textarea class="input" id="pf-pesan" rows="3" maxlength="500" required></textarea><div data-err-for="pf-pesan"></div></div>' : '') +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">' + esc(b.label) + '</button></div></form>'
    });
    var f = $('[data-pform]', m.el);
    f.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(f);
      var body = { article_id: article.article_id || R.d.article.article_id, block_id: b.id, visitor_id: visitorId() }, bad = false;
      function need(id, key, msg) { var i = $('#' + id, f); if (!i) return; body[key] = i.value.trim(); if (!body[key]) { UI.fieldError(f, id, msg); if (!bad) i.focus(); bad = true; } }
      need('pf-nama', 'nama', 'Isi nama.'); need('pf-wa', 'wa', 'Isi nomor WhatsApp.'); need('pf-email', 'email', 'Isi email.'); need('pf-pesan', 'pesan', 'Isi ' + String(b.label_pesan || 'pesan').toLowerCase() + '.');
      if (bad) return;
      var btn = $('[type=submit]', f); UI.busyBtn(btn, true, 'Mengirim…');
      var r = await App.api('popupFormSubmit', body);
      UI.busyBtn(btn, false);
      if (!r.success) return UI.formError(f, r.message);
      m.close(true); UI.toast(r.message, 'ok');
    });
  }

  // ============================================================
  // KUTIPAN (dari QR / kode QTE-)
  // ============================================================
  Router.register('quote', {
    access: 'public', layout: 'customer', title: 'Kutipan',
    template: function () { return '<div class="max-w-xl mx-auto grid grid-cols-1 gap-4" data-quote>' + UI.loading('Memuat kutipan…') + '</div>'; },
    init: function (el) { el.addEventListener('click', function (e) { if (e.target.closest('[data-reload]')) Router.resolve(); }); },
    show: async function (el, params) {
      var box = $('[data-quote]', el), kode = String((params && params.kode) || '').trim();
      if (!kode) { box.innerHTML = UI.empty({ icon: 'search', title: 'Kode kutipan belum diisi', text: 'Pindai ulang QR kutipan atau buka tautan lengkapnya.' }); return; }
      box.innerHTML = UI.loading('Memuat kutipan…');
      var r = await App.api('quoteView', { kode: kode }, { silent: true });
      if (!r.success) { box.innerHTML = UI.empty({ icon: 'alert', title: 'Kutipan tidak dapat ditampilkan', text: r.message, html: '<a class="btn btn-primary" href="#/shop">Ke toko</a>' }); return; }
      box.innerHTML = '<figure class="art-quote art-quote-lg"><blockquote>' + esc(r.data.teks) + '</blockquote>' + (r.data.sumber ? '<figcaption>— ' + esc(r.data.sumber) + '</figcaption>' : '') + '</figure>' +
        '<div class="text-center"><a class="btn btn-outline" href="#/articles">' + UI.icon('list', 16) + 'Baca artikel</a></div>';
    }
  });

  // ============================================================
  // POPUP PENGUMUMAN
  // ============================================================
  var P = { ran: false, who: null, busy: false };

  function annModal(a, onClose) {
    var link = safeHref(a.cta_url);
    var m = UI.modal({
      title: a.judul,
      body: '<div class="grid gap-3">' + (a.gambar ? '<div class="img-slot bg-tint rounded-lg overflow-hidden"><img src="' + esc(a.gambar) + '" alt="" class="content-img w-full max-h-64 object-cover" referrerpolicy="no-referrer"></div>' : '') +
        (a.teks ? '<p class="text-sm whitespace-pre-line">' + esc(a.teks) + '</p>' : '') +
        '<div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Tutup</button>' +
        (link && a.cta_label ? '<a class="btn btn-primary" href="' + esc(link) + '"' + linkAttrs(link) + ' data-ann-cta>' + esc(a.cta_label) + '</a>' : '') + '</div></div>'
    });
    m.el.addEventListener('click', function (e) { if (e.target.closest('[data-ann-cta]')) m.close(true); });
    m.closed.then(onClose);
    return m;
  }
  App.annModal = annModal;

  function whoKey() { return S.user ? S.user.user_id : 'g'; }
  function onCustomerPage() {
    var c = Router.current; if (!c) return false;
    var lay = typeof c.def.layout === 'function' ? c.def.layout(S.user) : c.def.layout;
    return lay === 'customer' && !(S.user && S.user.must_change_password);
  }
  async function checkAnnouncements() {
    if (P.busy || !onCustomerPage()) return;
    if (P.ran && P.who === whoKey()) return;
    P.busy = true; P.ran = true; P.who = whoKey();
    var r = await App.api('announcementsActive', { visitor_id: visitorId() }, { silent: true });
    P.busy = false;
    if (!r.success || !r.data.list.length) return;
    var q = r.data.list.slice();
    (function next() {
      var a = q.shift(); if (!a) return;
      if (!onCustomerPage()) return;                                    // pengguna sudah pindah ke panel/halaman masuk
      App.api('announcementSeen', { announcement_id: a.announcement_id, visitor_id: visitorId() }, { silent: true });
      annModal(a, function () { setTimeout(next, 250); });
    })();
  }
  window.addEventListener('hashchange', function () { setTimeout(checkAnnouncements, 900); });
  setTimeout(checkAnnouncements, 1800);
  document.addEventListener('DOMContentLoaded', function () { setTimeout(checkAnnouncements, 1800); });
})();
