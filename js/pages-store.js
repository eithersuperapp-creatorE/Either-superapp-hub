/**
 * pages-store.js — Toko (Ready Stock + Pre-Order): katalog, detail, keranjang, checkout,
 * lacak pesanan, daftar & detail pesanan pelanggan. Dipakai Guest, Community, dan Member.
 *
 * Aturan: harga/stok/total HANYA dari server. Keranjang menyimpan sku + jumlah saja;
 * tampilan harga diambil dari katalog terbaru, dan server menghitung ulang saat checkout.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state, Store = App.Store;
  var $ = UI.$, $$ = UI.$$;

  // ============================================================
  // Gambar: kompres di perangkat sebelum diunggah (hemat kuota & waktu)
  // ============================================================
  App.compressImage = function (file, maxDim, quality) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\/(png|jpe?g|webp)$/i.test(file.type)) return reject(new Error('Gunakan gambar PNG, JPG, atau WEBP.'));
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, maxDim / Math.max(w, h));
          var cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
          var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
          URL.revokeObjectURL(url); resolve(cv.toDataURL('image/jpeg', quality || 0.82));
        } catch (e) { URL.revokeObjectURL(url); reject(new Error('Gambar tidak dapat diproses.')); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Berkas bukan gambar yang valid.')); };
      img.src = url;
    });
  };

  // ============================================================
  // Keranjang (disimpan di perangkat)
  // ============================================================
  var Cart = App.Cart = {
    items: Store.get('cart', []).filter(function (x) { return x && x.sku && x.qty > 0; }),
    save: function () { Store.set('cart', Cart.items); document.dispatchEvent(new CustomEvent('cart-change')); },
    qty: function (sku) { var it = Cart.items.find(function (x) { return x.sku === sku; }); return it ? it.qty : 0; },
    count: function () { return Cart.items.reduce(function (n, x) { return n + x.qty; }, 0); },
    set: function (sku, q) {
      q = Math.max(0, Math.min(999, Math.floor(q) || 0));
      var i = Cart.items.findIndex(function (x) { return x.sku === sku; });
      if (!q) { if (i > -1) Cart.items.splice(i, 1); }
      else if (i > -1) Cart.items[i].qty = q; else Cart.items.push({ sku: sku, qty: q });
      Cart.save();
    },
    clear: function () { Cart.items = []; Cart.save(); }
  };

  // ============================================================
  // Katalog (cache + penyegaran diam-diam)
  // ============================================================
  var CAT = { products: [], categories: [], policy: {}, full_dates: [], today: '' };
  var catLoaded = false;
  function setCat(d) { CAT = d; catLoaded = true; }
  function prod(sku) { return CAT.products.find(function (p) { return p.sku === sku; }); }
  function loadCatalog(render, opt) {
    return App.swr('store:catalog', 'storeCatalog', {}, function (d) { setCat(d); nmLoadMember(); render(d); }, Object.assign({ fresh: 30000 }, opt || {}));
  }
  /** Stok yang boleh dibeli: Ready Stock dibatasi stok; Pre-Order tidak. */
  function maxQty(p) { return p.tipe_penjualan === 'Pre-Order' ? 99 : Math.max(0, p.stok); }
  function isPO(p) { return p.tipe_penjualan === 'Pre-Order'; }
  function soldOut(p) { return !isPO(p) && p.stok <= 0; }

  function addDays(ymd, n) {
    var p = ymd.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n));
    return d.toISOString().slice(0, 10);
  }
  function fmtYmd(ymd) {
    if (!ymd) return '—';
    var p = ymd.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).toLocaleDateString('id-ID', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  // ---- Pesanan terakhir di perangkat ini (untuk Guest agar tak perlu mengetik ulang nomor & WA)
  var Recent = {
    list: function () { return Store.get('recent_orders', []); },
    add: function (no, wa) {
      var l = Recent.list().filter(function (x) { return x.no !== no; }); l.unshift({ no: no, wa: wa, t: Date.now() });
      Store.set('recent_orders', l.slice(0, 10));
    },
    wa: function (no) { var x = Recent.list().find(function (y) { return y.no === no; }); return x ? x.wa : ''; }
  };

  var STATUS_KIND = {
    'Menunggu Bayar': 'warn', 'Menunggu Konfirmasi': 'warn', 'Dikonfirmasi': 'info', 'Diverifikasi': 'info', 'Diproses': 'info',
    'Siap Diambil': 'butter', 'Siap Diantar': 'butter', 'Dikirim': 'butter', 'Diterima': 'ok', 'Dibatalkan': 'err', 'Dipindahkan ke POS': 'apricot'
  };
  var PAY_KIND = { 'Belum Bayar': 'neutral', 'Menunggu Verifikasi': 'info', 'DP Dibayar': 'butter', 'Lunas': 'ok', 'Dikembalikan': 'neutral' };
  function statusChip(s) { return UI.chip(s, STATUS_KIND[s] || 'neutral'); }
  function payChip(s) { return UI.chip(s, PAY_KIND[s] || 'neutral', s === 'Lunas' ? 'check' : null); }

  // ============================================================
  // Komponen produk
  // ============================================================
  function imgHtml(p, cls) {
    if (!p.gambar_url) return '<div class="w-full h-full grid place-items-center text-primary/40 ' + (cls || '') + '">' + UI.icon('coffee', 44) + '</div>';
    return '<img src="' + esc(p.gambar_url) + '" alt="' + esc(p.nama) + '" loading="lazy" decoding="async" class="content-img w-full h-full object-cover ' + (cls || '') + '" referrerpolicy="no-referrer" data-pimg>';
  }
  function badges(p) {
    var h = '';
    if (isPO(p)) h += UI.chip('Pre-Order · H-' + p.po_lead_days, 'apricot', 'calendar');
    if (soldOut(p)) h += UI.chip('Habis', 'neutral');
    else if (!isPO(p) && p.stok <= 5) h += UI.chip('Sisa ' + p.stok, 'warn');
    return h;
  }

  // ---- Notify Me: "Kabari saya" saat produk Ready Stock yang habis tersedia lagi
  // Member: daftar dipantau dari server (restockStatus). Guest: diingat di perangkat ini (sku → WA) agar bisa dibatalkan.
  var NM = { skus: {}, loaded: false, busy: {}, who: '' };
  function nmEnabled(p) { return !!(CAT.policy && CAT.policy.notify_me) && soldOut(p); }
  function nmOn(sku) { return !!NM.skus[sku]; }
  function nmMember() { return !!(S.user && S.user.role === 'customer'); }
  function nmGuestLoad() { var g = Store.get('nm_guest', {}); Object.keys(g).forEach(function (k) { NM.skus[k] = g[k] || true; }); }
  function nmLoadMember() {
    var who = nmMember() ? S.user.user_id : 'tamu';
    if (NM.who !== who) { NM.who = who; NM.skus = {}; NM.loaded = false; }      // ganti akun/keluar → mulai dari awal
    if (!nmMember()) { nmGuestLoad(); NM.loaded = true; return; }
    if (NM.loaded) return;
    NM.loaded = true;
    App.api('restockStatus', {}, { silent: true }).then(function (r) {
      if (r.success) { NM.skus = {}; r.data.skus.forEach(function (k) { NM.skus[k] = true; }); refreshActs(); } else NM.loaded = false;
    });
  }
  function nmSave(sku, wa) {
    if (nmMember()) { NM.skus[sku] = true; return; }
    var g = Store.get('nm_guest', {}); g[sku] = wa; Store.set('nm_guest', g); NM.skus[sku] = wa;
  }
  function nmDrop(sku) {
    delete NM.skus[sku];
    if (!nmMember()) { var g = Store.get('nm_guest', {}); delete g[sku]; Store.set('nm_guest', g); }
  }
  async function nmSend(p, data, btn) {
    NM.busy[p.sku] = true; if (btn) UI.busyBtn(btn, true, 'Menyimpan…');
    var r = await App.api('restockSubscribe', Object.assign({ sku: p.sku }, data));
    NM.busy[p.sku] = false; if (btn) UI.busyBtn(btn, false);
    if (!r.success) { UI.toast(r.message, 'err', 5000); return false; }
    nmSave(p.sku, data.wa || ''); if (!nmMember()) Store.set('co_prefill', Object.assign(Store.get('co_prefill', {}), { nama: data.nama || (Store.get('co_prefill', {}).nama || ''), wa: data.wa }));
    UI.toast(r.message, 'ok', 5000); refreshActs(); return true;
  }
  function nmSubscribe(p, btn) {
    var u = S.user, member = nmMember();
    if (member && u.wa) { nmSend(p, {}, btn); return; }
    var pre = Store.get('co_prefill', {});
    var m = UI.modal({
      title: 'Kabari saya',
      body: '<form novalidate data-nmf class="grid gap-4"><p class="text-sm text-ink-2"><b>' + esc(p.nama) + '</b> sedang habis. Kami kirim satu pesan WhatsApp begitu stoknya tersedia lagi.</p>' +
        (member ? '' : UI.field({ id: 'nm-nama', label: 'Nama', value: pre.nama || (u ? u.nama : ''), required: true, maxlength: 60, autocomplete: 'name' })) +
        UI.field({ id: 'nm-wa', label: 'Nomor WhatsApp', type: 'tel', value: pre.wa || '', required: true, inputmode: 'tel', maxlength: 20, autocomplete: 'tel', placeholder: '0812xxxxxxxx' }) +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">' + UI.icon('bell', 16) + 'Kabari saya</button></div></form>'
    });
    var form = $('[data-nmf]', m.el);
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var nama = member ? '' : $('#nm-nama', form).value.trim(), wa = $('#nm-wa', form).value.trim();
      if (!member && nama.length < 2) return UI.fieldError(form, 'nm-nama', 'Isi nama Anda.');
      if (wa.replace(/\D/g, '').length < 9) return UI.fieldError(form, 'nm-wa', 'Isi nomor WhatsApp yang valid, mis. 0812xxxxxxxx.');
      var ok = await nmSend(p, { nama: nama, wa: wa }, $('button[type=submit]', form));
      if (ok) m.close();
    });
  }
  async function nmCancel(p, btn) {
    var wa = NM.skus[p.sku]; if (btn) UI.busyBtn(btn, true, 'Membatalkan…');
    var r = await App.api('restockCancel', { sku: p.sku, wa: typeof wa === 'string' ? wa : '' });
    if (btn) UI.busyBtn(btn, false);
    if (!r.success) { UI.toast(r.message, 'err'); return; }
    nmDrop(p.sku); UI.toast(r.message, 'ok'); refreshActs();
  }

  /** Tombol tambah / stepper — diperbarui terpisah agar kartu tidak dibangun ulang. */
  function actHtml(p) {
    var q = Cart.qty(p.sku);
    if (soldOut(p)) {
      if (!nmEnabled(p)) return '<button type="button" class="btn btn-sm btn-outline btn-block" disabled>Stok habis</button>';
      return nmOn(p.sku)
        ? '<button type="button" class="btn btn-sm btn-outline btn-block" data-nm-off="' + esc(p.sku) + '">' + UI.icon('check', 16) + 'Terdaftar · batalkan</button>'
        : '<button type="button" class="btn btn-sm btn-accent btn-block" data-nm="' + esc(p.sku) + '">' + UI.icon('bell', 16) + 'Kabari saya</button>';
    }
    if (!q) return '<button type="button" class="btn btn-sm btn-primary btn-block" data-add="' + esc(p.sku) + '">' + UI.icon('plus', 16) + 'Tambah</button>';
    return '<div class="stepper" role="group" aria-label="Jumlah ' + esc(p.nama) + '"><button type="button" class="btn btn-sm btn-outline btn-icon" data-dec="' + esc(p.sku) + '" aria-label="Kurangi">' + UI.icon('minus', 16) + '</button>' +
      '<span class="tnum font-semibold min-w-8 text-center" aria-live="polite">' + q + '</span>' +
      '<button type="button" class="btn btn-sm btn-outline btn-icon" data-inc="' + esc(p.sku) + '" aria-label="Tambah"' + (q >= maxQty(p) ? ' disabled' : '') + '>' + UI.icon('plus', 16) + '</button></div>';
  }
  function cardHtml(p) {
    return '<article class="card overflow-hidden flex flex-col" data-card-sku="' + esc(p.sku) + '">' +
      '<a href="#/product?sku=' + encodeURIComponent(p.sku) + '" class="block relative aspect-square bg-tint overflow-hidden" aria-label="Lihat ' + esc(p.nama) + '">' + imgHtml(p, soldOut(p) ? 'opacity-50' : '') +
      '<span class="absolute left-2 top-2 flex flex-wrap gap-1">' + badges(p) + '</span></a>' +
      '<div class="p-3 flex flex-col gap-1.5 flex-1">' +
      '<a href="#/product?sku=' + encodeURIComponent(p.sku) + '" class="font-semibold text-sm text-ink leading-snug line-clamp-2 min-h-[2.5em]">' + esc(p.nama) + '</a>' +
      '<div class="font-heading text-lg font-semibold tnum text-primary">' + UI.rp(p.harga) + '</div>' +
      '<div class="mt-auto pt-1" data-act="' + esc(p.sku) + '">' + actHtml(p) + '</div></div></article>';
  }

  function refreshActs() {
    $$('[data-act]').forEach(function (el) { var p = prod(el.getAttribute('data-act')); if (p) el.innerHTML = actHtml(p); });
  }
  /** Delegasi tombol keranjang (dipakai di toko & detail produk) */
  function cartClicks(e) {
    var nb = e.target.closest('[data-nm],[data-nm-off]');
    if (nb) {
      var np = prod(nb.getAttribute('data-nm') || nb.getAttribute('data-nm-off'));
      if (np && !NM.busy[np.sku]) { if (nb.hasAttribute('data-nm')) nmSubscribe(np, nb); else nmCancel(np, nb); }
      return true;
    }
    var b = e.target.closest('[data-add],[data-inc],[data-dec]'); if (!b) return false;
    var sku = b.getAttribute('data-add') || b.getAttribute('data-inc') || b.getAttribute('data-dec'), p = prod(sku); if (!p) return true;
    var q = Cart.qty(sku);
    if (b.hasAttribute('data-add')) { Cart.set(sku, 1); }
    else if (b.hasAttribute('data-inc')) {
      if (q >= maxQty(p)) { UI.toast('Stok ' + p.nama + ' hanya ' + p.stok + '.', 'warn'); return true; }
      Cart.set(sku, q + 1);
    } else Cart.set(sku, q - 1);
    refreshActs();
    return true;
  }
  document.addEventListener('cart-change', refreshActs);

  // ============================================================
  // TOKO
  // ============================================================
  var shopState = { q: '', cat: '' };
  function renderShop(el) {
    var q = shopState.q.trim().toLowerCase(), cat = shopState.cat;
    var chips = '<button type="button" class="tab" role="tab" aria-selected="' + (!cat) + '" data-cat="">Semua</button>' +
      CAT.categories.map(function (c) { return '<button type="button" class="tab" role="tab" aria-selected="' + (cat === c) + '" data-cat="' + esc(c) + '">' + esc(c) + '</button>'; }).join('');
    $('[data-cats]', el).innerHTML = CAT.categories.length > 1 ? chips : '';
    var list = CAT.products.filter(function (p) {
      return (!cat || p.kategori === cat) && (!q || (p.nama + ' ' + p.kategori + ' ' + (p.deskripsi || '')).toLowerCase().indexOf(q) > -1);
    });
    var grid = $('[data-grid]', el);
    if (!CAT.products.length) grid.innerHTML = '<div class="col-span-full">' + UI.empty({ icon: 'store', title: 'Belum ada produk', text: 'Produk akan tampil di sini setelah ditambahkan oleh Admin.' }) + '</div>';
    else if (!list.length) grid.innerHTML = '<div class="col-span-full">' + UI.empty({ icon: 'search', title: 'Produk tidak ditemukan', text: 'Coba kata kunci atau kategori lain.' }) + '</div>';
    else grid.innerHTML = list.map(cardHtml).join('');
    $('[data-count]', el).textContent = list.length + ' produk';
  }

  Router.register('shop', {
    access: 'public', layout: 'customer', title: 'Toko',
    template: function () {
      return '<div class="grid gap-4">' +
        '<div class="flex flex-wrap items-end justify-between gap-3"><div><h1 class="font-heading text-2xl font-semibold">Menu &amp; Produk</h1>' +
        '<p class="text-sm text-ink-2" data-count aria-live="polite">&nbsp;</p><a class="text-sm font-semibold text-primary underline lg:hidden" href="#/articles">Baca artikel &amp; tips →</a><span class="text-sm text-ink-2 lg:hidden"> · </span><a class="text-sm font-semibold text-primary underline lg:hidden" href="#/events">Lihat event →</a></div>' +
        '<div class="relative w-full sm:w-72"><span class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-2 pointer-events-none">' + UI.icon('search', 18) + '</span>' +
        '<input type="search" class="input pl-10" placeholder="Cari produk…" aria-label="Cari produk" data-q maxlength="60" autocomplete="off"></div></div>' +
        '<div class="tabs" role="tablist" aria-label="Kategori" data-cats></div>' +
        '<div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4" data-grid>' + new Array(8).join('<div class="card overflow-hidden"><div class="skel aspect-square"></div><div class="p-3"><div class="skel h-4 mb-2"></div><div class="skel h-5 w-1/2"></div></div></div>') + '</div></div>';
    },
    init: function (el) {
      el.addEventListener('click', function (e) {
        if (cartClicks(e)) return;
        var c = e.target.closest('[data-cat]'); if (c) { shopState.cat = c.getAttribute('data-cat'); renderShop(el); }
      });
      $('[data-q]', el).addEventListener('input', App.debounce(function (e) { shopState.q = e.target.value; renderShop(el); }, 200));
    },
    show: function (el) {
      $('[data-q]', el).value = shopState.q;
      loadCatalog(function () { renderShop(el); }, {
        onError: function (r) { $('[data-grid]', el).innerHTML = '<div class="col-span-full">' + UI.empty({ icon: 'alert', title: 'Produk belum dapat dimuat', text: r.message, html: '<button class="btn btn-primary" data-retry type="button">Coba lagi</button>' }) + '</div>'; }
      });
    }
  });
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-retry]') && Router.current && Router.current.key === 'shop') Router.resolve();
  });

  // ============================================================
  // DETAIL PRODUK
  // ============================================================
  Router.register('product', {
    access: 'public', layout: 'customer', title: 'Detail Produk',
    template: function () { return '<div data-prod></div>'; },
    init: function (el) { el.addEventListener('click', cartClicks); },
    show: function (el, params) {
      var sku = String(params.sku || '').toUpperCase(), box = $('[data-prod]', el);
      function paint() {
        var p = prod(sku);
        if (!p) { box.innerHTML = UI.empty({ icon: 'search', title: 'Produk tidak tersedia', text: 'Produk ini mungkin sudah tidak dijual.', html: '<a class="btn btn-primary" href="#/shop">Kembali ke toko</a>' }); return; }
        document.title = p.nama + ' · ' + ((S.settings && S.settings.app_name) || '');
        box.innerHTML = '<a href="#/shop" class="inline-flex items-center gap-1 text-sm font-semibold text-primary mb-3">' + UI.icon('chevronLeft', 16) + 'Semua produk</a>' +
          '<div class="grid md:grid-cols-2 gap-5 md:gap-8"><div class="card overflow-hidden aspect-square bg-tint">' + imgHtml(p, soldOut(p) ? 'opacity-50' : '') + '</div>' +
          '<div class="grid gap-3 content-start"><div class="flex flex-wrap gap-1.5">' + UI.chip(p.kategori, 'blush', 'tag') + badges(p) + '</div>' +
          '<h1 class="font-heading text-2xl sm:text-3xl font-semibold leading-tight">' + esc(p.nama) + '</h1>' +
          '<div class="font-heading text-3xl font-semibold tnum text-primary">' + UI.rp(p.harga) + '</div>' +
          (p.deskripsi ? '<p class="text-ink-2 whitespace-pre-line">' + esc(p.deskripsi) + '</p>' : '') +
          (isPO(p) ? '<div class="note note-info">' + UI.icon('calendar', 18, 'shrink-0 mt-0.5') + '<span>Produk <b>Pre-Order</b>: butuh persiapan minimal <b>' + p.po_lead_days + ' hari</b>. Anda memilih tanggal pengambilan/pengiriman saat checkout.</span></div>'
            : (soldOut(p) ? '' : '<div class="text-sm text-ink-2">Stok tersedia: <b class="tnum">' + p.stok + '</b></div>')) +
          '<div class="max-w-xs" data-act="' + esc(p.sku) + '">' + actHtml(p) + '</div>' +
          (Cart.qty(p.sku) ? '<a href="#/cart" class="btn btn-primary max-w-xs">' + UI.icon('cart', 18) + 'Lihat keranjang</a>' : '') + '</div></div>';
      }
      loadCatalog(paint, { onError: function (r) { box.innerHTML = UI.empty({ icon: 'alert', title: 'Gagal memuat produk', text: r.message }); } });
      if (!catLoaded) box.innerHTML = UI.loading('Mengambil produk…');
    }
  });
  document.addEventListener('cart-change', function () {
    var c = Router.current; if (c && c.key === 'product') { var a = $('[data-act]', c.el); if (a) { var p = prod(a.getAttribute('data-act')); if (p) { var l = $('a[href="#/cart"]', c.el); if (Cart.qty(p.sku) && !l) { var n = document.createElement('a'); n.href = '#/cart'; n.className = 'btn btn-primary max-w-xs'; n.innerHTML = UI.icon('cart', 18) + 'Lihat keranjang'; a.parentNode.appendChild(n); } else if (!Cart.qty(p.sku) && l) l.remove(); } } }
  });

  // ============================================================
  // KERANJANG
  // ============================================================
  /** Sinkronkan keranjang dengan katalog: buang yang tak tersedia, batasi ke stok. Mengembalikan pesan perubahan. */
  function reconcile() {
    var notes = [];
    Cart.items.slice().forEach(function (it) {
      var p = prod(it.sku);
      if (!p || soldOut(p)) { notes.push((p ? p.nama : 'Satu produk') + ' sudah tidak tersedia dan dihapus dari keranjang.'); Cart.items = Cart.items.filter(function (x) { return x.sku !== it.sku; }); return; }
      if (it.qty > maxQty(p)) { notes.push('Jumlah ' + p.nama + ' disesuaikan ke stok (' + maxQty(p) + ').'); it.qty = maxQty(p); }
    });
    if (notes.length) Cart.save();
    return notes;
  }
  function cartTotals() {
    var sub = 0, po = [], n = 0;
    Cart.items.forEach(function (it) { var p = prod(it.sku); if (!p) return; sub += p.harga * it.qty; n += it.qty; if (isPO(p)) po.push(p); });
    return { subtotal: sub, count: n, po: po, lead: po.reduce(function (m, p) { return Math.max(m, p.po_lead_days); }, 0) };
  }

  Router.register('cart', {
    access: 'public', layout: 'customer', title: 'Keranjang',
    template: function () { return '<div class="max-w-4xl mx-auto"><h1 class="font-heading text-2xl font-semibold mb-4">Keranjang</h1><div data-body></div></div>'; },
    init: function (el) {
      el.addEventListener('click', function (e) {
        var b = e.target.closest('[data-inc],[data-dec],[data-del]'); if (!b) return;
        var sku = b.getAttribute('data-inc') || b.getAttribute('data-dec') || b.getAttribute('data-del'), p = prod(sku), q = Cart.qty(sku);
        if (b.hasAttribute('data-del')) Cart.set(sku, 0);
        else if (b.hasAttribute('data-inc')) { if (p && q >= maxQty(p)) { UI.toast('Stok ' + p.nama + ' hanya ' + p.stok + '.', 'warn'); return; } Cart.set(sku, q + 1); }
        else Cart.set(sku, q - 1);
        paintCart(el);
      });
    },
    show: function (el) {
      if (catLoaded) paintCart(el); else $('[data-body]', el).innerHTML = UI.loading('Menyiapkan keranjang…');
      loadCatalog(function () { var n = reconcile(); paintCart(el); if (n.length) UI.toast(n[0], 'warn'); }, { fresh: 15000 });
    }
  });

  function paintCart(el) {
    var body = $('[data-body]', el);
    if (!Cart.items.length) { body.innerHTML = UI.empty({ icon: 'cart', title: 'Keranjang masih kosong', text: 'Pilih produk favorit Anda dulu.', html: '<a class="btn btn-primary" href="#/shop">Lihat produk</a>' }); return; }
    var t = cartTotals();
    var rows = Cart.items.map(function (it) {
      var p = prod(it.sku);
      if (!p) return '<li class="card p-3 flex items-center gap-3"><div class="min-w-0 flex-1 text-sm text-ink-2">Produk tidak tersedia</div><button class="btn btn-sm btn-ghost btn-icon" data-del="' + esc(it.sku) + '" aria-label="Hapus">' + UI.icon('trash', 18) + '</button></li>';
      return '<li class="card p-3 flex gap-3"><a href="#/product?sku=' + encodeURIComponent(p.sku) + '" class="w-20 h-20 rounded-md overflow-hidden bg-tint shrink-0 block">' + imgHtml(p) + '</a>' +
        '<div class="min-w-0 flex-1 grid gap-1 content-between"><div><div class="font-semibold text-sm leading-snug">' + esc(p.nama) + '</div><div class="flex flex-wrap gap-1 mt-1">' + (isPO(p) ? UI.chip('Pre-Order · H-' + p.po_lead_days, 'apricot') : '') + '</div></div>' +
        '<div class="flex items-center justify-between gap-2"><div class="stepper"><button type="button" class="btn btn-sm btn-outline btn-icon" data-dec="' + esc(p.sku) + '" aria-label="Kurangi ' + esc(p.nama) + '">' + UI.icon('minus', 16) + '</button>' +
        '<span class="tnum font-semibold min-w-8 text-center">' + it.qty + '</span><button type="button" class="btn btn-sm btn-outline btn-icon" data-inc="' + esc(p.sku) + '" aria-label="Tambah ' + esc(p.nama) + '"' + (it.qty >= maxQty(p) ? ' disabled' : '') + '>' + UI.icon('plus', 16) + '</button></div>' +
        '<div class="font-semibold tnum">' + UI.rp(p.harga * it.qty) + '</div></div></div>' +
        '<button type="button" class="btn btn-sm btn-ghost btn-icon self-start" data-del="' + esc(p.sku) + '" aria-label="Hapus ' + esc(p.nama) + '">' + UI.icon('trash', 18) + '</button></li>';
    }).join('');
    body.innerHTML = '<div class="grid lg:grid-cols-[1fr_340px] gap-5 items-start"><ul class="grid gap-3">' + rows + '</ul>' +
      '<aside class="card p-5 grid gap-3 lg:sticky lg:top-20"><h2 class="font-heading text-lg font-semibold">Ringkasan</h2>' +
      '<div class="flex justify-between text-sm"><span class="text-ink-2">' + t.count + ' item</span><span class="tnum">' + UI.rp(t.subtotal) + '</span></div>' +
      (t.po.length ? '<div class="note note-info">' + UI.icon('calendar', 18, 'shrink-0 mt-0.5') + '<span>Ada produk <b>Pre-Order</b>. Pilih tanggal ambil/kirim di langkah berikutnya (paling cepat H+' + t.lead + ').</span></div>' : '') +
      '<div class="flex justify-between items-baseline border-t divider pt-3"><span class="font-semibold">Total</span><span class="font-heading text-2xl font-semibold tnum text-primary">' + UI.rp(t.subtotal) + '</span></div>' +
      '<a class="btn btn-primary btn-block" href="#/checkout">Lanjut ke pembayaran' + UI.icon('chevronRight', 18) + '</a>' +
      '<a class="btn btn-ghost btn-block" href="#/shop">Tambah produk lain</a></aside></div>';
  }

  // ============================================================
  // CHECKOUT
  // ============================================================
  function isCustomer() { return S.user && S.user.role === 'customer'; }
  function methods() { return (S.settings && S.settings.payment_methods && S.settings.payment_methods.length) ? S.settings.payment_methods : ['Cash', 'QRIS', 'Manual Transfer']; }
  function isCash(m) { return String(m || '').trim().toLowerCase() === 'cash'; }

  function radioCards(name, opts, value) {
    return '<div class="grid gap-2 ' + (opts.length === 2 ? 'grid-cols-2' : 'sm:grid-cols-2') + '" role="radiogroup">' + opts.map(function (o) {
      return '<label class="radio-card"><input type="radio" name="' + name + '" value="' + esc(o.value) + '"' + (o.value === value ? ' checked' : '') + '><span class="rc-body">' +
        (o.icon ? UI.icon(o.icon, 20, 'shrink-0') : '') + '<span class="min-w-0"><span class="block font-semibold text-sm">' + esc(o.label) + '</span>' + (o.hint ? '<span class="block text-xs text-ink-2">' + esc(o.hint) + '</span>' : '') + '</span></span></label>';
    }).join('') + '</div>';
  }

  Router.register('checkout', {
    access: 'public', layout: 'customer', title: 'Checkout',
    template: function () { return '<div class="max-w-4xl mx-auto"><h1 class="font-heading text-2xl font-semibold mb-4">Checkout</h1><div data-body></div></div>'; },
    init: function (el) {
      el.addEventListener('change', function (e) { if (e.target.closest('form')) syncCheckout(el); });
      el.addEventListener('input', function (e) { if (e.target.id === 'co-date') syncCheckout(el); });
      el.addEventListener('submit', function (e) { e.preventDefault(); submitCheckout(el); });
    },
    show: function (el) {
      var body = $('[data-body]', el);
      if (!Cart.items.length) { body.innerHTML = UI.empty({ icon: 'cart', title: 'Keranjang masih kosong', html: '<a class="btn btn-primary" href="#/shop">Lihat produk</a>' }); return; }
      if (!catLoaded) body.innerHTML = UI.loading('Menyiapkan checkout…');
      var built = false;
      loadCatalog(function () {
        var n = reconcile();
        if (!Cart.items.length) { body.innerHTML = UI.empty({ icon: 'cart', title: 'Keranjang masih kosong', text: n[0] || '', html: '<a class="btn btn-primary" href="#/shop">Lihat produk</a>' }); return; }
        if (!built) { buildCheckout(el); built = true; if (n.length) UI.toast(n[0], 'warn'); } else { syncCheckout(el); }
      }, { fresh: 10000 });
    }
  });

  function buildCheckout(el) {
    var body = $('[data-body]', el), t = cartTotals(), u = S.user, cust = isCustomer();
    var pre = Store.get('co_prefill', {});
    var meths = methods(), pol = CAT.policy || {};
    var who = cust
      ? '<div class="card p-4 flex items-center gap-3"><div class="w-10 h-10 rounded-full bg-primary text-on-primary grid place-items-center font-semibold shrink-0">' + esc((u.nama || '?').charAt(0).toUpperCase()) + '</div><div class="min-w-0"><div class="font-semibold truncate">' + esc(u.nama) + '</div><div class="text-xs text-ink-2">' + esc(App.label('customer', u.membership_level)) + ' · ' + esc(u.member_id || '') + '</div></div></div>' +
        (u.wa ? '<div class="text-sm text-ink-2 flex items-center gap-2">' + UI.icon('phone', 16) + 'WhatsApp pesanan: <b class="text-ink">' + esc(u.wa) + '</b></div>' : UI.field({ id: 'co-wa', label: 'Nomor WhatsApp', type: 'tel', required: true, autocomplete: 'tel', inputmode: 'tel', placeholder: '0812 3456 7890', maxlength: 20, hint: 'Dipakai untuk kabar pesanan. Akan disimpan ke profil Anda.' }))
      : UI.field({ id: 'co-nama', label: 'Nama', required: true, autocomplete: 'name', maxlength: 60, value: pre.nama || '' }) +
        UI.field({ id: 'co-wa', label: 'Nomor WhatsApp', type: 'tel', required: true, autocomplete: 'tel', inputmode: 'tel', placeholder: '0812 3456 7890', maxlength: 20, value: pre.wa || '', hint: 'Dipakai untuk kabar pesanan dan melacak pesanan Anda.' }) +
        '<div class="note note-info">' + UI.icon('star', 18, 'shrink-0 mt-0.5') + '<span>Mau kumpulkan poin &amp; dapat Kartu Member? <a class="font-semibold underline" href="#/register">Daftar</a> atau <a class="font-semibold underline" href="#/login">masuk</a> dulu — keranjang Anda tetap aman.</span></div>';

    var poBlock = t.po.length ? '<section class="card p-5 grid gap-3" aria-labelledby="co-h-po"><h2 id="co-h-po" class="font-heading text-lg font-semibold flex items-center gap-2">' + UI.icon('calendar', 20, 'text-primary') + 'Tanggal Pre-Order</h2>' +
      '<div><label class="label" for="co-date">Tanggal diambil / dikirim<span class="req" aria-hidden="true">*</span></label><input class="input" type="date" id="co-date" required><div class="hint" data-date-hint></div><div data-err-for="co-date"></div></div></section>' : '';

    var payBlock = '<section class="card p-5 grid gap-3" aria-labelledby="co-h-pay"><h2 id="co-h-pay" class="font-heading text-lg font-semibold flex items-center gap-2">' + UI.icon('wallet', 20, 'text-primary') + 'Pembayaran</h2>' +
      radioCards('metode_bayar', meths.map(function (m) { return { value: m, label: m, hint: isCash(m) ? 'Bayar langsung saat serah terima' : '' }; }), meths[0]) +
      '<div data-mode></div><div data-pay-info></div></section>';

    body.innerHTML = '<form novalidate class="grid lg:grid-cols-[1fr_340px] gap-5 items-start" data-form><div class="grid gap-4">' +
      '<section class="card p-5 grid gap-4" aria-labelledby="co-h-who"><h2 id="co-h-who" class="font-heading text-lg font-semibold flex items-center gap-2">' + UI.icon('user', 20, 'text-primary') + 'Pemesan</h2>' + who + '</section>' +
      '<section class="card p-5 grid gap-3" aria-labelledby="co-h-m"><h2 id="co-h-m" class="font-heading text-lg font-semibold flex items-center gap-2">' + UI.icon('truck', 20, 'text-primary') + 'Pengambilan</h2>' +
      radioCards('metode', [{ value: 'Take Away', label: 'Take Away', hint: 'Ambil di tempat', icon: 'store' }, { value: 'Delivery', label: 'Delivery', hint: 'Diantar ke alamat', icon: 'truck' }], 'Take Away') +
      '<div data-addr hidden><label class="label" for="co-addr">Alamat lengkap<span class="req" aria-hidden="true">*</span></label><textarea class="input" id="co-addr" rows="3" maxlength="300" placeholder="Jalan, nomor, RT/RW, kelurahan, patokan"></textarea><div data-err-for="co-addr"></div></div></section>' +
      poBlock + payBlock + '</div>' +
      '<aside class="card p-5 grid gap-3 lg:sticky lg:top-20"><h2 class="font-heading text-lg font-semibold">Pesanan Anda</h2><ul class="grid gap-1.5 text-sm" data-lines></ul>' +
      '<div class="border-t divider pt-3 grid gap-1.5" data-sum></div><div data-form-error></div>' +
      '<button class="btn btn-primary btn-block" type="submit" data-submit>' + UI.icon('check', 18) + 'Buat pesanan</button>' +
      '<a href="#/cart" class="btn btn-ghost btn-block">Ubah keranjang</a></aside></form>';
    syncCheckout(el);
  }

  function val(el, name) { var r = $('input[name="' + name + '"]:checked', el); return r ? r.value : ''; }

  /** Hitung ulang tampilan (mode bayar, DP, tanggal, ringkasan) dari pilihan terkini. */
  function syncCheckout(el) {
    var form = $('[data-form]', el); if (!form) return;
    var t = cartTotals(), pol = CAT.policy || {}, hasPO = t.po.length > 0, method = val(form, 'metode_bayar');
    // alamat
    $('[data-addr]', form).hidden = val(form, 'metode') !== 'Delivery';
    // tanggal PO
    if (hasPO) {
      var inp = $('#co-date', form), min = addDays(CAT.today, t.lead), max = addDays(CAT.today, 180);
      inp.min = min; inp.max = max;
      $('[data-date-hint]', form).textContent = 'Paling cepat ' + fmtYmd(min) + ' (persiapan ' + t.lead + ' hari).';
      var full = (CAT.full_dates || []).indexOf(inp.value) > -1;
      UI.fieldError(form, 'co-date', full ? 'Kuota tanggal ini sudah penuh. Pilih tanggal lain.' : '');
    }
    // mode bayar
    var modeBox = $('[data-mode]', form), mode = 'now';
    if (hasPO && !isCash(method)) {
      if (pol.payment_mode === 'choice') {
        var cur = val(form, 'mode_bayar') || 'advance';
        modeBox.innerHTML = '<div class="label mb-0">Kapan membayar?</div>' + radioCards('mode_bayar', [{ value: 'advance', label: 'Bayar sekarang', hint: pol.dp_enabled ? 'DP ' + pol.dp_percent + '%' : 'Lunas di muka' }, { value: 'later', label: 'Bayar nanti', hint: 'Setelah pesanan dikonfirmasi' }], cur);
        mode = cur === 'later' ? 'later' : 'now';
      } else { modeBox.innerHTML = ''; mode = pol.payment_mode === 'later' ? 'later' : 'now'; }
    } else modeBox.innerHTML = '';
    // info bayar
    var dp = (hasPO && !isCash(method) && mode === 'now' && pol.dp_enabled) ? Math.ceil(t.subtotal * pol.dp_percent / 100) : 0;
    var info = '';
    if (isCash(method)) info = '<div class="note note-info">' + UI.icon('wallet', 18, 'shrink-0 mt-0.5') + '<span>Bayar tunai saat serah terima. Tidak perlu unggah bukti.</span></div>';
    else {
      if (mode === 'later' && hasPO) info = '<div class="note note-info">' + UI.icon('info', 18, 'shrink-0 mt-0.5') + '<span>Anda membayar nanti, setelah pesanan dikonfirmasi. Detail pembayaran ada di halaman pesanan.</span></div>';
      else info = '<div class="note note-info">' + UI.icon('info', 18, 'shrink-0 mt-0.5') + '<span>Setelah pesanan dibuat, bayar' + (dp ? ' <b>DP ' + UI.rp(dp) + '</b>' : '') + ' lalu unggah bukti pembayaran di halaman pesanan.</span></div>';
      var ins = (S.settings && S.settings.payment_instructions) || '';
      if (ins) info += '<div class="card-flat p-3 text-sm whitespace-pre-line">' + esc(ins) + '</div>';
    }
    $('[data-pay-info]', form).innerHTML = info;
    // ringkasan
    $('[data-lines]', form).innerHTML = Cart.items.map(function (it) {
      var p = prod(it.sku); if (!p) return '';
      return '<li class="flex justify-between gap-3"><span class="min-w-0"><span class="tnum">' + it.qty + '×</span> ' + esc(p.nama) + (isPO(p) ? ' <span class="text-xs text-ink-2">(PO)</span>' : '') + '</span><span class="tnum shrink-0">' + UI.rp(p.harga * it.qty) + '</span></li>';
    }).join('');
    $('[data-sum]', form).innerHTML = '<div class="flex justify-between text-sm"><span class="text-ink-2">Subtotal</span><span class="tnum">' + UI.rp(t.subtotal) + '</span></div>' +
      (dp ? '<div class="flex justify-between text-sm"><span class="text-ink-2">DP (' + pol.dp_percent + '%)</span><span class="tnum">' + UI.rp(dp) + '</span></div>' : '') +
      '<div class="flex justify-between items-baseline"><span class="font-semibold">Total</span><span class="font-heading text-2xl font-semibold tnum text-primary">' + UI.rp(t.subtotal) + '</span></div>';
  }

  async function submitCheckout(el) {
    var form = $('[data-form]', el); if (!form) return;
    UI.clearErrors(form);
    var cust = isCustomer(), t = cartTotals(), method = val(form, 'metode_bayar'), metode = val(form, 'metode');
    var data = { items: Cart.items.map(function (x) { return { sku: x.sku, qty: x.qty }; }), metode: metode, metode_bayar: method };
    var bad = false;
    function need(id, msg) { UI.fieldError(form, id, msg); bad = true; }
    if (!cust) { var nm = ($('#co-nama', form).value || '').trim(); if (nm.length < 2) need('co-nama', 'Nama minimal 2 huruf.'); data.nama = nm; }
    var waEl = $('#co-wa', form); if (waEl) { data.wa = waEl.value.trim(); if (!/^(\+?62|0)8\d{7,12}$/.test(data.wa.replace(/[\s\-().]/g, ''))) need('co-wa', 'Nomor WhatsApp tidak valid. Contoh: 0812 3456 7890'); }
    if (metode === 'Delivery') { data.alamat = ($('#co-addr', form).value || '').trim(); if (data.alamat.length < 10) need('co-addr', 'Alamat minimal 10 karakter.'); }
    if (t.po.length) {
      data.po_tanggal_target = $('#co-date', form).value;
      if (!data.po_tanggal_target) need('co-date', 'Pilih tanggal Pre-Order.');
      else if (data.po_tanggal_target < addDays(CAT.today, t.lead)) need('co-date', 'Tanggal terlalu dekat. Paling cepat ' + fmtYmd(addDays(CAT.today, t.lead)) + '.');
      else if ((CAT.full_dates || []).indexOf(data.po_tanggal_target) > -1) need('co-date', 'Kuota tanggal ini sudah penuh.');
      var mb = val(form, 'mode_bayar'); if (mb) data.mode_bayar = mb;
    }
    if (bad) { var f = $('[aria-invalid="true"]', form); if (f) f.focus(); return; }

    var btn = $('[data-submit]', form); UI.busyBtn(btn, true, 'Membuat pesanan…');
    var res = await App.api('checkout', data);
    UI.busyBtn(btn, false);
    if (!res.success) {
      UI.formError(form, res.message);
      loadCatalog(function () { reconcile(); }, { force: true, fresh: 0 });          // stok mungkin berubah → segarkan
      return;
    }
    var o = res.data.order;
    if (!cust) Store.set('co_prefill', { nama: data.nama, wa: data.wa });
    Recent.add(o.order_no, o.wa_pelanggan);
    Cart.clear();
    App.invalidate('store:catalog'); App.invalidate('myOrders');
    if (S.user && waEl && S.user.role === 'customer') { S.user.wa = o.wa_pelanggan; App.setUser(S.user); }
    UI.toast('Pesanan ' + o.order_no + ' dibuat.', 'ok');
    Router.go('order?no=' + encodeURIComponent(o.order_no));
  }

  // ============================================================
  // DETAIL PESANAN (Guest via nomor+WA, Member via akun)
  // ============================================================
  var ord = { no: '', wa: '' };

  function orderHtml(o) {
    var f = o.flags || {}, pend = (o.payments || []).filter(function (p) { return p.status_verifikasi === 'Menunggu'; }).length;
    var head = '<div class="card p-5 grid gap-3"><div class="flex flex-wrap items-start justify-between gap-3"><div class="min-w-0"><div class="text-xs font-semibold text-ink-2">Nomor pesanan</div>' +
      '<div class="flex items-center gap-2"><span class="font-mono tnum text-lg font-bold break-all">' + esc(o.order_no) + '</span><button type="button" class="btn btn-sm btn-ghost btn-icon" data-copy="' + esc(o.order_no) + '" aria-label="Salin nomor pesanan">' + UI.icon('copy', 16) + '</button></div>' +
      '<div class="text-xs text-ink-2 mt-0.5">' + UI.fmtDate(o.ts, true) + ' · ' + esc(o.metode) + (o.jenis_pesanan === 'PO' ? ' · Pre-Order' : '') + '</div></div>' +
      '<div class="flex flex-wrap gap-1.5">' + statusChip(o.status) + payChip(o.status_pembayaran) + (o.late ? UI.chip('Terlambat', 'err', 'clock') : '') + '</div></div>' +
      (o.po_tanggal_target ? '<div class="note note-info">' + UI.icon('calendar', 18, 'shrink-0 mt-0.5') + '<span>Tanggal Pre-Order: <b>' + fmtYmd(o.po_tanggal_target) + '</b></span></div>' : '') +
      (o.metode === 'Delivery' && o.alamat ? '<div class="text-sm"><span class="text-ink-2">Alamat:</span> ' + esc(o.alamat) + '</div>' : '') +
      (o.status === 'Dibatalkan' && o.alasan_batal ? '<div class="note note-warn">' + UI.icon('alert', 18, 'shrink-0 mt-0.5') + '<span>Dibatalkan: ' + esc(o.alasan_batal) + '</span></div>' : '') + '</div>';

    var items = '<section class="card p-5"><h2 class="font-heading text-lg font-semibold mb-3">Rincian</h2><ul class="grid gap-2 text-sm">' +
      (o.items || []).map(function (i) { return '<li class="flex justify-between gap-3"><span class="min-w-0"><span class="tnum">' + i.qty + '×</span> ' + esc(i.nama) + (i.tipe_penjualan === 'Pre-Order' ? ' <span class="text-xs text-ink-2">(PO)</span>' : '') + '</span><span class="tnum shrink-0">' + UI.rp(i.subtotal) + '</span></li>'; }).join('') + '</ul>' +
      '<div class="border-t divider mt-3 pt-3 grid gap-1.5 text-sm">' +
      (o.dp_amount ? '<div class="flex justify-between"><span class="text-ink-2">DP (' + o.dp_percent + '%)</span><span class="tnum">' + UI.rp(o.dp_amount) + '</span></div>' : '') +
      (o.refund_amount ? '<div class="flex justify-between"><span class="text-ink-2">Pengembalian dana</span><span class="tnum">' + UI.rp(o.refund_amount) + '</span></div>' : '') +
      '<div class="flex justify-between items-baseline"><span class="font-semibold">Total</span><span class="font-heading text-xl font-semibold tnum text-primary">' + UI.rp(o.total) + '</span></div>' +
      '<div class="flex justify-between"><span class="text-ink-2">Metode bayar</span><span>' + esc(o.metode_bayar) + (o.mode_bayar === 'later' ? ' · bayar nanti' : o.mode_bayar === 'cash' ? ' · di tempat' : '') + '</span></div></div></section>';

    var pay = '';
    if (f.can_upload_proof) {
      var ins = (S.settings && S.settings.payment_instructions) || '';
      pay = '<section class="card p-5 grid gap-3" aria-labelledby="od-pay"><h2 id="od-pay" class="font-heading text-lg font-semibold flex items-center gap-2">' + UI.icon('wallet', 20, 'text-primary') + 'Pembayaran</h2>' +
        '<div class="flex justify-between items-baseline"><span class="text-sm text-ink-2">' + (f.proof_tipe === 'DP' ? 'Bayar DP' : f.proof_tipe === 'Pelunasan' ? 'Pelunasan' : 'Total bayar') + ' via ' + esc(o.metode_bayar) + '</span><span class="font-heading text-2xl font-semibold tnum text-primary">' + UI.rp(f.amount_due) + '</span></div>' +
        (ins ? '<div class="card-flat p-3 text-sm whitespace-pre-line">' + esc(ins) + '</div>' : '') +
        (pend ? '<div class="note note-info">' + UI.icon('clock', 18, 'shrink-0 mt-0.5') + '<span>' + pend + ' bukti sedang diverifikasi oleh tim kami.</span></div>' : '') +
        '<div><input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" id="od-file" data-file><label for="od-file" class="btn btn-primary btn-block sm:w-auto cursor-pointer" data-upload-lbl>' + UI.icon('upload', 18) + 'Unggah bukti pembayaran</label>' +
        '<div class="hint">Foto/tangkapan layar bukti transfer. Maksimal 3 bukti per pesanan.</div></div></section>';
    }
    var acts = '';
    if (f.can_receive) acts += '<button type="button" class="btn btn-primary" data-receive>' + UI.icon('check', 18) + 'Pesanan sudah saya terima</button>';
    if (f.can_cancel) acts += '<button type="button" class="btn btn-outline" data-cancel>' + UI.icon('x', 18) + 'Batalkan pesanan</button>';
    var actBox = acts ? '<div class="flex flex-wrap gap-2">' + acts + '</div>' + (f.can_cancel ? '<div class="text-xs text-ink-2 -mt-2">Pembatalan dapat dilakukan sampai ' + fmtYmd(f.cancel_deadline) + '.</div>' : '') : '';

    var hist = '<section class="card p-5"><h2 class="font-heading text-lg font-semibold mb-3">Riwayat status</h2><ol class="timeline">' +
      (o.history || []).slice().reverse().map(function (h) {
        return '<li><div class="font-semibold text-sm">' + esc(h.status) + '</div><div class="text-xs text-ink-2">' + UI.fmtDate(h.ts, true) + (h.oleh ? ' · ' + esc(h.oleh) : '') + '</div>' + (h.catatan ? '<div class="text-xs mt-0.5">' + esc(h.catatan) + '</div>' : '') + '</li>';
      }).join('') + '</ol></section>';

    return '<div class="grid gap-4">' + head + pay + actBox + items + hist + '</div>';
  }

  function paintOrder(el, o) {
    $('[data-body]', el).innerHTML = orderHtml(o);
    el._order = o;
  }

  async function reloadOrder(el, opt) {
    var res = await App.api('orderTrack', { order_no: ord.no, wa: ord.wa || undefined }, opt);
    if (res.success) { paintOrder(el, res.data.order); if (res.data.order.wa_pelanggan && !isCustomer()) Recent.add(ord.no, res.data.order.wa_pelanggan); }
    return res;
  }

  Router.register('order', {
    access: 'public', layout: 'customer', title: 'Pesanan',
    template: function () {
      return '<div class="max-w-2xl mx-auto grid gap-4"><div class="flex items-center justify-between gap-2"><a href="#/' + (isCustomer() ? 'orders' : 'track') + '" class="inline-flex items-center gap-1 text-sm font-semibold text-primary" data-back>' + UI.icon('chevronLeft', 16) + 'Pesanan</a>' +
        '<button type="button" class="btn btn-sm btn-outline" data-refresh>' + UI.icon('refresh', 16) + 'Segarkan</button></div><div data-body></div></div>';
    },
    init: function (el) {
      el.addEventListener('click', async function (e) {
        var c = e.target.closest('[data-copy]'); if (c) { UI.toast(await UI.copy(c.getAttribute('data-copy')) ? 'Nomor pesanan disalin.' : 'Tidak dapat menyalin.', 'info'); return; }
        if (e.target.closest('[data-refresh]')) { var b = e.target.closest('[data-refresh]'); UI.busyBtn(b, true, 'Memuat…'); await reloadOrder(el); UI.busyBtn(b, false); return; }
        if (e.target.closest('[data-receive]')) {
          if (!await UI.confirm({ title: 'Konfirmasi penerimaan', message: 'Tandai pesanan ini sudah Anda terima?', okText: 'Ya, sudah diterima' })) return;
          var rb = e.target.closest('[data-receive]'); UI.busyBtn(rb, true, 'Menyimpan…');
          var r = await App.api('orderReceive', { order_no: ord.no, wa: ord.wa || undefined }); UI.busyBtn(rb, false);
          if (r.success) { paintOrder(el, r.data.order); UI.toast(r.message, 'ok'); } else UI.toast(r.message, 'err'); return;
        }
        if (e.target.closest('[data-cancel]')) return cancelOrder(el);
      });
      el.addEventListener('change', async function (e) {
        var inp = e.target.closest('[data-file]'); if (!inp || !inp.files[0]) return;
        var file = inp.files[0]; inp.value = '';
        var lbl = $('[data-upload-lbl]', el); lbl.classList.add('opacity-60', 'pointer-events-none'); lbl.innerHTML = '<span class="spin" aria-hidden="true"></span><span>Mengunggah…</span>';
        try {
          var dataUrl = await App.compressImage(file, 1400, 0.82);
          var r = await App.api('paymentProof', { order_no: ord.no, wa: ord.wa || undefined, data: dataUrl });
          if (r.success) { paintOrder(el, r.data.order); UI.toast(r.message, 'ok'); } else { UI.toast(r.message, 'err'); paintOrder(el, el._order); }
        } catch (err) { UI.toast(err.message, 'err'); paintOrder(el, el._order); }
      });
    },
    show: function (el, params) {
      var no = String(params.no || '').toUpperCase(); if (!no) return Router.go('track', true);
      var wa = isCustomer() ? '' : (Recent.wa(no) || '');
      if (!isCustomer() && !wa) { Router.go('track?no=' + encodeURIComponent(no), true); return; }
      if (ord.no !== no) $('[data-body]', el).innerHTML = UI.loading('Mengambil pesanan…');
      ord = { no: no, wa: wa };
      $('[data-back]', el).setAttribute('href', '#/' + (isCustomer() ? 'orders' : 'track'));
      reloadOrder(el).then(function (res) {
        if (!res.success) {
          $('[data-body]', el).innerHTML = UI.empty({ icon: 'search', title: 'Pesanan tidak dapat dibuka', text: res.message, html: '<a class="btn btn-primary" href="#/' + (isCustomer() ? 'orders' : 'track?no=' + encodeURIComponent(no)) + '">Kembali</a>' });
        }
      });
    }
  });

  async function cancelOrder(el) {
    var o = el._order || {};
    var m = UI.modal({
      title: 'Batalkan pesanan?',
      body: '<form novalidate class="grid gap-4"><p class="text-sm text-ink-2">Pesanan <b>' + esc(o.order_no) + '</b> akan dibatalkan. Kebijakan pengembalian dana berlaku sesuai ketentuan toko.</p>' +
        '<div><label class="label" for="cn-r">Alasan (opsional)</label><textarea class="input" id="cn-r" rows="2" maxlength="200"></textarea></div><div data-form-error></div>' +
        '<div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Tidak jadi</button><button class="btn btn-danger" type="submit">Ya, batalkan</button></div></form>'
    });
    var form = $('form', m.el);
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); var btn = $('[type=submit]', form); UI.busyBtn(btn, true, 'Membatalkan…');
      var r = await App.api('orderCancel', { order_no: ord.no, wa: ord.wa || undefined, alasan: $('#cn-r', form).value.trim() });
      UI.busyBtn(btn, false);
      if (!r.success) { UI.formError(form, r.message); return; }
      m.close(); paintOrder(el, r.data.order); UI.toast(r.message, 'ok'); App.invalidate('store:catalog'); App.invalidate('myOrders');
    });
  }

  // ============================================================
  // LACAK PESANAN (tanpa akun)
  // ============================================================
  Router.register('track', {
    access: 'public', layout: 'customer', title: 'Lacak Pesanan',
    template: function () {
      return '<div class="max-w-lg mx-auto grid gap-5"><div><h1 class="font-heading text-2xl font-semibold">Lacak Pesanan</h1><p class="text-sm text-ink-2">Masukkan nomor pesanan dan nomor WhatsApp yang dipakai saat memesan.</p></div>' +
        '<form class="card p-5 grid gap-4" novalidate data-form>' +
        UI.field({ id: 'tr-no', label: 'Nomor pesanan', required: true, placeholder: 'ORD-20261126-0001', maxlength: 30, autocomplete: 'off' }) +
        UI.field({ id: 'tr-wa', label: 'Nomor WhatsApp', type: 'tel', required: true, inputmode: 'tel', placeholder: '0812 3456 7890', maxlength: 20, autocomplete: 'tel' }) +
        '<div data-form-error></div><button class="btn btn-primary" type="submit">' + UI.icon('search', 18) + 'Lacak pesanan</button></form><div data-recent></div></div>';
    },
    init: function (el) {
      var form = $('[data-form]', el);
      form.addEventListener('submit', async function (e) {
        e.preventDefault(); UI.clearErrors(form);
        var no = $('#tr-no', form).value.trim().toUpperCase(), wa = $('#tr-wa', form).value.trim();
        if (!no) return UI.fieldError(form, 'tr-no', 'Isi nomor pesanan.');
        if (!wa) return UI.fieldError(form, 'tr-wa', 'Isi nomor WhatsApp.');
        var btn = $('[type=submit]', form); UI.busyBtn(btn, true, 'Mencari…');
        var r = await App.api('orderTrack', { order_no: no, wa: wa }); UI.busyBtn(btn, false);
        if (!r.success) return UI.formError(form, r.message);
        Recent.add(r.data.order.order_no, r.data.order.wa_pelanggan);
        Router.go('order?no=' + encodeURIComponent(r.data.order.order_no));
      });
    },
    show: function (el, params) {
      if (isCustomer()) return Router.go('orders', true);
      if (params.no) $('#tr-no', el).value = String(params.no).toUpperCase();
      var rec = Recent.list();
      $('[data-recent]', el).innerHTML = rec.length ? '<div class="grid gap-2"><h2 class="font-heading text-lg font-semibold">Pesanan di perangkat ini</h2>' +
        rec.map(function (x) { return '<a class="card p-3 flex items-center justify-between gap-2" href="#/order?no=' + encodeURIComponent(x.no) + '"><span class="font-mono tnum text-sm font-semibold">' + esc(x.no) + '</span>' + UI.icon('chevronRight', 18, 'text-ink-2') + '</a>'; }).join('') + '</div>' : '';
    }
  });

  // ============================================================
  // PESANAN SAYA (Member / Community)
  // ============================================================
  function orderRow(o) {
    return '<a class="card p-4 grid gap-2 hover:shadow-md transition-shadow" href="#/order?no=' + encodeURIComponent(o.order_no) + '"><div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="font-mono tnum text-sm font-bold break-all">' + esc(o.order_no) + '</div><div class="text-xs text-ink-2">' + UI.fmtDate(o.ts, true) + ' · ' + esc(o.metode) + (o.jenis_pesanan === 'PO' ? ' · PO ' + fmtYmd(o.po_tanggal_target).replace(/^\S+, /, '') : '') + '</div></div>' +
      '<div class="font-semibold tnum shrink-0">' + UI.rp(o.total) + '</div></div><div class="flex flex-wrap gap-1.5">' + statusChip(o.status) + payChip(o.status_pembayaran) + (o.late ? UI.chip('Terlambat', 'err', 'clock') : '') + '</div></a>';
  }
  Router.register('orders', {
    access: ['customer'], layout: 'customer', title: 'Pesanan Saya',
    template: function () { return '<div class="max-w-2xl mx-auto grid gap-4"><div class="flex items-end justify-between gap-3"><div><h1 class="font-heading text-2xl font-semibold">Pesanan Saya</h1><p class="text-sm text-ink-2">Riwayat dan status pesanan Anda.</p></div><a class="btn btn-sm btn-primary" href="#/shop">' + UI.icon('store', 16) + 'Belanja</a></div><div class="grid gap-3" data-list></div></div>'; },
    show: function (el) {
      var box = $('[data-list]', el);
      function paint(d) { box.innerHTML = d.list.length ? d.list.map(orderRow).join('') : UI.empty({ icon: 'receipt', title: 'Belum ada pesanan', text: 'Pesanan Anda akan muncul di sini.', html: '<a class="btn btn-primary" href="#/shop">Mulai belanja</a>' }); }
      box.innerHTML = UI.skel(4, 'card p-4');
      App.swr('myOrders', 'myOrders', {}, paint, { fresh: 15000, onError: function (r) { box.innerHTML = UI.empty({ icon: 'alert', title: 'Gagal memuat pesanan', text: r.message }); } });
    }
  });

  // ekspor kecil untuk shell & halaman admin
  App.storeUi = { statusChip: statusChip, payChip: payChip, fmtYmd: fmtYmd, STATUS_KIND: STATUS_KIND };
})();
