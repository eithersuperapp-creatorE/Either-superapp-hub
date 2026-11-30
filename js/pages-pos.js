/**
 * pages-pos.js — Kasir (POS), Pesanan Online untuk kasir (Pindah Kanal), dan Riwayat Kasir.
 *
 * Aturan (harga, stok, poin, hak akses, kelayakan pindah kanal) diputuskan SERVER. Layar ini
 * hanya menampilkan perkiraan (total/poin) dan meneruskan perintah. Keranjang disimpan di perangkat
 * kasir (per akun) dan belum memesan stok sampai transaksi selesai atau dipindahkan.
 *
 * Tata letak: desktop = dua panel (katalog kiri, keranjang+bayar kanan); mobile = tab Katalog/Keranjang
 * dengan tombol Bayar menempel di bawah.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state, Store = App.Store;
  var $ = UI.$, $$ = UI.$$;

  var P = {
    products: [], map: {}, cats: [], methods: [], points: { enabled: true, guest: 0, member: 1, community: 2 }, footer: '',
    cart: {}, member: null, guestOk: false, online: null, cat: '', q: '', method: '', tab: 'catalog', el: null, loaded: false, busy: false
  };

  function isCash(m) { return String(m).toLowerCase() === 'cash'; }
  function brand() { var s = S.settings || {}; return s.brand_name || s.app_name || 'Either'; }

  /** Menu kecil antar halaman kasir. */
  function posNav(active) {
    var items = [['pos', 'Kasir', 'cart'], ['pos/online', 'Pesanan Online', 'receipt'], ['pos/history', 'Riwayat', 'list']];
    if (S.user && S.user.role === 'owner') items = [items[2]];
    return '<nav class="flex gap-1.5 overflow-x-auto" aria-label="Menu kasir">' + items.map(function (i) {
      return '<a href="#/' + i[0] + '" class="qpill" aria-pressed="' + (i[0] === active) + '">' + UI.icon(i[2], 16) + esc(i[1]) + '</a>';
    }).join('') + '</nav>';
  }

  // ============================================================
  // KERANJANG (state)
  // ============================================================
  function saveCart() { Store.uset('pos_cart', P.cart); }
  function lines() {
    if (P.online) return P.online.items.map(function (i) { return { sku: i.sku, nama: i.nama, harga: i.harga, qty: i.qty, subtotal: i.subtotal, pv: i.points_value, stok: 0 }; });
    var out = [];
    Object.keys(P.cart).forEach(function (sku) {
      var p = P.map[sku]; if (!p) return;
      out.push({ sku: sku, nama: p.nama, harga: p.harga, qty: P.cart[sku], subtotal: p.harga * P.cart[sku], pv: p.points_value, stok: p.stok });
    });
    return out;
  }
  function totals() {
    var ls = lines(), t = { total: 0, qty: 0, base: 0 };
    ls.forEach(function (l) { t.total += l.subtotal; t.qty += l.qty; t.base += l.qty * (l.pv || 0); });
    t.paid = P.online ? P.online.order.paid : 0;
    t.remaining = Math.max(0, t.total - t.paid);
    var lvl = P.member ? P.member.level : 'Guest';
    var mult = lvl === 'Community' ? P.points.community : lvl === 'Member' ? P.points.member : P.points.guest;
    t.mult = mult;
    t.points = P.points.enabled && P.member ? Math.floor(t.base * mult + 1e-9) : 0;
    return t;
  }
  function add(sku, n) {
    var p = P.map[sku]; if (!p || P.online) return;
    var cur = P.cart[sku] || 0, next = cur + (n || 1);
    if (next <= 0) { delete P.cart[sku]; }
    else if (next > p.stok) { UI.toast('Stok ' + p.nama + ' hanya ' + UI.num(p.stok) + '.', 'warn'); if (!cur) return; next = p.stok; P.cart[sku] = next; }
    else P.cart[sku] = next;
    saveCart(); paintCart(); paintCatalog();
  }

  // ============================================================
  // TAMPILAN KASIR
  // ============================================================
  function template() {
    return '<div class="grid gap-3 pos-grid lg:h-[calc(100dvh-4rem)] pt-12 lg:pt-0 pb-20 lg:pb-0" data-pos>' +
      // ---- panel katalog
      '<section data-pane="catalog" class="flex flex-col min-h-0 gap-3" aria-label="Katalog produk">' +
      '<div class="flex flex-wrap items-center gap-2" data-posnav></div>' +
      '<div class="relative"><span class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-2 pointer-events-none">' + UI.icon('search', 18) + '</span>' +
      '<input class="input pl-10 !min-h-12" type="search" id="pos-q" placeholder="Cari produk…" aria-label="Cari produk" autocomplete="off"></div>' +
      '<div class="flex gap-1.5 overflow-x-auto pb-1" data-cats></div>' +
      '<div class="lg:flex-1 lg:overflow-y-auto lg:pr-1 min-h-0" data-grid-wrap><div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5" data-grid></div><div data-empty></div></div></section>' +
      // ---- panel keranjang
      '<aside data-pane="cart" class="max-lg:hidden flex flex-col min-h-0 card overflow-hidden" aria-label="Keranjang dan pembayaran">' +
      '<div class="px-4 pt-3 pb-2 flex items-center justify-between gap-2 border-b divider"><h2 class="font-heading text-lg font-semibold">Keranjang</h2><button type="button" class="btn btn-sm btn-ghost text-err" data-clear>' + UI.icon('trash', 16) + 'Kosongkan</button></div>' +
      '<div class="px-4 py-3 border-b divider grid gap-2" data-member></div>' +
      '<div class="flex-1 overflow-y-auto px-4 py-2 min-h-[8rem]" data-lines></div>' +
      '<div class="border-t divider px-4 py-3 grid gap-3 pos-paybox" data-pay></div></aside>' +
      // ---- mobile: tab + bar bayar
      '<div class="lg:hidden fixed top-14 inset-x-0 z-20 bg-base/95 backdrop-blur border-b divider px-3 py-2 flex gap-2" data-tabs>' +
      '<button type="button" class="qpill grow justify-center" data-tab="catalog" aria-pressed="true">' + UI.icon('store', 16) + 'Katalog</button>' +
      '<button type="button" class="qpill grow justify-center" data-tab="cart" aria-pressed="false">' + UI.icon('cart', 16) + 'Keranjang<span class="qn" data-tab-n>0</span></button></div>' +
      '<div class="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t divider px-3 py-2.5 flex items-center gap-3" style="padding-bottom:max(.625rem,env(safe-area-inset-bottom))" data-bar>' +
      '<div class="min-w-0 grow"><div class="text-xs text-ink-2" data-bar-n>0 item</div><div class="font-heading text-xl font-semibold tnum" data-bar-total>Rp 0</div></div>' +
      '<button type="button" class="btn btn-primary !min-h-12 px-6" data-bar-pay>Bayar</button></div></div>';
  }

  function tile(p) {
    var inCart = P.cart[p.sku] || 0, out = p.stok <= 0;
    var img = p.gambar_url ? '<img src="' + esc(p.gambar_url) + '" alt="" loading="lazy" decoding="async" class="content-img w-full h-full object-cover" referrerpolicy="no-referrer">' : '<div class="w-full h-full grid place-items-center text-primary/40">' + UI.icon('coffee', 34) + '</div>';
    return '<button type="button" class="card text-left overflow-hidden flex flex-col active:scale-[.98] transition-transform disabled:opacity-45 disabled:active:scale-100 relative" data-add="' + esc(p.sku) + '"' + (out || P.online ? ' disabled' : '') + ' aria-label="Tambah ' + esc(p.nama) + '">' +
      '<div class="aspect-[4/3] bg-tint overflow-hidden">' + img + '</div>' +
      '<div class="p-2.5 grid gap-1"><div class="font-semibold text-sm leading-snug line-clamp-2 min-h-[2.5em]">' + esc(p.nama) + '</div>' +
      '<div class="flex items-center justify-between gap-x-2 gap-y-0.5 flex-wrap"><span class="font-heading font-semibold tnum">' + UI.rp(p.harga) + '</span>' +
      (out ? UI.chip('Habis', 'err') : '<span class="text-xs ' + (p.stok <= 5 ? 'text-warn font-semibold' : 'text-ink-2') + ' tnum">Stok ' + UI.num(p.stok) + '</span>') + '</div>' +
      (P.points.enabled && p.points_value ? '<div class="text-[11px] text-ink-2 flex items-center gap-1">' + UI.icon('star', 11, 'text-primary') + p.points_value + ' poin</div>' : '') + '</div>' +
      (inCart ? '<span class="absolute top-2 right-2 min-w-7 h-7 px-1.5 rounded-full bg-primary text-on-primary text-xs font-bold grid place-items-center tnum shadow">' + inCart + '</span>' : '') + '</button>';
  }

  function paintCatalog() {
    var el = P.el; if (!el) return;
    var q = P.q.trim().toLowerCase();
    var list = P.products.filter(function (p) { return (!P.cat || p.kategori === P.cat) && (!q || (p.nama + ' ' + p.sku + ' ' + p.kategori).toLowerCase().indexOf(q) > -1); });
    $('[data-cats]', el).innerHTML = [''].concat(P.cats).map(function (c) {
      return '<button type="button" class="qpill shrink-0" data-cat="' + esc(c) + '" aria-pressed="' + (P.cat === c) + '">' + esc(c || 'Semua') + '</button>';
    }).join('');
    $('[data-grid]', el).innerHTML = list.map(tile).join('');
    $('[data-empty]', el).innerHTML = list.length ? '' : UI.empty({ icon: 'package', title: P.products.length ? 'Produk tidak ditemukan' : 'Belum ada produk untuk kasir', text: P.products.length ? 'Coba kata kunci lain.' : 'Admin perlu mencentang "Tampil di POS" pada produk Ready Stock.' });
  }

  function memberHtml() {
    if (P.online) {
      var o = P.online.order, m = P.online.member;
      return '<div class="note note-info">' + UI.icon('receipt', 18, 'shrink-0 mt-0.5') + '<div class="text-sm min-w-0"><div class="font-semibold">Pesanan online <span class="font-mono tnum">' + esc(o.order_no) + '</span></div><div class="truncate">' + esc(o.nama) + ' · ' + esc(o.wa_pelanggan) + '</div>' +
        '<div class="text-xs mt-0.5">' + (o.remaining > 0 ? 'Sudah dibayar ' + UI.rp(o.paid) + ' · sisa ' + UI.rp(o.remaining) : 'Sudah lunas — tidak perlu bayar lagi') + '</div></div></div>' +
        (m ? '<div class="flex items-center justify-between gap-2 text-sm"><span class="flex items-center gap-1.5 min-w-0">' + UI.icon('idCard', 16, 'text-primary shrink-0') + '<b class="truncate">' + esc(m.nama) + '</b>' + UI.chip(m.level, m.level === 'Community' ? 'apricot' : 'butter') + '</span></div>' : '<div class="text-sm text-ink-2">Pelanggan Guest</div>') +
        '<button type="button" class="btn btn-sm btn-outline" data-online-exit>' + UI.icon('x', 16) + 'Batal proses di POS</button>';
    }
    if (P.member) {
      var mm = P.member;
      return '<div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="flex items-center gap-1.5 flex-wrap"><b class="truncate">' + esc(mm.nama) + '</b>' + UI.chip(mm.level, mm.level === 'Community' ? 'apricot' : 'butter', 'star') + '</div>' +
        '<div class="text-xs text-ink-2 font-mono tnum">' + esc(mm.member_id) + (P.points.enabled ? ' · saldo ' + UI.num(mm.balance) + ' poin' : '') + '</div></div>' +
        '<button type="button" class="btn btn-sm btn-ghost btn-icon" data-member-clear aria-label="Lepas Member">' + UI.icon('x', 16) + '</button></div>';
    }
    return '<div class="text-sm font-semibold">Apakah pelanggan memiliki Member?</div>' +
      '<form class="flex gap-2" data-scan-form novalidate><div class="relative grow"><span class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-2 pointer-events-none">' + UI.icon('barcode', 18) + '</span>' +
      '<input class="input pl-10 font-mono" id="pos-scan" placeholder="Scan / ketik MBR-…" aria-label="Scan barcode Member" autocomplete="off" autocapitalize="characters" spellcheck="false"></div>' +
      '<button type="submit" class="btn btn-primary">Cek</button></form>' +
      '<div class="flex items-center justify-between text-xs text-ink-2"><span>' + (P.guestOk ? 'Lanjut sebagai Guest.' : 'Scan gagal / tidak punya? Lanjut sebagai Guest.') + '</span>' + (P.guestOk ? '' : '<button type="button" class="font-semibold text-primary underline" data-guest>Guest</button>') + '</div>';
  }

  function paintMember() {
    var box = $('[data-member]', P.el); if (!box) return;
    var hadFocus = document.activeElement && document.activeElement.id === 'pos-scan';
    box.innerHTML = memberHtml();
    if (hadFocus) { var f = $('#pos-scan', box); if (f) f.focus(); }
  }

  function paintCart() {
    var el = P.el; if (!el) return;
    var ls = lines(), t = totals(), none = !ls.length;
    $('[data-lines]', el).innerHTML = none ? UI.empty({ icon: 'cart', title: 'Keranjang kosong', text: 'Ketuk produk di katalog untuk menambahkannya.' }) :
      '<ul class="divide-y divider">' + ls.map(function (l) {
        var ctrl = P.online ? '<span class="tnum font-semibold">×' + l.qty + '</span>' :
          '<div class="flex items-center gap-1"><button type="button" class="btn btn-sm btn-outline btn-icon !min-h-10 !min-w-10" data-dec="' + esc(l.sku) + '" aria-label="Kurangi ' + esc(l.nama) + '">' + UI.icon('minus', 16) + '</button>' +
          '<span class="w-8 text-center font-semibold tnum" aria-live="polite">' + l.qty + '</span>' +
          '<button type="button" class="btn btn-sm btn-outline btn-icon !min-h-10 !min-w-10" data-inc="' + esc(l.sku) + '" aria-label="Tambah ' + esc(l.nama) + '"' + (l.qty >= l.stok ? ' disabled' : '') + '>' + UI.icon('plus', 16) + '</button></div>';
        return '<li class="py-2.5 grid gap-1"><div class="flex items-start justify-between gap-2"><div class="min-w-0 text-sm font-semibold leading-snug">' + esc(l.nama) + '</div><div class="tnum font-semibold text-sm shrink-0">' + UI.rp(l.subtotal) + '</div></div>' +
          '<div class="flex items-center justify-between gap-2"><span class="text-xs text-ink-2 tnum">' + UI.rp(l.harga) + ' / pcs</span>' + ctrl + '</div></li>';
      }).join('') + '</ul>';
    // ringkasan + bayar
    var methodsHtml = '';
    if (t.remaining > 0 || !P.online) {
      methodsHtml = '<div><div class="label !mb-1">Metode pembayaran</div><div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Metode pembayaran">' + P.methods.map(function (m) {
        return '<button type="button" class="qpill" role="radio" aria-checked="' + (P.method === m) + '" aria-pressed="' + (P.method === m) + '" data-method="' + esc(m) + '">' + esc(m) + '</button>';
      }).join('') + '</div></div>';
    }
    $('[data-pay]', el).innerHTML =
      '<dl class="grid gap-1 text-sm"><div class="flex justify-between"><dt class="text-ink-2">' + UI.num(t.qty) + ' item</dt><dd class="tnum">' + UI.rp(t.total) + '</dd></div>' +
      (P.online && t.paid ? '<div class="flex justify-between"><dt class="text-ink-2">Sudah dibayar</dt><dd class="tnum">− ' + UI.rp(t.paid) + '</dd></div>' : '') +
      '<div class="flex justify-between items-baseline pt-1"><dt class="font-semibold">' + (P.online ? 'Tagihan di kasir' : 'Total') + '</dt><dd class="font-heading text-2xl font-semibold tnum">' + UI.rp(t.remaining) + '</dd></div>' +
      (P.points.enabled ? '<div class="flex justify-between text-xs text-ink-2"><dt class="flex items-center gap-1">' + UI.icon('star', 12, 'text-primary') + 'Perkiraan poin' + (P.member ? ' (×' + t.mult + ')' : '') + '</dt><dd class="tnum font-semibold">' + (P.member ? '+' + UI.num(t.points) : 'Guest · 0') + '</dd></div>' : '') + '</dl>' +
      methodsHtml +
      '<button type="button" class="btn btn-primary btn-block !min-h-14 text-lg" data-pay-go' + (none || P.busy ? ' disabled' : '') + '>' + UI.icon('wallet', 20) + (P.online && t.remaining === 0 ? 'Selesaikan di POS' : 'Bayar ' + UI.rp(t.remaining)) + '</button>' +
      (P.online ? '' : '<button type="button" class="btn btn-outline btn-block" data-to-online' + (none ? ' disabled' : '') + '>' + UI.icon('truck', 16) + 'Pindah ke E-commerce</button>');
    // mobile
    $('[data-bar-total]', el).textContent = UI.rp(t.remaining);
    $('[data-bar-n]', el).textContent = UI.num(t.qty) + ' item' + (P.member ? ' · ' + P.member.nama : '');
    $('[data-bar-pay]', el).disabled = none || P.busy;
    $('[data-tab-n]', el).textContent = UI.num(t.qty);
    $('[data-clear]', el).hidden = !!P.online;
    paintMember();
  }

  function setTab(tab) {
    P.tab = tab; var el = P.el; if (!el) return;
    $('[data-pane="catalog"]', el).classList.toggle('max-lg:hidden', tab !== 'catalog');
    $('[data-pane="cart"]', el).classList.toggle('max-lg:hidden', tab !== 'cart');
    $$('[data-tab]', el).forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-tab') === tab)); });
  }

  // ============================================================
  // MEMBER (scan)
  // ============================================================
  async function scanMember(code, btn) {
    code = String(code || '').trim();
    if (!code) return UI.toast('Scan atau ketik ID Member dulu.', 'warn');
    if (btn) UI.busyBtn(btn, true, 'Cek…');
    var res = await App.api('posMember', { code: code }, { silent: true });
    if (btn) UI.busyBtn(btn, false);
    if (!res.success) { UI.toast(res.message + ' Lanjut sebagai Guest bila perlu.', 'warn', 4500); var f = $('#pos-scan', P.el); if (f) { f.select(); } return false; }
    P.member = res.data.member; P.guestOk = false; paintCart();
    UI.toast('Member dikenali: ' + P.member.nama, 'ok');
    return true;
  }

  // ============================================================
  // PEMBAYARAN
  // ============================================================
  function quickCash(total) {
    var steps = [5000, 10000, 20000, 50000, 100000, 200000], out = [total];
    steps.forEach(function (s) { var v = Math.ceil(total / s) * s; if (v > total && out.indexOf(v) < 0 && out.length < 5) out.push(v); });
    return out;
  }

  function askMember() {
    return new Promise(function (resolve) {
      var m = UI.modal({
        title: 'Apakah pelanggan memiliki Member?',
        body: '<p class="text-sm text-ink-2 mb-3">Scan kartu Member agar poin tercatat. Tanpa Member, transaksi dicatat sebagai Guest (tanpa poin).</p>' +
          '<form data-ask novalidate class="flex gap-2"><input class="input font-mono grow" id="ask-scan" placeholder="Scan / ketik MBR-…" aria-label="Scan barcode Member" autocomplete="off" autocapitalize="characters"><button class="btn btn-primary" type="submit">Cek</button></form>' +
          '<div data-ask-err class="mt-2"></div>' +
          '<button type="button" class="btn btn-outline btn-block mt-4" data-guest-go>Tidak, lanjut sebagai Guest</button>', focus: '#ask-scan'
      });
      $('[data-ask]', m.el).addEventListener('submit', async function (e) {
        e.preventDefault();
        var res = await App.api('posMember', { code: $('#ask-scan', m.el).value }, { silent: true });
        if (!res.success) { $('[data-ask-err]', m.el).innerHTML = '<div class="note note-warn" role="alert">' + UI.icon('alert', 18, 'shrink-0 mt-0.5') + '<span>' + esc(res.message) + '</span></div>'; return; }
        P.member = res.data.member; paintCart(); m.close(true);
      });
      $('[data-guest-go]', m.el).addEventListener('click', function () { P.guestOk = true; m.close(true); });
      m.closed.then(function (v) { resolve(!!v); });
    });
  }

  async function payFlow() {
    if (P.busy) return;
    var t = totals(); if (!lines().length) return;
    if (!P.online && !P.member && !P.guestOk) { var go = await askMember(); if (!go) return; t = totals(); }
    var needPay = t.remaining > 0;
    if (needPay && !P.method) return UI.toast('Pilih metode pembayaran.', 'warn');
    var cash = needPay && isCash(P.method);
    var body = '<form data-payform novalidate class="grid gap-4">' +
      '<div class="card-flat p-3 grid gap-1 text-sm"><div class="flex justify-between"><span class="text-ink-2">' + UI.num(t.qty) + ' item' + (P.member ? ' · ' + esc(P.member.nama) : P.online && P.online.member ? ' · ' + esc(P.online.member.nama) : ' · Guest') + '</span><span class="tnum">' + UI.rp(t.total) + '</span></div>' +
      (t.paid ? '<div class="flex justify-between"><span class="text-ink-2">Sudah dibayar</span><span class="tnum">− ' + UI.rp(t.paid) + '</span></div>' : '') +
      '<div class="flex justify-between items-baseline"><b>Tagihan</b><span class="font-heading text-2xl font-semibold tnum">' + UI.rp(t.remaining) + '</span></div>' +
      (needPay ? '<div class="text-xs text-ink-2">Metode: <b>' + esc(P.method) + '</b></div>' : '') + '</div>';
    if (cash) {
      body += '<div><label class="label" for="pay-cash">Uang diterima</label><input class="input !min-h-14 text-xl tnum" id="pay-cash" inputmode="numeric" autocomplete="off" placeholder="0">' +
        '<div class="flex flex-wrap gap-1.5 mt-2">' + quickCash(t.remaining).map(function (v, i) { return '<button type="button" class="qpill" data-quick="' + v + '">' + (i === 0 ? 'Uang pas' : UI.rp(v)) + '</button>'; }).join('') + '</div>' +
        '<div class="flex justify-between items-baseline mt-3 text-sm"><span class="text-ink-2">Kembalian</span><b class="font-heading text-2xl tnum" data-change>Rp&nbsp;0</b></div><div data-err-for="pay-cash"></div></div>';
    } else if (needPay) {
      body += '<label class="flex gap-3 items-start card-flat p-3 cursor-pointer"><input type="checkbox" id="pay-confirm" class="mt-1 w-5 h-5 accent-[var(--primary)]"><span class="text-sm">Saya sudah menerima pembayaran <b>' + esc(P.method) + '</b> sebesar <b>' + UI.rp(t.remaining) + '</b>.</span></label><div data-err-for="pay-confirm"></div>';
    } else {
      body += '<div class="note note-ok">' + UI.icon('check', 18, 'shrink-0 mt-0.5') + '<span>Pesanan sudah lunas. Selesaikan untuk menutup pesanan online ini di POS.</span></div>';
    }
    body += '<div data-pay-err></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary !min-h-12">' + UI.icon('check', 18) + 'Selesaikan transaksi</button></div></form>';
    var m = UI.modal({ title: 'Pembayaran', body: body, focus: cash ? '#pay-cash' : '[type=submit]' });
    var form = $('[data-payform]', m.el), cashEl = $('#pay-cash', m.el);
    function val() { return Number(String(cashEl.value).replace(/\D/g, '')) || 0; }
    function paintChange() { var v = val(); $('[data-change]', m.el).innerHTML = (v >= t.remaining ? UI.rp(v - t.remaining) : '<span class="text-err">Kurang ' + UI.rp(t.remaining - v) + '</span>'); }
    if (cashEl) {
      cashEl.addEventListener('input', function () { var d = String(cashEl.value).replace(/\D/g, ''); cashEl.value = d ? UI.num(Number(d)) : ''; paintChange(); });
      m.el.addEventListener('click', function (e) { var q = e.target.closest('[data-quick]'); if (!q) return; cashEl.value = UI.num(Number(q.getAttribute('data-quick'))); paintChange(); });
      paintChange();
    }
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form); $('[data-pay-err]', m.el).innerHTML = '';
      if (cash && val() < t.remaining) { UI.fieldError(form, 'pay-cash', 'Uang diterima kurang dari tagihan.'); return cashEl.focus(); }
      if (needPay && !cash && !$('#pay-confirm', m.el).checked) { UI.fieldError(form, 'pay-confirm', 'Centang setelah pembayaran benar-benar diterima.'); return; }
      var payload = P.online ? { online_order_no: P.online.order.order_no } : { items: Object.keys(P.cart).map(function (k) { return { sku: k, qty: P.cart[k] }; }), member_code: P.member ? P.member.member_id : '' };
      payload.metode_bayar = needPay ? P.method : '';
      if (cash) payload.diterima = val(); else if (needPay) payload.konfirmasi_bayar = true;
      var btn = $('[type=submit]', form); P.busy = true; UI.busyBtn(btn, true, 'Menyimpan…');
      var res = await App.api('posCheckout', payload);
      P.busy = false; UI.busyBtn(btn, false);
      if (!res.success) { $('[data-pay-err]', m.el).innerHTML = '<div class="note note-err" role="alert">' + UI.icon('alert', 18, 'shrink-0 mt-0.5') + '<span>' + esc(res.message) + '</span></div>'; if (/habis|tersisa|tidak tersedia/i.test(res.message)) loadCatalog(true); return; }
      m.close(true);
      finishSale();
      showReceipt(res.data.receipt, { fresh: true });
    });
  }

  function finishSale() {
    if (P.online) { P.online = null; } else { P.cart = {}; saveCart(); }
    P.member = null; P.guestOk = false; P.tab = 'catalog';
    paintCart(); setTab('catalog'); loadCatalog(true);
  }

  // ============================================================
  // STRUK
  // ============================================================
  function receiptHtml(rc) {
    var s = S.settings || {}, tot = rc.total, rows = rc.items.map(function (i) {
      return '<tr><td class="py-0.5 pr-2">' + esc(i.nama) + '<div class="text-[11px] opacity-70 tnum">' + i.qty + ' × ' + UI.rp(i.harga) + '</div></td><td class="py-0.5 text-right tnum align-top whitespace-nowrap">' + UI.rp(i.subtotal) + '</td></tr>';
    }).join('');
    return '<div class="receipt" data-receipt><div class="text-center grid gap-1 justify-items-center">' + UI.logo(40, 'rounded-md') + '<div class="font-heading font-semibold text-lg">' + esc(brand()) + '</div>' +
      '<div class="text-[11px] opacity-70">' + esc(UI.fmtDate(rc.ts, true)) + '</div></div>' +
      '<div class="rc-rule"></div><dl class="text-xs grid gap-0.5"><div class="flex justify-between gap-2"><dt>No.</dt><dd class="font-mono tnum">' + esc(rc.trx_no) + '</dd></div>' +
      '<div class="flex justify-between gap-2"><dt>Kasir</dt><dd>' + esc(rc.kasir) + '</dd></div>' +
      '<div class="flex justify-between gap-2"><dt>Pelanggan</dt><dd class="text-right">' + (rc.member_id ? esc(rc.nama) + ' · ' + esc(rc.member_id) : (rc.nama ? esc(rc.nama) + ' (Guest)' : 'Guest')) + '</dd></div>' +
      (rc.ref_pesanan_online ? '<div class="flex justify-between gap-2"><dt>Pesanan online</dt><dd class="font-mono tnum">' + esc(rc.ref_pesanan_online) + '</dd></div>' : '') + '</dl>' +
      '<div class="rc-rule"></div><table class="w-full text-xs"><tbody>' + rows + '</tbody></table><div class="rc-rule"></div>' +
      '<dl class="text-sm grid gap-0.5"><div class="flex justify-between font-semibold"><dt>Total</dt><dd class="tnum">' + UI.rp(tot) + '</dd></div>' +
      (rc.sudah_dibayar ? '<div class="flex justify-between text-xs"><dt>Sudah dibayar (online)</dt><dd class="tnum">' + UI.rp(rc.sudah_dibayar) + '</dd></div>' : '') +
      (rc.diterima ? '<div class="flex justify-between text-xs"><dt>' + esc(rc.metode_bayar) + '</dt><dd class="tnum">' + UI.rp(rc.diterima) + '</dd></div>' : '') +
      (rc.kembalian ? '<div class="flex justify-between text-xs"><dt>Kembalian</dt><dd class="tnum">' + UI.rp(rc.kembalian) + '</dd></div>' : '') + '</dl>' +
      (rc.member_id && s.points_system_enabled !== false ? '<div class="rc-rule"></div><div class="text-xs flex justify-between"><span>Poin transaksi ini</span><b class="tnum">+' + UI.num(rc.points_total) + '</b></div><div class="text-xs flex justify-between"><span>Saldo poin</span><b class="tnum">' + UI.num(rc.points_balance) + '</b></div>' : '') +
      '<div class="rc-rule"></div><div class="text-center text-[11px] opacity-80">' + esc(s.pos_receipt_footer || 'Terima kasih sudah berbelanja!') + '</div></div>';
  }

  function printReceipt(rc) {
    var root = $('#print-root'); if (!root) return;
    root.innerHTML = receiptHtml(rc);
    document.body.classList.add('printing-receipt');
    var clean = function () { document.body.classList.remove('printing-receipt'); root.innerHTML = ''; window.removeEventListener('afterprint', clean); };
    window.addEventListener('afterprint', clean);
    window.print();
  }

  function showReceipt(rc, opt) {
    var m = UI.modal({
      title: opt && opt.fresh ? 'Transaksi selesai' : 'Struk ' + rc.trx_no,
      body: (opt && opt.fresh ? '<div class="note note-ok mb-3">' + UI.icon('check', 18, 'shrink-0 mt-0.5') + '<span>' + (rc.kembalian ? 'Kembalian <b>' + UI.rp(rc.kembalian) + '</b>. ' : '') + 'Stok dan poin sudah diperbarui.</span></div>' : '') +
        '<div class="card-flat p-3 max-h-[55vh] overflow-y-auto">' + receiptHtml(rc) + '</div>' +
        '<div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-4"><button type="button" class="btn btn-outline" data-print>' + UI.icon('printer', 16) + 'Cetak struk</button>' +
        '<button type="button" class="btn btn-primary" data-close>' + (opt && opt.fresh ? 'Transaksi baru' : 'Tutup') + '</button></div>', focus: '.btn-primary[data-close]'
    });
    $('[data-print]', m.el).addEventListener('click', function () { printReceipt(rc); });
  }

  // ============================================================
  // PINDAH KANAL — POS → E-commerce
  // ============================================================
  function toOnline() {
    var t = totals(); if (!lines().length) return;
    var guest = !P.member, nonCash = P.methods.filter(function (m) { return !isCash(m); })[0] || P.methods[0];
    var m = UI.modal({
      title: 'Pindah ke E-commerce', wide: true,
      body: '<form data-toform novalidate class="grid gap-3"><div class="note note-info">' + UI.icon('info', 18, 'shrink-0 mt-0.5') + '<span class="text-sm">Keranjang ini (<b>' + UI.rp(t.total) + '</b>) menjadi pesanan online. Stok dipotong sekarang, pelanggan membayar &amp; mengikuti alur pesanan online.</span></div>' +
        (guest ? UI.field({ id: 'to-nama', label: 'Nama pelanggan', required: true, maxlength: 60, autocomplete: 'off' }) : '<div class="text-sm">Pelanggan: <b>' + esc(P.member.nama) + '</b> <span class="font-mono tnum text-xs text-ink-2">' + esc(P.member.member_id) + '</span></div>') +
        UI.field({ id: 'to-wa', label: 'Nomor WhatsApp', required: true, type: 'tel', inputmode: 'tel', value: P.member ? P.member.wa : '', placeholder: '0812xxxxxxxx', autocomplete: 'off' }) +
        '<div class="grid sm:grid-cols-2 gap-3">' + UI.select({ id: 'to-metode', label: 'Pengambilan', value: 'Take Away', options: ['Take Away', 'Delivery'] }) +
        UI.select({ id: 'to-bayar', label: 'Metode pembayaran', value: nonCash, options: P.methods }) + '</div>' +
        '<div data-addr hidden>' + UI.field({ id: 'to-alamat', label: 'Alamat pengiriman', maxlength: 300 }) + '</div>' +
        '<div data-to-err></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">' + UI.icon('truck', 16) + 'Pindahkan</button></div></form>', focus: guest ? '#to-nama' : '#to-wa'
    });
    var form = $('[data-toform]', m.el);
    $('#to-metode', m.el).addEventListener('change', function () { $('[data-addr]', m.el).hidden = this.value !== 'Delivery'; });
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var d = { items: Object.keys(P.cart).map(function (k) { return { sku: k, qty: P.cart[k] }; }), member_code: P.member ? P.member.member_id : '', wa: $('#to-wa', m.el).value.trim(), metode: $('#to-metode', m.el).value, metode_bayar: $('#to-bayar', m.el).value, alamat: $('#to-alamat', m.el).value.trim() };
      if (guest) { d.nama = $('#to-nama', m.el).value.trim(); if (d.nama.length < 2) { UI.fieldError(form, 'to-nama', 'Isi nama pelanggan.'); return $('#to-nama', m.el).focus(); } }
      if (!d.wa) { UI.fieldError(form, 'to-wa', 'Nomor WhatsApp wajib diisi.'); return $('#to-wa', m.el).focus(); }
      if (d.metode === 'Delivery' && d.alamat.length < 10) { UI.fieldError(form, 'to-alamat', 'Alamat minimal 10 karakter.'); return $('#to-alamat', m.el).focus(); }
      var btn = $('[type=submit]', form); UI.busyBtn(btn, true, 'Memindahkan…');
      var res = await App.api('posToEcommerce', d);
      UI.busyBtn(btn, false);
      if (!res.success) { $('[data-to-err]', m.el).innerHTML = '<div class="note note-err" role="alert">' + UI.icon('alert', 18, 'shrink-0 mt-0.5') + '<span>' + esc(res.message) + '</span></div>'; if (/habis|tersisa|tidak tersedia/i.test(res.message)) loadCatalog(true); return; }
      m.close(true);
      var r = res.data;
      P.cart = {}; saveCart(); P.member = null; P.guestOk = false; paintCart(); setTab('catalog'); loadCatalog(true);
      UI.modal({
        title: 'Berhasil dipindahkan',
        body: '<div class="grid gap-3"><div class="note note-ok">' + UI.icon('check', 18, 'shrink-0 mt-0.5') + '<span>Pesanan online <b class="font-mono tnum">' + esc(r.order_no) + '</b> dibuat · ' + UI.rp(r.total) + '.</span></div>' +
          '<p class="text-sm text-ink-2">' + (r.needs_proof ? 'Pelanggan membayar lalu mengunggah bukti lewat menu <b>Lacak</b> (nomor pesanan + nomor WhatsApp), atau staf mencatat pembayaran di menu Pesanan.' : 'Pembayaran tunai dicatat saat serah terima.') + ' Keranjang POS ditutup.</p>' +
          '<button type="button" class="btn btn-primary btn-block" data-close>Selesai</button></div>'
      });
    });
  }

  // ============================================================
  // MUAT KATALOG
  // ============================================================
  function applyCatalog(d) {
    P.products = d.products; P.cats = d.categories; P.methods = d.payment_methods; P.points = d.points; P.footer = d.receipt_footer;
    P.map = {}; d.products.forEach(function (p) { P.map[p.sku] = p; });
    // buang item keranjang yang produknya sudah tidak ada di kasir; sesuaikan dengan stok
    var changed = false;
    Object.keys(P.cart).forEach(function (sku) {
      var p = P.map[sku];
      if (!p || p.stok <= 0) { delete P.cart[sku]; changed = true; }
      else if (P.cart[sku] > p.stok) { P.cart[sku] = p.stok; changed = true; }
    });
    if (changed) { saveCart(); UI.toast('Keranjang disesuaikan dengan stok terbaru.', 'warn'); }
    if (!P.method || P.methods.indexOf(P.method) < 0) P.method = P.methods[0] || '';
    P.loaded = true;
    paintCatalog(); paintCart();
  }
  function loadCatalog(force) {
    var el = P.el;
    if (!P.loaded) $('[data-grid]', el).innerHTML = '<div class="col-span-full">' + UI.loading('Memuat produk…') + '</div>';
    return App.swr('pos:catalog', 'posCatalog', {}, applyCatalog, {
      fresh: force ? 0 : 20000, force: !!force,
      onError: function (r) { $('[data-grid]', el).innerHTML = ''; $('[data-empty]', el).innerHTML = UI.empty({ icon: 'alert', title: 'Gagal memuat produk', text: r.message, html: '<button type="button" class="btn btn-primary" data-reload>Coba lagi</button>' }); }
    });
  }

  async function loadOnline(no) {
    var res = await App.api('posOnlineOrder', { order_no: no });
    if (!res.success) return UI.toast(res.message, 'err', 5000);
    var d = res.data;
    P.online = { order: d.order, items: d.items, member: d.member }; P.member = null; P.guestOk = true;
    if (d.order.remaining > 0 && !P.method) P.method = P.methods[0] || '';
    paintCart(); paintCatalog(); setTab('cart');
    UI.toast('Pesanan ' + no + ' dimuat ke kasir.', 'ok');
  }

  // ============================================================
  // HALAMAN KASIR
  // ============================================================
  Router.register('pos', {
    access: ['cashier', 'admin'], layout: 'admin', title: 'Kasir', template: template,
    init: function (el) {
      P.el = el;
      var search = App.debounce(function () { P.q = $('#pos-q', el).value; paintCatalog(); }, 120);
      el.addEventListener('input', function (e) { if (e.target.id === 'pos-q') search(); });
      el.addEventListener('keydown', function (e) {
        if (e.target.id === 'pos-q' && e.key === 'Enter') {
          var q = P.q.trim().toLowerCase(), hit = P.products.filter(function (p) { return p.sku.toLowerCase() === q || p.nama.toLowerCase() === q; });
          if (!hit.length) { hit = P.products.filter(function (p) { return (p.nama + ' ' + p.sku).toLowerCase().indexOf(q) > -1; }); }
          if (hit.length === 1 && hit[0].stok > 0) { add(hit[0].sku, 1); $('#pos-q', el).value = ''; P.q = ''; paintCatalog(); }
        }
      });
      el.addEventListener('submit', function (e) {
        if (e.target.matches('[data-scan-form]')) { e.preventDefault(); scanMember($('#pos-scan', el).value, $('[type=submit]', e.target)); }
      });
      el.addEventListener('click', function (e) {
        var t = e.target, c;
        if ((c = t.closest('[data-add]'))) return add(c.getAttribute('data-add'), 1);
        if ((c = t.closest('[data-inc]'))) return add(c.getAttribute('data-inc'), 1);
        if ((c = t.closest('[data-dec]'))) return add(c.getAttribute('data-dec'), -1);
        if ((c = t.closest('[data-cat]'))) { P.cat = c.getAttribute('data-cat'); return paintCatalog(); }
        if ((c = t.closest('[data-method]'))) { P.method = c.getAttribute('data-method'); return paintCart(); }
        if ((c = t.closest('[data-tab]'))) return setTab(c.getAttribute('data-tab'));
        if (t.closest('[data-pay-go]') || t.closest('[data-bar-pay]')) return payFlow();
        if (t.closest('[data-to-online]')) return toOnline();
        if (t.closest('[data-guest]')) { P.guestOk = true; return paintMember(); }
        if (t.closest('[data-member-clear]')) { P.member = null; P.guestOk = false; return paintCart(); }
        if (t.closest('[data-online-exit]')) { P.online = null; P.guestOk = false; paintCart(); paintCatalog(); return setTab('catalog'); }
        if (t.closest('[data-reload]')) return loadCatalog(true);
        if (t.closest('[data-clear]')) {
          if (!Object.keys(P.cart).length) return;
          UI.confirm({ title: 'Kosongkan keranjang?', message: 'Semua item di keranjang akan dihapus.', okText: 'Ya, kosongkan', danger: true }).then(function (y) { if (y) { P.cart = {}; saveCart(); P.member = null; P.guestOk = false; paintCart(); paintCatalog(); } });
        }
      });
    },
    show: function (el, params) {
      P.el = el;
      P.cart = Store.uget('pos_cart', {}) || {};
      $('[data-posnav]', el).innerHTML = posNav('pos');
      if (!P.loaded) { paintCart(); }
      setTab(P.tab);
      loadCatalog(false).then(function () { paintCart(); });
      if (params && params.order) { history.replaceState(null, '', '#/pos'); loadOnline(params.order); }
      if (window.matchMedia('(min-width:1024px)').matches) setTimeout(function () { var f = $('#pos-scan', el); if (f && !P.member) f.focus(); }, 80);
    }
  });

  // ============================================================
  // PESANAN ONLINE UNTUK KASIR
  // ============================================================
  var OL = { q: '', list: [] };
  Router.register('pos/online', {
    access: ['cashier', 'admin'], layout: 'admin', title: 'Pesanan Online',
    template: function () {
      return '<div class="grid gap-4 max-w-5xl"><div class="flex flex-wrap items-center gap-2" data-posnav></div>' +
        '<div><h1 class="font-heading text-2xl font-semibold">Pesanan Online</h1><p class="text-sm text-ink-2">Pesanan yang belum dikirim/diterima. Tekan <b>Proses di POS</b> bila pelanggan datang ke stand — isinya masuk ke kasir dan pesanan online ditutup.</p></div>' +
        '<div class="relative"><span class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-2 pointer-events-none">' + UI.icon('search', 18) + '</span><input class="input pl-10 !min-h-12" type="search" id="ol-q" placeholder="Cari nomor pesanan, nama, atau WhatsApp…" aria-label="Cari pesanan online" autocomplete="off"></div>' +
        '<div data-list></div></div>';
    },
    init: function (el) {
      var run = App.debounce(function () { OL.q = $('#ol-q', el).value.trim(); load(el, true); }, 300);
      el.addEventListener('input', function (e) { if (e.target.id === 'ol-q') run(); });
      el.addEventListener('click', function (e) {
        var b = e.target.closest('[data-proc]'); if (b) Router.go('pos?order=' + encodeURIComponent(b.getAttribute('data-proc')));
        if (e.target.closest('[data-reload]')) load(el, true);
      });
    },
    show: function (el) { $('[data-posnav]', el).innerHTML = posNav('pos/online'); load(el, false); }
  });
  function paintOnline(el) {
    var b = $('[data-list]', el);
    if (!OL.list.length) { b.innerHTML = UI.empty({ icon: 'receipt', title: OL.q ? 'Tidak ada pesanan yang cocok' : 'Tidak ada pesanan online yang menunggu', text: OL.q ? 'Periksa nomor pesanan / nama / WhatsApp.' : 'Pesanan baru dari toko online akan muncul di sini.' }); return; }
    b.innerHTML = '<ul class="grid gap-2.5">' + OL.list.map(function (o) {
      return '<li class="card p-4 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center"><div class="min-w-0 grid gap-1">' +
        '<div class="flex flex-wrap items-center gap-x-2 gap-y-1"><span class="font-mono tnum font-semibold text-sm">' + esc(o.order_no) + '</span>' + App.storeUi.statusChip(o.status) + App.storeUi.payChip(o.status_pembayaran) + (o.jenis_pesanan === 'PO' ? UI.chip('PO ' + o.po_tanggal_target, 'apricot') : '') + '</div>' +
        '<div class="text-sm"><b>' + esc(o.nama) + '</b> <span class="text-ink-2">· ' + esc(o.wa_pelanggan) + ' · ' + esc(o.customer_type) + (o.member_id ? ' ' + esc(o.member_id) : '') + '</span></div>' +
        '<div class="text-xs text-ink-2 tnum">' + UI.num(o.qty_total) + ' item · ' + esc(o.metode) + ' · ' + UI.fmtDate(o.ts, true) + '</div></div>' +
        '<div class="flex items-center justify-between sm:justify-end gap-3"><div class="text-right"><div class="font-heading text-xl font-semibold tnum">' + UI.rp(o.total) + '</div><div class="text-xs tnum ' + (o.remaining > 0 ? 'text-warn font-semibold' : 'text-ok font-semibold') + '">' + (o.remaining > 0 ? 'Sisa ' + UI.rp(o.remaining) : 'Lunas') + '</div></div>' +
        '<button type="button" class="btn btn-primary !min-h-12" data-proc="' + esc(o.order_no) + '">' + UI.icon('cart', 18) + 'Proses di POS</button></div></li>';
    }).join('') + '</ul>';
  }
  function load(el, force) {
    var b = $('[data-list]', el);
    if (!OL.list.length) b.innerHTML = UI.loading('Memuat pesanan…');
    return App.swr('pos:online:' + OL.q, 'posOnlineOrders', { q: OL.q }, function (d) { OL.list = d.list; paintOnline(el); }, {
      fresh: force ? 0 : 8000, force: !!force,
      onError: function (r) { b.innerHTML = UI.empty({ icon: 'alert', title: 'Gagal memuat pesanan', text: r.message, html: '<button type="button" class="btn btn-primary" data-reload>Coba lagi</button>' }); }
    });
  }

  // ============================================================
  // RIWAYAT KASIR
  // ============================================================
  var H = { from: '', to: '', q: '', kasir: '', data: null };
  function today() { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); }
  Router.register('pos/history', {
    access: ['cashier', 'admin', 'owner'], layout: 'admin', title: 'Riwayat Kasir',
    template: function () {
      return '<div class="grid gap-4 max-w-5xl"><div class="flex flex-wrap items-center gap-2" data-posnav></div>' +
        '<div class="flex flex-wrap items-start justify-between gap-2"><div><h1 class="font-heading text-2xl font-semibold">Riwayat Kasir</h1><p class="text-sm text-ink-2" data-sub></p></div>' + App.Export.bar() + '</div>' +
        '<div class="grid gap-2 hist-filters items-end" data-filters>' +
        '<div><label class="label" for="h-from">Dari</label><input class="input" type="date" id="h-from"></div>' +
        '<div><label class="label" for="h-to">Sampai</label><input class="input" type="date" id="h-to"></div>' +
        '<div><label class="label" for="h-q">Cari</label><input class="input" type="search" id="h-q" placeholder="No. transaksi, nama, Member ID" autocomplete="off"></div>' +
        '<div data-kasir-wrap hidden><label class="label" for="h-kasir">Kasir</label><select class="select" id="h-kasir"></select></div></div>' +
        '<div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5" data-sum></div><div data-list></div></div>';
    },
    init: function (el) {
      var run = App.debounce(function () { readFilters(el); loadHist(el, true); }, 300);
      el.addEventListener('input', function (e) { if (e.target.matches('#h-q')) run(); });
      el.addEventListener('change', function (e) { if (e.target.matches('#h-from,#h-to,#h-kasir')) run(); });
      el.addEventListener('click', async function (e) {
        var r = e.target.closest('[data-trx]');
        if (r) {
          var res = await App.api('posTxn', { trx_no: r.getAttribute('data-trx') });
          if (!res.success) return UI.toast(res.message, 'err');
          showReceipt(res.data.receipt);
        }
        if (e.target.closest('[data-reload]')) loadHist(el, true);
      });
      App.Export.bind($('[data-export-bar]', el), function () { readFilters(el); return histSpec(); });
    },
    show: function (el) {
      $('[data-posnav]', el).innerHTML = posNav('pos/history');
      if (!H.from) { H.from = H.to = today(); }
      $('#h-from', el).value = H.from; $('#h-to', el).value = H.to;
      loadHist(el, false);
    }
  });
  function readFilters(el) {
    H.from = $('#h-from', el).value || today(); H.to = $('#h-to', el).value || H.from; H.q = $('#h-q', el).value.trim();
    var k = $('#h-kasir', el); H.kasir = k ? k.value : '';
  }
  function paintHist(el) {
    var d = H.data, t = d.totals;
    $('[data-sub]', el).textContent = d.own_only ? 'Menampilkan transaksi Anda sendiri.' : 'Semua transaksi kasir.';
    var kw = $('[data-kasir-wrap]', el), ks = $('#h-kasir', el);
    kw.hidden = d.own_only || !d.kasir.length;
    if (!kw.hidden) ks.innerHTML = '<option value="">Semua kasir</option>' + d.kasir.map(function (k) { return '<option value="' + esc(k.id) + '"' + (H.kasir === k.id ? ' selected' : '') + '>' + esc(k.nama) + '</option>'; }).join('');
    var meth = Object.keys(t.by_method).map(function (k) { return esc(k) + ' ' + UI.rp(t.by_method[k]); }).join(' · ');
    $('[data-sum]', el).innerHTML =
      [['Transaksi selesai', UI.num(t.count), 'receipt'], ['Penjualan', UI.rp(t.omzet), 'wallet'], ['Poin diberikan', UI.num(t.points), 'star'], ['Dipindah ke E-commerce', UI.num(t.moved), 'truck']].map(function (c) {
        return '<div class="card p-3.5"><div class="text-xs font-semibold text-ink-2 flex items-center gap-1.5">' + UI.icon(c[2], 14, 'text-primary') + c[0] + '</div><div class="font-heading text-xl sm:text-2xl font-semibold tnum mt-1 truncate">' + c[1] + '</div></div>';
      }).join('') + (meth ? '<div class="col-span-full text-xs text-ink-2">Per metode: ' + meth + '</div>' : '');
    var b = $('[data-list]', el);
    if (!d.list.length) { b.innerHTML = UI.empty({ icon: 'receipt', title: 'Belum ada transaksi', text: 'Tidak ada transaksi pada rentang tanggal ini.' }); return; }
    b.innerHTML = '<ul class="grid gap-2">' + d.list.map(function (x) {
      var moved = x.status !== 'Selesai';
      return '<li><button type="button" class="card p-3.5 w-full text-left grid gap-1 sm:grid-cols-[1fr_auto] sm:items-center" data-trx="' + esc(x.trx_no) + '"><div class="min-w-0"><div class="flex flex-wrap items-center gap-x-2 gap-y-1"><span class="font-mono tnum font-semibold text-sm">' + esc(x.trx_no) + '</span>' +
        (moved ? UI.chip('→ E-commerce ' + x.ref_pesanan_online, 'info', 'truck') : UI.chip(x.metode_bayar, 'neutral')) + (x.ref_pesanan_online && !moved ? UI.chip('dari ' + x.ref_pesanan_online, 'apricot') : '') + '</div>' +
        '<div class="text-xs text-ink-2 mt-0.5">' + UI.fmtDate(x.ts, true) + ' · ' + esc(x.kasir) + ' · ' + (x.member_id ? esc(x.nama) + ' ' + esc(x.member_id) : (x.nama ? esc(x.nama) + ' (Guest)' : 'Guest')) + '</div></div>' +
        '<div class="text-right"><div class="font-heading text-lg font-semibold tnum ' + (moved ? 'text-ink-2' : '') + '">' + UI.rp(x.total) + '</div>' + (x.points_total ? '<div class="text-xs text-ink-2 tnum">+' + UI.num(x.points_total) + ' poin</div>' : '') + '</div></button></li>';
    }).join('') + '</ul>' + (d.truncated ? '<p class="text-xs text-ink-2 mt-2">Menampilkan 300 transaksi terbaru. Persempit tanggal untuk melihat lainnya.</p>' : '');
  }
  function histSpec() {
    return App.api('posHistory', { from: H.from, to: H.to, q: H.q, kasir_id: H.kasir, full: true }).then(function (r) {
      if (!r.success) throw new Error(r.message);
      var d = r.data, t = d.totals;
      return {
        title: 'Riwayat Kasir', subtitle: 'Periode ' + UI.fmtDate(d.from) + ' – ' + UI.fmtDate(d.to) + (d.own_only ? ' · transaksi saya' : ''), filename: 'riwayat-kasir', landscape: true,
        kpi: [['Transaksi selesai', UI.num(t.count)], ['Penjualan', UI.rp(t.omzet)], ['Poin diberikan', UI.num(t.points)], ['Dipindah ke E-commerce', UI.num(t.moved)]],
        sections: [{
          name: 'Transaksi', heading: 'Transaksi kasir',
          columns: [{ key: 'trx_no', label: 'No. transaksi', w: 3 }, { get: function (x) { return UI.fmtDate(x.ts, true); }, label: 'Waktu', w: 3 }, { key: 'kasir', label: 'Kasir', w: 2 }, { get: function (x) { return x.member_id ? x.nama + ' (' + x.member_id + ')' : (x.nama ? x.nama + ' (Guest)' : 'Guest'); }, label: 'Pelanggan', w: 4 }, { key: 'metode_bayar', label: 'Metode', w: 2 }, { key: 'status', label: 'Status', w: 2 }, { key: 'points_total', label: 'Poin', type: 'int' }, { key: 'total', label: 'Total', type: 'rp', w: 2 }],
          rows: d.list, total: { label: 'Penjualan selesai', values: { points_total: t.points, total: t.omzet } },
          note: d.truncated ? 'Dibatasi ' + UI.num(d.list.length) + ' transaksi terbaru. Persempit tanggal untuk data lengkap.' : 'Transaksi yang dipindah ke E-commerce tidak dihitung sebagai penjualan kasir.'
        }]
      };
    });
  }
  function loadHist(el, force) {
    var d = { from: H.from, to: H.to, q: H.q, kasir_id: H.kasir }, b = $('[data-list]', el);
    if (!H.data) b.innerHTML = UI.loading('Memuat riwayat…');
    return App.swr('pos:hist:' + JSON.stringify(d), 'posHistory', d, function (r) { H.data = r; paintHist(el); }, {
      fresh: force ? 0 : 8000, force: !!force,
      onError: function (r) { b.innerHTML = UI.empty({ icon: 'alert', title: 'Gagal memuat riwayat', text: r.message, html: '<button type="button" class="btn btn-primary" data-reload>Coba lagi</button>' }); }
    });
  }

  App.pos = { receiptHtml: receiptHtml };
})();
