/**
 * pages-admin-shop.js — Panel: Produk & Stok (Admin). Halaman Pesanan ada di pages-admin-orders.js.
 * Semua hak akses diputuskan server; halaman ini hanya menampilkan.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;
  var $ = UI.$, $$ = UI.$$;

  // ============================================================
  // PRODUK & STOK
  // ============================================================
  var P = { list: [], cats: [], q: '', tipe: '', st: '', low: false };

  function stokChip(p) {
    if (p.tipe_penjualan === 'Pre-Order') return UI.chip('Tanpa stok', 'neutral');
    if (p.stok <= 0) return UI.chip('Habis', 'err', 'alert') + (p.peminat ? ' ' + UI.chip(UI.num(p.peminat) + ' peminat', 'info', 'bell') : '');
    if (p.stok <= 5) return UI.chip(p.stok + ' · menipis', 'warn');
    return '<span class="tnum font-semibold">' + UI.num(p.stok) + '</span>';
  }
  function thumb(p, size) {
    return '<div class="rounded-md overflow-hidden bg-tint shrink-0 grid place-items-center text-primary/40" style="width:' + size + 'px;height:' + size + 'px">' +
      (p.gambar_url ? '<img src="' + esc(p.gambar_url) + '" alt="" loading="lazy" decoding="async" class="content-img w-full h-full object-cover" referrerpolicy="no-referrer">' : UI.icon('coffee', Math.round(size / 2))) + '</div>';
  }
  function rowActions(p) {
    var id = esc(p.sku);
    return '<button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="edit" data-sku="' + id + '" aria-label="Ubah ' + esc(p.nama) + '">' + UI.icon('pencil', 16) + '</button>' +
      (p.tipe_penjualan === 'Ready Stock' ? '<button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="stock" data-sku="' + id + '" aria-label="Atur stok ' + esc(p.nama) + '">' + UI.icon('package', 16) + '</button>' : '') +
      '<button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="toggle" data-sku="' + id + '" aria-label="' + (p.status === 'Active' ? 'Nonaktifkan ' : 'Aktifkan ') + esc(p.nama) + '">' + UI.icon('power', 16) + '</button>';
  }
  function visibleProducts() {
    var q = P.q.toLowerCase();
    return P.list.filter(function (p) {
      return (!P.tipe || p.tipe_penjualan === P.tipe) && (!P.st || p.status === P.st) && (!P.low || (p.tipe_penjualan === 'Ready Stock' && p.stok <= 5)) &&
        (!q || (p.nama + ' ' + p.sku + ' ' + p.kategori).toLowerCase().indexOf(q) > -1);
    });
  }
  function channels(p) {
    return (p.tampil_ecommerce ? UI.chip('Web', 'info') : '') + ' ' + (p.tampil_pos ? UI.chip('POS', 'butter') : '');
  }
  function paintProducts(el) {
    var list = visibleProducts();
    $('[data-count]', el).textContent = UI.num(list.length) + ' dari ' + UI.num(P.list.length) + ' produk';
    var none = !list.length;
    $('[data-empty]', el).hidden = !none; $('[data-tablewrap]', el).hidden = none; $('[data-cards]', el).hidden = none;
    if (none) $('[data-empty]', el).innerHTML = UI.empty({ icon: 'package', title: P.list.length ? 'Tidak ada yang cocok' : 'Belum ada produk', text: P.list.length ? 'Ubah kata kunci atau filter.' : 'Klik “Produk baru” untuk menambahkan produk pertama.' });
    $('[data-rows]', el).innerHTML = list.map(function (p) {
      return '<tr><td><div class="flex items-center gap-3 min-w-0">' + thumb(p, 44) + '<div class="min-w-0"><div class="font-semibold truncate">' + esc(p.nama) + '</div><div class="text-xs text-ink-2 font-mono">' + esc(p.sku) + ' · ' + esc(p.kategori) + '</div></div></div></td>' +
        '<td class="tnum whitespace-nowrap">' + UI.rp(p.harga) + '</td><td>' + stokChip(p) + '</td>' +
        '<td>' + (p.tipe_penjualan === 'Pre-Order' ? UI.chip('Pre-Order · H-' + p.po_lead_days, 'apricot') : UI.chip('Ready Stock', 'neutral')) + '</td><td class="whitespace-nowrap hidden 2xl:table-cell">' + channels(p) + '</td>' +
        '<td>' + UI.statusChip(p.status) + '</td><td class="text-right whitespace-nowrap">' + rowActions(p) + '</td></tr>';
    }).join('');
    $('[data-cards]', el).innerHTML = list.map(function (p) {
      return '<div class="card p-4"><div class="flex gap-3">' + thumb(p, 56) + '<div class="min-w-0 flex-1"><div class="flex items-start justify-between gap-2"><div class="font-semibold leading-snug">' + esc(p.nama) + '</div>' + UI.statusChip(p.status) + '</div>' +
        '<div class="text-xs text-ink-2 font-mono">' + esc(p.sku) + ' · ' + esc(p.kategori) + '</div><div class="flex items-center gap-2 mt-1"><span class="font-semibold tnum">' + UI.rp(p.harga) + '</span>' + stokChip(p) + '</div></div></div>' +
        '<div class="flex flex-wrap items-center gap-1.5 mt-3">' + (p.tipe_penjualan === 'Pre-Order' ? UI.chip('Pre-Order · H-' + p.po_lead_days, 'apricot') : UI.chip('Ready Stock', 'neutral')) + channels(p) + '</div>' +
        '<div class="flex gap-1 mt-2 -mb-1 -ml-2">' + rowActions(p) + '</div></div>';
    }).join('');
  }
  function setProducts(el, d) {
    P.list = d.products || []; P.cats = d.categories || [];
    var dl = $('#pr-cats', el); if (dl) dl.innerHTML = P.cats.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');
    paintProducts(el);
  }
  function persistProducts() { App.Store.uset('c:productsAdmin', { t: Date.now(), h: App.hashStr(JSON.stringify({ products: P.list, categories: P.cats })), data: { products: P.list, categories: P.cats } }); }
  function upsertLocal(p) {
    var i = P.list.findIndex(function (x) { return x.sku === p.sku; });
    if (i > -1) P.list[i] = p; else P.list.unshift(p);
    var seen = {}; P.cats = []; P.list.forEach(function (x) { if (x.kategori && !seen[x.kategori]) { seen[x.kategori] = 1; P.cats.push(x.kategori); } });
    persistProducts(); App.invalidate('store:catalog');
  }

  function productForm(el, p) {
    var edit = !!p; p = p || { tipe_penjualan: 'Ready Stock', tampil_ecommerce: true, tampil_pos: true, status: 'Active', po_lead_days: 3, points_value: 0, harga: '', stok: 0 };
    var m = UI.modal({
      title: edit ? 'Ubah produk' : 'Produk baru', wide: true,
      body: '<form novalidate data-pf class="grid gap-4">' +
        '<div class="grid sm:grid-cols-[1fr_auto] gap-4">' +
        '<div class="grid gap-4">' + UI.field({ id: 'pr-nama', label: 'Nama produk', value: p.nama, required: true, maxlength: 80 }) +
        '<div class="grid sm:grid-cols-2 gap-4">' + UI.field({ id: 'pr-sku', label: 'SKU', value: p.sku || '', readonly: edit, maxlength: 24, placeholder: 'Kosongkan = otomatis', hint: edit ? 'SKU tidak dapat diubah.' : 'Huruf besar, angka, “-” atau “_”.' }) +
        '<div><label class="label" for="pr-kat">Kategori</label><input class="input" id="pr-kat" list="pr-cats" maxlength="40" value="' + esc(p.kategori || '') + '" placeholder="mis. Kopi"><datalist id="pr-cats">' + P.cats.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist></div></div></div>' +
        '<div class="grid gap-2 justify-items-center content-start"><div class="rounded-lg overflow-hidden bg-tint grid place-items-center text-primary/40 w-28 h-28" data-prev>' + (p.gambar_url ? '<img src="' + esc(p.gambar_url) + '" alt="" class="content-img w-full h-full object-cover" referrerpolicy="no-referrer">' : UI.icon('image', 36)) + '</div>' +
        '<input type="file" id="pr-img" accept="image/png,image/jpeg,image/webp" class="sr-only"><label for="pr-img" class="btn btn-sm btn-outline cursor-pointer">' + UI.icon('camera', 16) + (p.gambar_url ? 'Ganti foto' : 'Unggah foto') + '</label></div></div>' +
        '<div><label class="label" for="pr-desk">Deskripsi</label><textarea class="input" id="pr-desk" rows="2" maxlength="600">' + esc(p.deskripsi || '') + '</textarea></div>' +
        '<div class="grid sm:grid-cols-3 gap-4">' + UI.field({ id: 'pr-harga', label: 'Harga (Rp)', type: 'number', value: p.harga, required: true, inputmode: 'numeric', min: 0, max: 100000000 }) +
        UI.field({ id: 'pr-poin', label: 'Nilai poin / unit', type: 'number', value: p.points_value, inputmode: 'numeric', min: 0, hint: 'Poin per 1 unit terjual.' }) +
        '<div data-stok-wrap>' + (edit ? '<div class="label">Stok</div><div class="min-h-11 flex items-center">' + stokChip(p) + '</div><div class="hint">Ubah stok lewat tombol Atur stok.</div>' : UI.field({ id: 'pr-stok', label: 'Stok awal', type: 'number', value: p.stok, inputmode: 'numeric', min: 0 })) + '</div></div>' +
        '<div><div class="label">Jenis penjualan</div><div class="grid grid-cols-2 gap-2" role="radiogroup">' +
        ['Ready Stock', 'Pre-Order'].map(function (t) { return '<label class="radio-card"><input type="radio" name="pr-tipe" value="' + t + '"' + (p.tipe_penjualan === t ? ' checked' : '') + (edit ? ' disabled' : '') + '><span class="rc-body"><span class="min-w-0"><span class="block font-semibold text-sm">' + t + '</span><span class="block text-xs text-ink-2">' + (t === 'Ready Stock' ? 'Dijual dari stok' : 'Dipesan dulu, butuh persiapan') + '</span></span></span></label>'; }).join('') + '</div>' +
        (edit ? '<div class="hint">Jenis penjualan tidak diubah setelah dibuat agar riwayat pesanan tetap benar.</div>' : '') + '</div>' +
        '<div data-lead-wrap>' + UI.field({ id: 'pr-lead', label: 'Persiapan Pre-Order (hari)', type: 'number', value: p.po_lead_days || 3, inputmode: 'numeric', min: 1, max: 60, cls: 'max-w-[14rem]', hint: 'Tanggal paling cepat yang bisa dipilih pelanggan = hari ini + angka ini.' }) + '</div>' +
        '<div class="divide-y divider">' + UI.switchRow({ id: 'pr-web', label: 'Tampil di e-commerce', checked: !!p.tampil_ecommerce }) +
        '<div data-pos-wrap>' + UI.switchRow({ id: 'pr-pos', label: 'Tampil di POS (kasir)', hint: 'Pre-Order hanya dijual lewat e-commerce.', checked: !!p.tampil_pos }) + '</div>' +
        UI.switchRow({ id: 'pr-aktif', label: 'Produk aktif', hint: 'Nonaktif = hilang dari semua kanal penjualan.', checked: p.status !== 'Inactive' }) + '</div>' +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button>' +
        '<button type="submit" class="btn btn-primary">' + (edit ? 'Simpan' : 'Buat produk') + '</button></div></form>'
    });
    var form = $('[data-pf]', m.el), file = null;
    function tipe() { var r = $('input[name="pr-tipe"]:checked', form); return r ? r.value : 'Ready Stock'; }
    function sync() {
      var po = tipe() === 'Pre-Order';
      $('[data-lead-wrap]', form).hidden = !po; $('[data-pos-wrap]', form).hidden = po;
      var sw = $('[data-stok-wrap]', form); if (sw && !edit) sw.hidden = po;
    }
    sync(); form.addEventListener('change', function (e) { if (e.target.name === 'pr-tipe') sync(); });
    $('#pr-img', form).addEventListener('change', function (e) {
      file = e.target.files[0] || null; if (!file) return;
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { UI.toast('Format harus PNG, JPG, atau WebP.', 'err'); file = null; e.target.value = ''; return; }
      $('[data-prev]', form).innerHTML = '<img src="' + URL.createObjectURL(file) + '" alt="" class="w-full h-full object-cover">';
    });
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var po = tipe() === 'Pre-Order', first = null;
      function bad(id, t) { UI.fieldError(form, id, t); if (!first) first = id; }
      var nama = $('#pr-nama', form).value.trim(), hargaRaw = $('#pr-harga', form).value.trim(), harga = Number(hargaRaw), poin = Number($('#pr-poin', form).value || 0);
      if (nama.length < 2) bad('pr-nama', 'Nama minimal 2 karakter.');
      if (hargaRaw === '') bad('pr-harga', 'Harga wajib diisi.');
      else if (!Number.isInteger(harga) || harga < 0) bad('pr-harga', 'Harga harus bilangan bulat ≥ 0.');
      if (!Number.isInteger(poin) || poin < 0) bad('pr-poin', 'Nilai poin harus bilangan bulat ≥ 0.');
      var lead = Number($('#pr-lead', form).value);
      if (po && (!Number.isInteger(lead) || lead < 1 || lead > 60)) bad('pr-lead', 'Isi 1–60 hari.');
      var stok = 0; if (!edit && !po) { stok = Number($('#pr-stok', form).value || 0); if (!Number.isInteger(stok) || stok < 0) bad('pr-stok', 'Stok harus bilangan bulat ≥ 0.'); }
      if (first) return $('#' + first, form).focus();
      var data = {
        nama: nama, kategori: $('#pr-kat', form).value.trim(), deskripsi: $('#pr-desk', form).value.trim(), harga: harga, points_value: poin,
        tipe_penjualan: p.tipe_penjualan === 'Pre-Order' && edit ? 'Pre-Order' : (edit ? p.tipe_penjualan : tipe()), po_lead_days: po ? lead : 0,
        tampil_ecommerce: $('#pr-web', form).checked, tampil_pos: po ? false : $('#pr-pos', form).checked, status: $('#pr-aktif', form).checked ? 'Active' : 'Inactive'
      };
      if (edit) data.sku = p.sku; else { var sku = $('#pr-sku', form).value.trim().toUpperCase(); if (sku) { data.sku = sku; data.is_new = true; } data.stok = stok; }
      var btn = $('button[type=submit]', form); UI.busyBtn(btn, true, 'Menyimpan…');
      var res = await App.api('productSave', data);
      if (!res.success) { UI.busyBtn(btn, false); return UI.formError(form, res.message); }
      var saved = res.data.product;
      if (file) {
        try {
          var up = await App.api('productImage', { sku: saved.sku, data: await App.compressImage(file, 900, 0.85) });
          if (up.success) saved = up.data.product; else UI.toast('Produk tersimpan, tetapi foto gagal: ' + up.message, 'warn');
        } catch (err) { UI.toast('Produk tersimpan, tetapi foto gagal: ' + err.message, 'warn'); }
      }
      UI.busyBtn(btn, false); upsertLocal(saved); paintProducts(el); m.close();
      UI.toast(edit ? 'Produk diperbarui.' : 'Produk dibuat.', 'ok');
    });
  }

  function stockModal(el, p) {
    var m = UI.modal({
      title: 'Atur stok · ' + p.nama,
      body: '<form novalidate data-sf class="grid gap-4"><div class="flex items-baseline justify-between"><span class="text-sm text-ink-2">Stok saat ini</span><span class="font-heading text-3xl font-semibold tnum" data-cur>' + UI.num(p.stok) + '</span></div>' +
        '<div class="grid grid-cols-2 gap-2" role="radiogroup"><label class="radio-card"><input type="radio" name="sk-mode" value="add" checked><span class="rc-body"><span class="min-w-0"><span class="block font-semibold text-sm">Tambah / kurangi</span><span class="block text-xs text-ink-2">Isi angka negatif untuk mengurangi</span></span></span></label>' +
        '<label class="radio-card"><input type="radio" name="sk-mode" value="set"><span class="rc-body"><span class="min-w-0"><span class="block font-semibold text-sm">Set jumlah</span><span class="block text-xs text-ink-2">Hasil stok opname</span></span></span></label></div>' +
        UI.field({ id: 'sk-qty', label: 'Jumlah', type: 'number', required: true, inputmode: 'numeric', value: '' }) +
        UI.field({ id: 'sk-alasan', label: 'Alasan', required: true, maxlength: 80, placeholder: 'mis. Restock dari pemasok / Stok opname / Rusak', value: '' }) +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Tutup</button><button type="submit" class="btn btn-primary">Simpan stok</button></div></form>' +
        '<div class="mt-5 border-t divider pt-4"><h3 class="font-heading text-lg font-semibold mb-2">Riwayat terakhir</h3><div data-log class="text-sm">' + UI.skel(3) + '</div></div>'
    });
    var form = $('[data-sf]', m.el), box = $('[data-log]', m.el);
    function paintLog(list) {
      box.innerHTML = list.length ? '<ul class="grid gap-2">' + list.slice(0, 8).map(function (l) {
        return '<li class="flex items-start justify-between gap-3"><div class="min-w-0"><div class="truncate">' + esc(l.alasan) + (l.ref ? ' <span class="text-xs text-ink-2 font-mono">' + esc(l.ref) + '</span>' : '') + '</div><div class="text-xs text-ink-2">' + UI.fmtDate(l.ts, true) + ' · ' + esc(l.aktor) + '</div></div>' +
          '<div class="text-right shrink-0"><div class="font-semibold tnum ' + (l.delta < 0 ? 'text-err' : 'text-ok') + '">' + (l.delta > 0 ? '+' : '') + l.delta + '</div><div class="text-xs text-ink-2 tnum">→ ' + l.stok_sesudah + '</div></div></li>';
      }).join('') + '</ul>' : '<div class="text-ink-2">Belum ada riwayat.</div>';
    }
    function loadLog() { App.api('stockLog', { sku: p.sku }, { silent: true }).then(function (r) { if (r.success) paintLog(r.data.list); else box.textContent = r.message; }); }
    loadLog();
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var mode = $('input[name="sk-mode"]:checked', form).value, raw = $('#sk-qty', form).value, qty = Number(raw), alasan = $('#sk-alasan', form).value.trim();
      if (raw === '' || !Number.isInteger(qty)) return UI.fieldError(form, 'sk-qty', 'Isi bilangan bulat.');
      if (mode === 'set' && qty < 0) return UI.fieldError(form, 'sk-qty', 'Jumlah tidak boleh negatif.');
      if (alasan.length < 3) return UI.fieldError(form, 'sk-alasan', 'Isi alasan (minimal 3 huruf).');
      var btn = $('button[type=submit]', form); UI.busyBtn(btn, true, 'Menyimpan…');
      var res = await App.api('stockAdjust', { sku: p.sku, mode: mode, qty: qty, alasan: alasan });
      UI.busyBtn(btn, false);
      if (!res.success) return UI.formError(form, res.message);
      p.stok = res.data.stok; $('[data-cur]', m.el).textContent = UI.num(p.stok);
      var row = P.list.find(function (x) { return x.sku === p.sku; }); if (row) row.stok = p.stok;
      persistProducts(); App.invalidate('store:catalog'); paintProducts(el);
      $('#sk-qty', form).value = ''; $('#sk-alasan', form).value = ''; loadLog(); UI.toast('Stok diperbarui.', 'ok');
    });
  }

  async function toggleProduct(el, p) {
    var off = p.status === 'Active';
    if (off && !await UI.confirm({ title: 'Nonaktifkan produk?', message: p.nama + ' akan hilang dari toko dan kasir. Riwayat pesanan tidak berubah.', okText: 'Nonaktifkan', danger: true })) return;
    var prev = p.status; p.status = off ? 'Inactive' : 'Active'; paintProducts(el);
    var res = await App.api('productSave', { sku: p.sku, nama: p.nama, kategori: p.kategori, deskripsi: p.deskripsi, harga: p.harga, points_value: p.points_value, tipe_penjualan: p.tipe_penjualan, po_lead_days: p.po_lead_days, tampil_ecommerce: p.tampil_ecommerce, tampil_pos: p.tampil_pos, status: p.status });
    if (!res.success) { p.status = prev; paintProducts(el); return UI.toast(res.message, 'err'); }
    upsertLocal(res.data.product); UI.toast(off ? 'Produk dinonaktifkan.' : 'Produk diaktifkan.', 'ok');
  }

  Router.register('admin/products', {
    access: ['admin'], layout: 'admin', title: 'Produk & Stok',
    template: function () {
      return '<div class="max-w-6xl grid gap-4"><div class="flex flex-wrap items-end justify-between gap-3"><div><h1 class="font-heading text-2xl sm:text-3xl font-semibold">Produk &amp; Stok</h1><p class="text-sm text-ink-2" data-count aria-live="polite">&nbsp;</p></div>' +
        '<button type="button" class="btn btn-primary" data-new>' + UI.icon('plus', 18) + 'Produk baru</button></div>' +
        '<div class="card p-3 grid sm:grid-cols-[1fr_auto_auto_auto] gap-2 items-center"><div class="relative"><span class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-2 pointer-events-none">' + UI.icon('search', 18) + '</span><input type="search" class="input pl-10" placeholder="Cari nama, SKU, kategori…" aria-label="Cari produk" data-q maxlength="60"></div>' +
        '<select class="select" aria-label="Jenis penjualan" data-f="tipe"><option value="">Semua jenis</option><option>Ready Stock</option><option>Pre-Order</option></select>' +
        '<select class="select" aria-label="Status" data-f="st"><option value="">Semua status</option><option value="Active">Aktif</option><option value="Inactive">Nonaktif</option></select>' +
        '<label class="flex items-center gap-2 text-sm font-semibold min-h-11 px-2 cursor-pointer"><input type="checkbox" data-low class="accent-[var(--primary)] w-4 h-4">Stok menipis</label></div>' +
        '<div class="card overflow-hidden hidden md:block" data-tablewrap hidden><div class="overflow-x-auto"><table class="tbl"><thead><tr><th>Produk</th><th>Harga</th><th>Stok</th><th>Jenis</th><th class="hidden 2xl:table-cell">Kanal</th><th>Status</th><th class="text-right">Aksi</th></tr></thead><tbody data-rows></tbody></table></div></div>' +
        '<div class="grid gap-3 md:hidden" data-cards hidden></div><div class="card" data-empty hidden></div></div>';
    },
    init: function (el) {
      P = { list: [], cats: [], q: '', tipe: '', st: '', low: false };
      el.addEventListener('click', function (e) {
        if (e.target.closest('[data-new]')) return productForm(el, null);
        var b = e.target.closest('[data-act]'); if (!b) return;
        var p = P.list.find(function (x) { return x.sku === b.dataset.sku; }); if (!p) return;
        if (b.dataset.act === 'edit') productForm(el, p); else if (b.dataset.act === 'stock') stockModal(el, p); else toggleProduct(el, p);
      });
      $('[data-q]', el).addEventListener('input', App.debounce(function (e) { P.q = e.target.value.trim(); paintProducts(el); }, 200));
      $$('[data-f]', el).forEach(function (s) { s.addEventListener('change', function () { P[s.dataset.f] = s.value; paintProducts(el); }); });
      $('[data-low]', el).addEventListener('change', function (e) { P.low = e.target.checked; paintProducts(el); });
    },
    show: function (el) {
      if (!P.list.length) $('[data-empty]', el).hidden = false, $('[data-empty]', el).innerHTML = UI.loading('Memuat produk…');
      App.swr('productsAdmin', 'productsAdmin', {}, function (d) { setProducts(el, d); }, {
        fresh: 15000, onError: function (r) { $('[data-empty]', el).innerHTML = UI.empty({ icon: 'alert', title: 'Gagal memuat produk', text: r.message }); }
      });
    }
  });
})();
