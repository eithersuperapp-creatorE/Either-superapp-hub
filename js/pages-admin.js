/**
 * pages-admin.js — Dasbor (Owner/Admin), Settings (Admin), dan Akun Staf.
 * Hanya fitur yang benar-benar terhubung ke backend; tidak ada angka/grafik tiruan.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;
  var ADMINS = ['admin', 'owner'];

  // ============================================================
  // DASBOR
  // ============================================================
  function statCard(icon, label, value) {
    return '<div class="card stat p-4 sm:p-5"><div class="flex items-start justify-between gap-3"><div class="min-w-0"><div class="text-xs font-semibold text-ink-2">' + esc(label) + '</div>' +
      '<div class="font-heading text-3xl font-semibold tnum mt-1">' + UI.num(value) + '</div></div><div class="stat-icon shrink-0">' + UI.icon(icon, 20) + '</div></div></div>';
  }

  function paintDash(el, sum) {
    var box = UI.$('[data-kpi]', el);
    if (!sum) { box.innerHTML = '<div class="skel h-24"></div><div class="skel h-24"></div><div class="skel h-24"></div><div class="skel h-24"></div>'; return; }
    var staff = 0; Object.keys(sum.staff).forEach(function (k) { staff += sum.staff[k]; });
    box.innerHTML = statCard('users', 'Total Member', sum.members) + statCard('userPlus', 'Member baru (7 hari)', sum.new_members_7d) +
      statCard('shield', 'Akun staf', staff) + statCard('power', 'Akun nonaktif', sum.inactive);
    var rows = ['owner', 'admin', 'cashier', 'employee', 'investor'].map(function (r) {
      return '<li class="flex items-center justify-between py-2.5 border-b divider last:border-0"><span class="text-sm">' + esc(App.label(r)) + '</span><span class="font-semibold tnum">' + UI.num(sum.staff[r]) + '</span></li>';
    }).join('');
    UI.$('[data-roles]', el).innerHTML = rows;
    UI.$('[data-asof]', el).textContent = 'Diperbarui ' + UI.ago(sum.generated_at);
  }

  function paintPerf(el) {
    var rows = App.Perf.last(10);
    UI.$('[data-perf]', el).innerHTML = rows.length ? rows.map(function (r) {
      return '<tr><td>' + esc(r.action) + '</td><td class="tnum text-right">' + r.total + ' ms</td><td class="tnum text-right">' + (r.server == null ? '—' : r.server + ' ms') + '</td><td class="tnum text-right">' + (r.net == null ? '—' : r.net + ' ms') + '</td></tr>';
    }).join('') : '<tr><td colspan="4" class="text-center text-ink-2">Belum ada panggilan.</td></tr>';
  }

  Router.register('admin', {
    access: ADMINS, layout: 'admin', title: 'Dasbor',
    template: function () {
      return '<div class="grid gap-5 max-w-5xl">' +
        '<div class="flex flex-wrap items-end justify-between gap-2"><div><h1 class="font-heading text-2xl sm:text-3xl font-semibold" data-hello>Dasbor</h1><p class="text-sm text-ink-2" data-asof></p></div>' +
        '<button class="btn btn-outline btn-sm" type="button" data-refresh>' + UI.icon('refresh', 16) + 'Segarkan</button></div>' +
        '<div class="grid grid-cols-2 lg:grid-cols-4 gap-3" data-kpi></div>' +
        '<div class="grid lg:grid-cols-2 gap-5">' +
        '<section class="card p-5"><h2 class="font-heading text-lg font-semibold mb-2">Akun menurut peran</h2><ul data-roles></ul></section>' +
        '<section class="card p-5"><h2 class="font-heading text-lg font-semibold mb-1">Modul lainnya</h2><p class="text-sm text-ink-2">Produk, pesanan, kasir, Community, konten, event, dan laporan akan muncul di menu ini saat modulnya selesai dibangun.</p></section></div>' +
        '<details class="card p-5" data-diag><summary class="cursor-pointer font-semibold text-sm flex items-center gap-2 select-none">' + UI.icon('gauge', 18, 'text-primary') + 'Diagnostik kecepatan</summary>' +
        '<p class="text-xs text-ink-2 mt-3 mb-2">Waktu tiap panggilan ke server. “Server” = kerja Apps Script; “Jaringan” = sisanya (koneksi, cold start, redirect Google).</p>' +
        '<div class="overflow-x-auto"><table class="tbl"><thead><tr><th>Aksi</th><th class="text-right">Total</th><th class="text-right">Server</th><th class="text-right">Jaringan</th></tr></thead><tbody data-perf></tbody></table></div></details></div>';
    },
    init: function (el) {
      UI.$('[data-refresh]', el).addEventListener('click', function () { load(el, true); });
      UI.$('[data-diag]', el).addEventListener('toggle', function () { paintPerf(el); });
    },
    show: function (el) {
      var first = String(S.user.nama || '').split(' ')[0];
      UI.$('[data-hello]', el).textContent = 'Halo, ' + first;
      paintDash(el, S.summary || (App.Store.uget('c:summary', null) || {}).data || null);
      load(el, false);
    }
  });
  function load(el, force) {
    App.swr('summary', 'adminSummary', {}, function (d) { S.summary = d; paintDash(el, d); }, { fresh: 60000, force: force });
    if (force) UI.toast('Data disegarkan.', 'info', 1800);
  }

  // ============================================================
  // SETTINGS (Admin)
  // ============================================================
  var cfg = null, meta = null, fonts = [], themeDefault = null, tab = 'brand';

  var TABS = [['brand', 'Merek & Tampilan'], ['names', 'Nama & Label'], ['orders', 'Pesanan & Pembayaran'], ['wa', 'WhatsApp'], ['general', 'Tampilan & Kontak']];
  var LABEL_KEYS = [['label_owner', 'Owner'], ['label_admin', 'Admin'], ['label_cashier', 'Cashier'], ['label_employee', 'E-commerce Employee'], ['label_investor', 'Investor'], ['label_member', 'Member'], ['label_community', 'Community']];

  function pubFromValues(v) {
    var cur = S.settings || {}, out = {};
    Object.keys(cur).forEach(function (k) { out[k] = v[k] !== undefined ? v[k] : cur[k]; });
    out.logo_url = v.logo_url; out.favicon_url = v.favicon_url;
    return out;
  }
  function syncPublic() { App.setPublic(pubFromValues(cfg)); if (App.shell && App.shell.refresh) App.shell.refresh(); }

  function colorRow(id, label, hint, val) {
    return '<div class="grid grid-cols-[auto_1fr] gap-3 items-end"><div><label class="label" for="' + id + '-c">' + esc(label) + '</label>' +
      '<input class="swatch" id="' + id + '-c" type="color" value="' + esc(val) + '" aria-label="' + esc(label) + '"></div>' +
      '<div><input class="input tnum uppercase" id="' + id + '" type="text" maxlength="7" value="' + esc(val) + '" aria-label="' + esc(label) + ' (kode hex)" inputmode="text" autocomplete="off" spellcheck="false">' +
      '<div class="hint">' + esc(hint) + '</div></div></div>';
  }
  function fontOpts(sel) { return fonts.map(function (f) { return '<option value="' + esc(f) + '"' + (f === sel ? ' selected' : '') + '>' + esc(f) + '</option>'; }).join(''); }

  function imgBox(kind, label, hint, url) {
    return '<div class="flex flex-col sm:flex-row sm:items-center gap-4"><div class="w-24 h-24 shrink-0 rounded-lg border divider bg-surface grid place-items-center overflow-hidden" data-prev="' + kind + '">' +
      (url ? '<img src="' + esc(url) + '" alt="" class="max-w-full max-h-full object-contain" referrerpolicy="no-referrer">' : '<span class="text-xs text-ink-2 text-center px-2">Belum ada</span>') + '</div>' +
      '<div class="min-w-0"><div class="font-semibold text-sm">' + esc(label) + '</div><div class="hint mb-2">' + esc(hint) + '</div>' +
      '<label class="btn btn-outline btn-sm cursor-pointer">' + UI.icon('upload', 16) + '<span>Pilih berkas</span><input type="file" class="sr-only" accept="image/png,image/jpeg,image/webp" data-file="' + kind + '"></label></div></div>';
  }

  function brandPanel() {
    var t = cfg.theme_tokens;
    return '<form novalidate data-f="brand" class="grid gap-6">' +
      '<section class="grid gap-4"><h3 class="font-heading text-lg font-semibold">Identitas</h3>' +
      UI.field({ id: 'st-app', label: 'Nama aplikasi', value: cfg.app_name, required: true, maxlength: 60, hint: 'Tampil di judul tab, halaman masuk, email, dan WhatsApp.' }) +
      imgBox('logo', 'Logo', 'PNG, JPG, atau WebP. Otomatis dikecilkan. Latar transparan disarankan.', cfg.logo_url) +
      imgBox('favicon', 'Favicon (ikon tab browser)', 'Gambar persegi. Perubahan bisa tertunda oleh cache browser.', cfg.favicon_url) + '</section>' +
      '<section class="grid gap-4"><h3 class="font-heading text-lg font-semibold">Tema</h3>' +
      '<div class="grid lg:grid-cols-2 gap-6"><div class="grid gap-4">' +
      colorRow('th-primary', 'Warna utama', 'Tombol utama, header, status aktif.', t.primary) +
      colorRow('th-base', 'Warna dasar', 'Latar halaman.', t.base) +
      colorRow('th-accent', 'Warna aksen', 'Chip, badge, ikon, dan sorotan (dengan teks gelap).', t.accent) +
      '<div class="grid sm:grid-cols-2 gap-4"><div><label class="label" for="th-fh">Font judul</label><select class="select" id="th-fh">' + fontOpts(t.font_heading) + '</select></div>' +
      '<div><label class="label" for="th-fu">Font antarmuka</label><select class="select" id="th-fu">' + fontOpts(t.font_ui) + '</select></div></div>' +
      '<div><div class="flex justify-between"><label class="label" for="th-r">Kelengkungan sudut</label><span class="text-xs font-semibold tnum" data-v="th-r">' + t.radius + ' px</span></div><input type="range" id="th-r" min="0" max="40" step="1" value="' + t.radius + '"></div>' +
      '<div><div class="flex justify-between"><label class="label" for="th-g">Intensitas glass</label><span class="text-xs font-semibold tnum" data-v="th-g">' + t.glass + '%</span></div><input type="range" id="th-g" min="0" max="100" step="1" value="' + t.glass + '"><div class="hint">0 = permukaan solid tanpa efek kaca.</div></div>' +
      '<div data-warn></div></div>' +
      '<div><div class="label">Pratinjau langsung</div><div class="rounded-xl overflow-hidden border divider font-sans" data-preview style="background-color:var(--base);background-image:radial-gradient(400px 260px at 100% 0%, color-mix(in srgb, var(--blush) 85%, transparent), transparent 70%),radial-gradient(360px 240px at 0% 100%, color-mix(in srgb, var(--accent) 25%, transparent), transparent 70%)">' +
      '<div class="px-4 py-3 flex items-center gap-2" style="background:var(--primary);color:var(--on-primary)"><span class="font-heading font-semibold" data-pv-name></span></div>' +
      '<div class="p-4 grid gap-3"><div class="glass p-4" style="border-radius:var(--r-lg)"><div class="font-heading text-lg font-semibold">Kopi susu gula aren</div><div class="text-sm" style="color:var(--ink-2)">Racikan harian, stok terbatas.</div>' +
      '<div class="flex flex-wrap items-center gap-2 mt-3"><span class="chip chip-apricot">Pre-Order</span><span class="chip chip-butter">Community</span><span class="chip chip-ok">' + UI.icon('check', 12) + 'Aktif</span></div></div>' +
      '<div class="flex flex-wrap gap-2"><button type="button" class="btn btn-primary btn-sm" tabindex="-1">Tombol utama</button><button type="button" class="btn btn-outline btn-sm" tabindex="-1">Sekunder</button></div>' +
      '<input class="input" value="Contoh isian" tabindex="-1" aria-label="Contoh isian" readonly></div></div></div></div></section>' +
      '<div data-form-error></div><div class="flex flex-wrap gap-2"><button class="btn btn-primary" type="submit">Simpan merek & tema</button>' +
      '<button class="btn btn-outline" type="button" data-reset-theme>' + UI.icon('refresh', 16) + 'Kembalikan ke Tema Either</button></div></form>';
  }

  function namesPanel() {
    var grid = LABEL_KEYS.map(function (p) { return UI.field({ id: 'st-' + p[0], label: 'Label: ' + p[1], value: cfg[p[0]], maxlength: 40 }); }).join('');
    return '<form novalidate data-f="names" class="grid gap-6"><section class="grid gap-4"><h3 class="font-heading text-lg font-semibold">Nama merek</h3>' +
      '<div class="grid sm:grid-cols-3 gap-4">' + UI.field({ id: 'st-brand_name', label: 'Merek utama', value: cfg.brand_name, maxlength: 40 }) + UI.field({ id: 'st-brand_cook', label: 'Sub-merek 1', value: cfg.brand_cook, maxlength: 40 }) + UI.field({ id: 'st-brand_you', label: 'Sub-merek 2', value: cfg.brand_you, maxlength: 40 }) + '</div></section>' +
      '<section class="grid gap-4"><div><h3 class="font-heading text-lg font-semibold">Label peran & level</h3><p class="text-sm text-ink-2">Hanya mengubah teks yang ditampilkan. Kode peran dan hak akses tidak berubah.</p></div><div class="grid sm:grid-cols-2 gap-4">' + grid + '</div></section>' +
      '<div data-form-error></div><div><button class="btn btn-primary" type="submit">Simpan nama & label</button></div></form>';
  }

  function generalPanel() {
    return '<form novalidate data-f="general" class="grid gap-5"><section><h3 class="font-heading text-lg font-semibold mb-1">Gambar</h3><div class="divide-y divider">' +
      UI.switchRow({ id: 'st-img', label: 'Tampilkan gambar di seluruh aplikasi', hint: 'Mematikan semua gambar produk dan konten untuk semua pengguna. Logo dan favicon tetap tampil.', checked: cfg.global_image_toggle }) + '</div></section>' +
      '<section class="grid gap-4"><div><h3 class="font-heading text-lg font-semibold">Nomor WhatsApp</h3><p class="text-sm text-ink-2">Format bebas (mis. 0812…); disimpan dalam format internasional.</p></div><div class="grid sm:grid-cols-2 gap-4">' +
      UI.field({ id: 'st-wa_investor', label: 'Konsultasi investor', type: 'tel', value: cfg.wa_investor, inputmode: 'tel', maxlength: 20 }) +
      UI.field({ id: 'st-wa_employee', label: 'Komunikasi karyawan', type: 'tel', value: cfg.wa_employee, inputmode: 'tel', maxlength: 20 }) + '</div></section>' +
      '<div data-form-error></div><div><button class="btn btn-primary" type="submit">Simpan</button></div></form>';
  }


  function ordersPanel() {
    var yn = function (v) { return v ? true : false; };
    return '<form novalidate data-f="orders" class="grid gap-6">' +
      '<section class="grid gap-4"><div><h3 class="font-heading text-lg font-semibold">Pembayaran</h3><p class="text-sm text-ink-2">Metode yang tampil saat checkout. Metode bernama <b>Cash</b> berarti bayar langsung saat serah terima (tanpa bukti).</p></div>' +
      '<div><label class="label" for="st-payment_methods">Metode pembayaran (satu per baris)</label><textarea class="input" id="st-payment_methods" rows="4" maxlength="400">' + esc((cfg.payment_methods || []).join('\n')) + '</textarea><div data-err-for="st-payment_methods"></div></div>' +
      UI.field({ id: 'st-pos_receipt_footer', label: 'Teks bawah struk kasir', value: cfg.pos_receipt_footer || '', maxlength: 200, hint: 'Tampil di bagian bawah struk POS, mis. ucapan terima kasih.' }) +
      '<div><label class="label" for="st-payment_instructions">Petunjuk pembayaran</label><textarea class="input" id="st-payment_instructions" rows="4" maxlength="600" placeholder="Contoh: Transfer ke BCA 123456789 a.n. Either Coffee, atau scan QRIS di kasir.">' + esc(cfg.payment_instructions || '') + '</textarea>' +
      '<div class="hint">Tampil di halaman checkout dan pesanan. Jangan cantumkan data yang tidak ingin dilihat publik.</div><div data-err-for="st-payment_instructions"></div></div>' +
      UI.field({ id: 'st-event_hold_hours', label: 'Batas bayar tiket Event (jam)', type: 'number', value: cfg.event_hold_hours, inputmode: 'numeric', min: 0, max: 720, cls: 'max-w-[14rem]', hint: 'Pendaftaran Event berbayar yang belum dibayar lewat batas ini otomatis dibatalkan dan kuotanya dilepas. 0 = tidak dibatalkan otomatis.' }) + '</section>' +
      '<section class="grid gap-3"><div><h3 class="font-heading text-lg font-semibold">Pre-Order</h3><p class="text-sm text-ink-2">Berlaku untuk pesanan yang memuat produk Pre-Order.</p></div>' +
      UI.select({ id: 'st-po_payment_mode', label: 'Waktu pembayaran', value: cfg.po_payment_mode, options: [{ value: 'advance', label: 'Bayar di muka (saat memesan)' }, { value: 'later', label: 'Bayar nanti (setelah dikonfirmasi)' }, { value: 'choice', label: 'Pelanggan memilih' }] }) +
      '<div class="divide-y divider">' + UI.switchRow({ id: 'st-po_dp_enabled', label: 'Aktifkan DP', hint: 'Pelanggan membayar sebagian di muka, sisanya saat pelunasan.', checked: yn(cfg.po_dp_enabled) }) + '</div>' +
      UI.field({ id: 'st-po_dp_percent', label: 'Persentase DP (%)', type: 'number', value: cfg.po_dp_percent, inputmode: 'numeric', min: 1, max: 99, cls: 'max-w-[10rem]' }) +
      '<div class="divide-y divider">' + UI.switchRow({ id: 'st-po_quota_enabled', label: 'Batasi kuota per tanggal', hint: 'Tanggal yang sudah penuh tidak bisa dipilih pelanggan.', checked: yn(cfg.po_quota_enabled) }) + '</div>' +
      UI.field({ id: 'st-po_quota_per_date', label: 'Kuota pesanan per tanggal', type: 'number', value: cfg.po_quota_per_date, inputmode: 'numeric', min: 0, max: 100000, cls: 'max-w-[10rem]' }) + '</section>' +
      '<section class="grid gap-3"><div><h3 class="font-heading text-lg font-semibold">Pembatalan &amp; pengembalian dana</h3><p class="text-sm text-ink-2">Pelanggan hanya dapat membatalkan sendiri pesanan Pre-Order yang belum diproses.</p></div>' +
      '<div class="divide-y divider">' + UI.switchRow({ id: 'st-po_cancel_enabled', label: 'Izinkan pelanggan membatalkan PO', checked: yn(cfg.po_cancel_enabled) }) + '</div>' +
      UI.field({ id: 'st-po_cancel_days', label: 'Batas pembatalan (hari sebelum tanggal target)', type: 'number', value: cfg.po_cancel_days, inputmode: 'numeric', min: 0, max: 90, cls: 'max-w-[14rem]' }) +
      UI.select({ id: 'st-po_refund_policy', label: 'Kebijakan pengembalian dana', value: cfg.po_refund_policy, options: [{ value: 'none', label: 'Tidak ada pengembalian' }, { value: 'full', label: 'Dikembalikan penuh' }, { value: 'percent', label: 'Sebagian (persen)' }, { value: 'case', label: 'Diputuskan Admin per kasus' }] }) +
      UI.field({ id: 'st-po_refund_percent', label: 'Persentase pengembalian (%)', type: 'number', value: cfg.po_refund_percent, inputmode: 'numeric', min: 0, max: 100, cls: 'max-w-[10rem]', hint: 'Dipakai bila kebijakan “Sebagian”.' }) + '</section>' +
      '<div data-form-error></div><div><button class="btn btn-primary" type="submit">Simpan</button></div></form>';
  }

  // ============================================================
  // NOTIFIKASI WHATSAPP (Fonnte)
  // ============================================================
  var WA_EVENTS = [
    ['order_new', 'Pesanan baru', 'Ke nomor Admin saat pesanan masuk.', 'nomor_pesanan, nama, tanggal_target, app_name'],
    ['order_delivery', 'Pesanan Delivery baru', 'Ke nomor Admin; memuat kontak dan alamat antar.', 'nomor_pesanan, nama, tanggal_target, app_name'],
    ['po_reminder', 'Pengingat Pre-Order', 'Ke nomor Admin, sekali sehari, untuk PO yang mendekati tanggal target.', 'nomor_pesanan, nama, tanggal_target, app_name'],
    ['order_confirmed', 'Pesanan dikonfirmasi', 'Ke pelanggan saat staf mengonfirmasi (memuat petunjuk bayar bila belum lunas).', 'nomor_pesanan, nama, tanggal_target, app_name'],
    ['order_ready_unpaid', 'Siap tapi belum lunas', 'Ke pelanggan saat pesanan siap diambil/diantar namun belum dilunasi.', 'nomor_pesanan, nama, tanggal_target, app_name'],
    ['restock', 'Produk tersedia lagi', 'Ke peminat yang menekan “Kabari saya” saat stok terisi.', 'nama, nama_produk, tautan, app_name'],
    ['community_new', 'Pengajuan Community baru', 'Ke nomor Admin saat Member mengajukan atau menukar kode.', 'nama, member_id, sumber'],
    ['community_decision', 'Keputusan Community', 'Ke Member saat pengajuan disetujui atau ditolak.', 'nama, status, keterangan, label_community, app_name'],
    ['community_expiring', 'Pengingat Community berakhir', 'Ke Member H-N sebelum masa aktif berakhir (hari diatur di Community → Pengaturan).', 'nama, label_community, sisa, tanggal_berakhir, tautan, app_name'],
    ['event_payment_new', 'Bukti bayar Event masuk', 'Ke nomor Admin saat peserta mengirim bukti pembayaran tiket Event.', 'nama, judul, nominal'],
    ['event_ticket', 'E-ticket Event terbit', 'Ke peserta (WhatsApp, dan email bila ada) saat pendaftaran terkonfirmasi.', 'nama, judul, kode, waktu, lokasi, tautan']
  ];
  var wa = { status: null, log: null, filter: '', loading: false };

  function waEvLabel(k) { var e = WA_EVENTS.find(function (x) { return x[0] === k; }); return e ? e[1] : (k === 'test' ? 'Uji kirim' : k); }
  function waKind(st) { return st === 'Terkirim' ? 'ok' : st === 'Gagal' ? 'err' : st === 'Dilewati' ? 'warn' : st === 'Mengirim' ? 'info' : 'neutral'; }

  function waConnHtml() {
    var st = wa.status;
    if (!st) return '<div class="skel h-5" style="width:40%"></div>';
    var chips = (st.configured ? UI.chip('Token terpasang', 'ok', 'check') : UI.chip('Token belum diatur', 'warn', 'alert')) + ' ' +
      (!st.configured ? '' : st.connected === true ? UI.chip('Perangkat terhubung' + (st.device ? ' · ' + st.device : ''), 'ok', 'check') : UI.chip('Belum terhubung', 'err', 'alert'));
    return '<div class="flex flex-wrap items-center gap-2">' + chips + '</div>' + (st.message && st.configured && st.connected !== true ? '<div class="hint mt-1">' + esc(st.message) + '</div>' : '');
  }
  function waLogHtml() {
    var l = wa.log;
    if (!l) return UI.skel(4, 'p-4');
    var c = l.counts || {};
    var pills = [['', 'Semua'], ['Antre', 'Antre'], ['Terkirim', 'Terkirim'], ['Gagal', 'Gagal'], ['Dilewati', 'Dilewati']].map(function (p) {
      var n = p[0] ? (c[p[0]] || 0) : Object.keys(c).reduce(function (a, k) { return a + c[k]; }, 0);
      return '<button type="button" class="qpill" data-wa-filter="' + p[0] + '" aria-pressed="' + (wa.filter === p[0]) + '">' + p[1] + '<span class="qn' + (p[0] === 'Gagal' && n ? ' hot' : '') + '">' + UI.num(n) + '</span></button>';
    }).join('');
    var rows = l.list.length ? l.list.map(function (r) {
      return '<tr><td class="whitespace-nowrap text-xs">' + UI.fmtDate(r.ts, true) + '</td><td class="text-xs">' + esc(waEvLabel(r.event)) + (r.ref ? '<div class="font-mono text-ink-2">' + esc(r.ref) + '</div>' : '') + '</td><td class="text-xs tnum">' + esc(r.ke) + '</td>' +
        '<td>' + UI.chip(r.status, waKind(r.status)) + (r.error ? '<div class="text-xs text-err mt-0.5 max-w-[16rem] break-words">' + esc(r.error) + '</div>' : '') + '</td>' +
        '<td class="text-right">' + (r.status === 'Gagal' || r.status === 'Dilewati' ? '<button type="button" class="btn btn-ghost btn-sm" data-wa-retry="' + esc(r.log_id) + '">' + UI.icon('refresh', 14) + 'Kirim ulang</button>' : '') + '</td></tr>';
    }).join('') : '<tr><td colspan="5" class="text-center text-ink-2 py-6">Belum ada pesan' + (wa.filter ? ' dengan status ini' : '') + '.</td></tr>';
    return '<div class="flex gap-2 overflow-x-auto pb-2" role="group" aria-label="Filter status">' + pills + '</div>' +
      '<div class="card overflow-hidden"><div class="overflow-x-auto"><table class="tbl"><thead><tr><th>Waktu</th><th>Kejadian</th><th>Tujuan</th><th>Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div></div>' +
      '<div class="hint">Menampilkan hingga 100 pesan terbaru. Pesan yang gagal dicoba otomatis 3 kali sebelum ditandai Gagal.</div>';
  }

  function waPanel() {
    var evs = WA_EVENTS.map(function (e) {
      return '<div class="py-3 grid gap-2"><div class="divide-y-0">' + UI.switchRow({ id: 'wa-ev-' + e[0], label: e[1], hint: e[2], checked: cfg['notif_ev_' + e[0]] !== false }) + '</div>' +
        '<div><label class="label" for="wa-tpl-' + e[0] + '">Isi pesan</label><textarea class="input" id="wa-tpl-' + e[0] + '" rows="3" maxlength="600">' + esc(cfg['notif_tpl_' + e[0]] || '') + '</textarea>' +
        '<div class="hint">Variabel: ' + e[3].split(', ').map(function (v) { return '<code>{' + v + '}</code>'; }).join(' ') + '</div><div data-err-for="wa-tpl-' + e[0] + '"></div></div></div>';
    }).join('');
    return '<div class="grid gap-8">' +
      '<section class="grid gap-3"><div><h3 class="font-heading text-lg font-semibold">Koneksi Fonnte</h3><p class="text-sm text-ink-2">Token disimpan aman di server dan tidak pernah ditampilkan kembali. Pesan dikirim dalam ±1 menit setelah kejadian.</p></div>' +
      '<div data-wa-conn>' + waConnHtml() + '</div>' +
      '<div class="grid sm:grid-cols-[1fr_auto_auto] gap-2 items-end"><div><label class="label" for="wa-token">Token Fonnte</label><input class="input" id="wa-token" type="password" autocomplete="off" spellcheck="false" maxlength="200" placeholder="' + (wa.status && wa.status.configured ? 'Terpasang — isi untuk mengganti' : 'Tempel token dari dashboard Fonnte') + '"></div>' +
      '<button type="button" class="btn btn-primary" data-wa-token-save>Simpan token</button>' +
      '<button type="button" class="btn btn-outline" data-wa-check>' + UI.icon('refresh', 16) + 'Periksa koneksi</button></div>' +
      (wa.status && wa.status.configured ? '<div><button type="button" class="btn btn-ghost btn-sm text-err" data-wa-token-clear>Hapus token</button></div>' : '') + '</section>' +
      '<form novalidate data-f="notif" class="grid gap-6">' +
      '<section class="grid gap-4"><div><h3 class="font-heading text-lg font-semibold">Penerima &amp; tautan</h3></div>' +
      '<div><label class="label" for="wa-admin">Nomor WhatsApp Admin (satu per baris, maks. 5)</label><textarea class="input" id="wa-admin" rows="3" maxlength="200" placeholder="0812xxxxxxxx">' + esc((cfg.notif_wa_admin || []).join('\n')) + '</textarea><div class="hint">Penerima pemberitahuan pesanan baru dan pengingat PO.</div><div data-err-for="wa-admin"></div></div>' +
      UI.field({ id: 'wa-site', label: 'Alamat situs', type: 'url', value: cfg.site_url || '', maxlength: 200, placeholder: 'https://nama.github.io/repo', hint: 'Dipakai untuk tautan di pesan (mis. “Produk tersedia lagi”). Tanpa garis miring di akhir.' }) +
      UI.field({ id: 'wa-days', label: 'Pengingat PO (hari sebelum tanggal target)', value: (cfg.po_reminder_days || []).join(', '), inputmode: 'numeric', maxlength: 30, placeholder: '3, 1', hint: 'Pisahkan dengan koma. Maksimal 6 angka.' }) + '</section>' +
      '<section><div><h3 class="font-heading text-lg font-semibold">Kejadian &amp; isi pesan</h3><p class="text-sm text-ink-2">Matikan saklar untuk berhenti mengirim jenis pesan tersebut.</p></div><div class="divide-y divider">' + evs + '</div></section>' +
      '<div data-form-error></div><div><button class="btn btn-primary" type="submit">Simpan pengaturan notifikasi</button></div></form>' +
      '<section class="grid gap-3"><div><h3 class="font-heading text-lg font-semibold">Uji &amp; antrean</h3></div>' +
      '<div class="grid sm:grid-cols-[1fr_auto_auto] gap-2 items-end"><div><label class="label" for="wa-test">Nomor uji <span class="text-ink-2 font-normal">(kosong = nomor Admin pertama)</span></label><input class="input" id="wa-test" type="tel" inputmode="tel" maxlength="20" autocomplete="off" placeholder="0812xxxxxxxx"></div>' +
      '<button type="button" class="btn btn-outline" data-wa-test>Kirim pesan uji</button><button type="button" class="btn btn-outline" data-wa-run>Proses antrean sekarang</button></div></section>' +
      '<section class="grid gap-3"><div class="flex flex-wrap items-center justify-between gap-2"><h3 class="font-heading text-lg font-semibold">Riwayat pengiriman</h3><button type="button" class="btn btn-ghost btn-sm" data-wa-reload>' + UI.icon('refresh', 16) + 'Segarkan</button></div><div data-wa-log>' + waLogHtml() + '</div></section></div>';
  }

  async function waLoad(el) {
    if (wa.loading) return; wa.loading = true;
    var res = await App.api('batch', { calls: [{ action: 'notifStatus' }, { action: 'notifLog', data: { status: wa.filter } }] }, { silent: true });
    wa.loading = false;
    if (tab !== 'wa' || !el.isConnected) return;
    if (!res.success) { UI.toast(res.message || 'Gagal memuat status WhatsApp.', 'err'); return; }
    var st = res.data.notifStatus, lg = res.data.notifLog;
    if (st && st.success) wa.status = st.data;
    if (lg && lg.success) wa.log = lg.data;
    var c = UI.$('[data-wa-conn]', el), l = UI.$('[data-wa-log]', el);
    if (c) c.innerHTML = waConnHtml(); if (l) l.innerHTML = waLogHtml();
    var tk = UI.$('#wa-token', el); if (tk) tk.placeholder = wa.status && wa.status.configured ? 'Terpasang — isi untuk mengganti' : 'Tempel token dari dashboard Fonnte';
    if (App.Notif) App.Notif.refresh(true);
  }
  async function waLogOnly(el) {
    var res = await App.api('notifLog', { status: wa.filter }, { silent: true });
    if (res.success) { wa.log = res.data; var l = UI.$('[data-wa-log]', el); if (l) l.innerHTML = waLogHtml(); }
  }

  function waWire(el) {
    el.addEventListener('click', async function (e) {
      var b;
      if ((b = e.target.closest('[data-wa-filter]'))) { wa.filter = b.dataset.waFilter; var l = UI.$('[data-wa-log]', el); l.innerHTML = waLogHtml(); return waLogOnly(el); }
      if (e.target.closest('[data-wa-reload]')) { b = e.target.closest('[data-wa-reload]'); UI.busyBtn(b, true, 'Memuat…'); await waLogOnly(el); UI.busyBtn(b, false); if (App.Notif) App.Notif.refresh(true); return; }
      if ((b = e.target.closest('[data-wa-check]'))) {
        UI.busyBtn(b, true, 'Memeriksa…'); var r = await App.api('notifStatus', {}); UI.busyBtn(b, false);
        if (r.success) { wa.status = r.data; UI.$('[data-wa-conn]', el).innerHTML = waConnHtml(); UI.toast(r.data.message || 'Selesai.', r.data.connected ? 'ok' : 'warn'); } else UI.toast(r.message, 'err');
        return;
      }
      if ((b = e.target.closest('[data-wa-token-save]'))) {
        var inp = UI.$('#wa-token', el), v = inp.value.trim();
        if (v.length < 8) { UI.toast('Tempel token Fonnte lengkap dulu.', 'warn'); return inp.focus(); }
        UI.busyBtn(b, true, 'Menyimpan…'); var r2 = await App.api('fonnteTokenSet', { token: v }); UI.busyBtn(b, false);
        if (!r2.success) return UI.toast(r2.message, 'err');
        inp.value = ''; UI.toast('Token disimpan.', 'ok'); wa.status = null; renderPanel(el); return;
      }
      if (e.target.closest('[data-wa-token-clear]')) {
        var yes = await UI.confirm({ title: 'Hapus token Fonnte?', message: 'Pengiriman WhatsApp berhenti sampai token dipasang lagi. Pesan baru dicatat sebagai “Dilewati”.', okText: 'Hapus token', danger: true });
        if (!yes) return;
        var r3 = await App.api('fonnteTokenSet', { token: '' }); if (!r3.success) return UI.toast(r3.message, 'err');
        UI.toast('Token dihapus.', 'ok'); wa.status = null; renderPanel(el); return;
      }
      if ((b = e.target.closest('[data-wa-test]'))) {
        UI.busyBtn(b, true, 'Mengantre…'); var r4 = await App.api('notifTest', { to: UI.$('#wa-test', el).value.trim() }); UI.busyBtn(b, false);
        if (!r4.success) return UI.toast(r4.message, 'err');
        UI.toast(r4.message, 'ok'); waLogOnly(el); return;
      }
      if ((b = e.target.closest('[data-wa-run]'))) {
        UI.busyBtn(b, true, 'Memproses…'); var r5 = await App.api('notifRun', {}); UI.busyBtn(b, false);
        if (!r5.success) return UI.toast(r5.message, 'err');
        UI.toast(r5.message, 'ok'); waLogOnly(el); if (App.Notif) App.Notif.refresh(true); return;
      }
      if ((b = e.target.closest('[data-wa-retry]'))) {
        UI.busyBtn(b, true, '…'); var r6 = await App.api('notifRetry', { log_id: b.dataset.waRetry }); UI.busyBtn(b, false);
        if (!r6.success) return UI.toast(r6.message, 'err');
        UI.toast(r6.message, 'ok'); waLogOnly(el); if (App.Notif) App.Notif.refresh(true);
      }
    });
  }

  function waSubmit(el, form) {
    var admins = UI.$('#wa-admin', el).value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    if (admins.length > 5) { UI.fieldError(form, 'wa-admin', 'Maksimal 5 nomor.'); return UI.$('#wa-admin', el).focus(); }
    var days = UI.$('#wa-days', el).value.split(/[,\s]+/).filter(Boolean);
    if (days.some(function (d) { return !/^\d{1,2}$/.test(d); }) || days.length > 6) { UI.fieldError(form, 'wa-days', 'Isi angka hari dipisah koma, mis. 3, 1.'); return UI.$('#wa-days', el).focus(); }
    var m = { notif_wa_admin: admins, site_url: UI.$('#wa-site', el).value.trim(), po_reminder_days: days.map(Number) };
    var bad = null;
    WA_EVENTS.forEach(function (ev) {
      m['notif_ev_' + ev[0]] = UI.$('#wa-ev-' + ev[0], el).checked;
      var t = UI.$('#wa-tpl-' + ev[0], el).value.trim(); m['notif_tpl_' + ev[0]] = t;
      if (!t && !bad) bad = ev[0];
    });
    if (bad) { UI.fieldError(form, 'wa-tpl-' + bad, 'Isi pesan tidak boleh kosong.'); return UI.$('#wa-tpl-' + bad, el).focus(); }
    // nomor Admin dibandingkan setelah dinormalkan server; kirim bila teksnya berbeda dari yang tersimpan
    return save(el, form, diff(m), 'Pengaturan notifikasi disimpan.').then(function (ok) { if (ok) { wa.status = null; renderPanel(el); } });
  }

  function themeFromForm(el) {
    return { primary: UI.$('#th-primary', el).value.trim(), base: UI.$('#th-base', el).value.trim(), accent: UI.$('#th-accent', el).value.trim(),
      font_heading: UI.$('#th-fh', el).value, font_ui: UI.$('#th-fu', el).value, radius: Number(UI.$('#th-r', el).value), glass: Number(UI.$('#th-g', el).value) };
  }
  var HEX = /^#[0-9a-fA-F]{6}$/;
  function previewTheme(el) {
    var t = themeFromForm(el);
    if (!HEX.test(t.primary) || !HEX.test(t.base) || !HEX.test(t.accent)) return;
    Theme.apply(t, UI.$('[data-preview]', el));
    UI.$('[data-v=th-r]', el).textContent = t.radius + ' px'; UI.$('[data-v=th-g]', el).textContent = t.glass + '%';
    var w = Theme.checks(t);
    UI.$('[data-warn]', el).innerHTML = w.length ? '<div class="form-error" style="background:var(--color-warn-bg);border-color:#E8CB8A;color:#6B4600" role="status">' + UI.icon('alert', 18, 'shrink-0 mt-0.5') +
      '<ul class="grid gap-1">' + w.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' : '<div class="chip chip-ok">' + UI.icon('check', 12) + 'Kontras teks aman</div>';
  }

  function fillTheme(el, t) {
    UI.$('#th-primary', el).value = t.primary; UI.$('#th-primary-c', el).value = t.primary;
    UI.$('#th-base', el).value = t.base; UI.$('#th-base-c', el).value = t.base;
    UI.$('#th-accent', el).value = t.accent; UI.$('#th-accent-c', el).value = t.accent;
    UI.$('#th-fh', el).value = t.font_heading; UI.$('#th-fu', el).value = t.font_ui;
    UI.$('#th-r', el).value = t.radius; UI.$('#th-g', el).value = t.glass;
    previewTheme(el);
  }

  /** Perkecil gambar di sisi klien (≤ maxSide px) supaya unggahan kecil & cepat. */
  function shrinkImage(file, maxSide) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var sc = Math.min(1, maxSide / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * sc)), h = Math.max(1, Math.round(img.height * sc));
        var c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        var type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        resolve(c.toDataURL(type, 0.9));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Berkas bukan gambar yang valid.')); };
      img.src = url;
    });
  }

  async function upload(el, kind, file) {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return UI.toast('Format harus PNG, JPG, atau WebP.', 'err');
    if (file.size > 12 * 1024 * 1024) return UI.toast('Berkas terlalu besar (maksimal 12 MB sebelum dikecilkan).', 'err');
    var prev = UI.$('[data-prev=' + kind + ']', el); prev.innerHTML = '<span class="spin" style="width:22px;height:22px;border:3px solid var(--primary);border-right-color:transparent;border-radius:50%;animation:spin .7s linear infinite"></span>';
    try {
      var data = await shrinkImage(file, kind === 'logo' ? 512 : 128);
      var res = await App.api('brandingUpload', { kind: kind, data: data });
      if (!res.success) throw new Error(res.message);
      cfg[kind === 'logo' ? 'logo_url' : 'favicon_url'] = res.data.url;
      prev.innerHTML = '<img src="' + esc(res.data.url) + '" alt="" class="max-w-full max-h-full object-contain" referrerpolicy="no-referrer">';
      syncPublic(); UI.toast(kind === 'logo' ? 'Logo diperbarui.' : 'Favicon diperbarui.', 'ok');
    } catch (e) {
      var cur = cfg[kind === 'logo' ? 'logo_url' : 'favicon_url'];
      prev.innerHTML = cur ? '<img src="' + esc(cur) + '" alt="" class="max-w-full max-h-full object-contain" referrerpolicy="no-referrer">' : '<span class="text-xs text-ink-2">Belum ada</span>';
      UI.toast(e.message || 'Gagal mengunggah.', 'err');
    }
  }

  /** Kirim hanya kunci yang berubah. */
  async function save(el, form, changes, okMsg) {
    var keys = Object.keys(changes);
    if (!keys.length) { UI.toast('Tidak ada perubahan.', 'info'); return false; }
    var btn = UI.$('button[type=submit]', form); UI.busyBtn(btn, true, 'Menyimpan…');
    var res = await App.api('settingsUpdate', { changes: changes });
    UI.busyBtn(btn, false);
    if (!res.success) { UI.formError(form, res.message); return false; }
    cfg = res.data.values; syncPublic(); UI.toast(okMsg || 'Pengaturan disimpan.', 'ok');
    return true;
  }
  function diff(map) {
    var out = {};
    Object.keys(map).forEach(function (k) { if (JSON.stringify(map[k]) !== JSON.stringify(cfg[k])) out[k] = map[k]; });
    return out;
  }

  function renderPanel(el) {
    var host = UI.$('[data-panel]', el);
    host.innerHTML = tab === 'brand' ? brandPanel() : tab === 'names' ? namesPanel() : tab === 'orders' ? ordersPanel() : tab === 'wa' ? waPanel() : generalPanel();
    UI.$$('.tab', el).forEach(function (b) { b.setAttribute('aria-selected', b.dataset.tab === tab ? 'true' : 'false'); });
    if (tab === 'brand') { UI.$('[data-pv-name]', el).textContent = cfg.app_name; previewTheme(el); }
    if (tab === 'wa') waLoad(el);
  }

  function wireSettings(el) {
    waWire(el);
    el.addEventListener('click', function (e) {
      var t = e.target.closest('.tab'); if (t) { tab = t.dataset.tab; renderPanel(el); return; }
      if (e.target.closest('[data-reset-theme]')) {
        UI.confirm({ title: 'Kembalikan ke Tema Either?', message: 'Warna, font, sudut, dan glass kembali ke tampilan bawaan. Logo tidak berubah.', okText: 'Kembalikan' }).then(async function (yes) {
          if (!yes) return; fillTheme(el, themeDefault);
          var form = UI.$('[data-f=brand]', el);
          await save(el, form, diff({ theme_tokens: themeDefault }), 'Tema Either dipulihkan.');
        });
      }
    });
    el.addEventListener('input', function (e) {
      var id = e.target.id || '';
      if (/^th-(primary|base|accent)-c$/.test(id)) { UI.$('#' + id.slice(0, -2), el).value = e.target.value.toUpperCase(); previewTheme(el); }
      else if (/^th-(primary|base|accent)$/.test(id)) { if (HEX.test(e.target.value)) UI.$('#' + id + '-c', el).value = e.target.value; previewTheme(el); }
      else if (/^th-(fh|fu|r|g)$/.test(id)) previewTheme(el);
      else if (id === 'st-app' && UI.$('[data-pv-name]', el)) UI.$('[data-pv-name]', el).textContent = e.target.value;
    });
    el.addEventListener('change', function (e) { var f = e.target.closest('[data-file]'); if (f) { upload(el, f.dataset.file, f.files[0]); f.value = ''; } });
    el.addEventListener('submit', async function (e) {
      e.preventDefault();
      var form = e.target, kind = form.getAttribute('data-f'); UI.clearErrors(form);
      if (kind === 'brand') {
        var t = themeFromForm(el), name = UI.$('#st-app', el).value.trim();
        if (!name) { UI.fieldError(form, 'st-app', 'Nama aplikasi wajib diisi.'); return UI.$('#st-app', el).focus(); }
        var bad = ['primary', 'base', 'accent'].filter(function (k) { return !HEX.test(t[k]); });
        if (bad.length) { UI.formError(form, 'Kode warna harus berformat #RRGGBB (mis. #550000).'); return; }
        t.primary = t.primary.toUpperCase(); t.base = t.base.toUpperCase(); t.accent = t.accent.toUpperCase();
        var ch = diff({ app_name: name, theme_tokens: t });
        if (await save(el, form, ch, 'Merek & tema disimpan.')) renderPanel(el);
      } else if (kind === 'names') {
        var m = {}; ['brand_name', 'brand_cook', 'brand_you'].concat(LABEL_KEYS.map(function (p) { return p[0]; })).forEach(function (k) { m[k] = UI.$('#st-' + k, el).value.trim(); });
        var empty = Object.keys(m).filter(function (k) { return !m[k]; });
        if (empty.length) { UI.fieldError(form, 'st-' + empty[0], 'Tidak boleh kosong.'); return UI.$('#st-' + empty[0], el).focus(); }
        await save(el, form, diff(m), 'Nama & label disimpan.');
      } else if (kind === 'notif') {
        await waSubmit(el, form);
      } else if (kind === 'orders') {
        var num = function (id) { return Number(UI.$('#' + id, el).value); };
        var methods = UI.$('#st-payment_methods', el).value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
        if (!methods.length) { UI.fieldError(form, 'st-payment_methods', 'Isi minimal satu metode pembayaran.'); return UI.$('#st-payment_methods', el).focus(); }
        var oc = diff({
          payment_methods: methods, payment_instructions: UI.$('#st-payment_instructions', el).value.trim(), pos_receipt_footer: UI.$('#st-pos_receipt_footer', el).value.trim(),
          po_payment_mode: UI.$('#st-po_payment_mode', el).value, event_hold_hours: num('st-event_hold_hours'),
          po_dp_enabled: UI.$('#st-po_dp_enabled', el).checked, po_dp_percent: num('st-po_dp_percent'),
          po_quota_enabled: UI.$('#st-po_quota_enabled', el).checked, po_quota_per_date: num('st-po_quota_per_date'),
          po_cancel_enabled: UI.$('#st-po_cancel_enabled', el).checked, po_cancel_days: num('st-po_cancel_days'),
          po_refund_policy: UI.$('#st-po_refund_policy', el).value, po_refund_percent: num('st-po_refund_percent')
        });
        if (await save(el, form, oc, 'Pengaturan pesanan disimpan.')) { App.invalidate('store:catalog'); renderPanel(el); }
      } else {
        var g = { global_image_toggle: UI.$('#st-img', el).checked, wa_investor: UI.$('#st-wa_investor', el).value.trim(), wa_employee: UI.$('#st-wa_employee', el).value.trim() };
        // nomor dibandingkan dalam bentuk ternormalisasi server; kirim bila teks berbeda dari tersimpan
        var ch2 = {};
        if (g.global_image_toggle !== cfg.global_image_toggle) ch2.global_image_toggle = g.global_image_toggle;
        ['wa_investor', 'wa_employee'].forEach(function (k) { if (g[k] !== cfg[k]) ch2[k] = g[k]; });
        if (await save(el, form, ch2, 'Pengaturan disimpan.')) renderPanel(el);
      }
    });
  }

  Router.register('admin/settings', {
    access: ['admin'], layout: 'admin', title: 'Pengaturan',
    template: function () {
      return '<div class="max-w-5xl grid gap-5"><div><h1 class="font-heading text-2xl sm:text-3xl font-semibold">Pengaturan</h1><p class="text-sm text-ink-2">Merek, tampilan, dan identitas aplikasi.</p></div>' +
        '<div class="card"><div class="tabs px-2" role="tablist" aria-label="Kategori pengaturan">' + TABS.map(function (t) { return '<button type="button" role="tab" class="tab" data-tab="' + t[0] + '" aria-selected="false">' + esc(t[1]) + '</button>'; }).join('') + '</div>' +
        '<div class="p-5 sm:p-6" data-panel></div></div></div>';
    },
    init: function (el) { cfg = null; meta = null; tab = 'brand'; wireSettings(el); },
    show: function (el) {
      var host = UI.$('[data-panel]', el);
      if (!cfg) host.innerHTML = UI.loading('Memuat pengaturan…');
      App.swr('settings', 'settingsGet', {}, function (d, fromCache) {
        // jangan menimpa isian yang sedang diedit; render saat pertama kali atau data berubah
        cfg = d.values; meta = d.meta; fonts = d.fonts; themeDefault = d.theme_default;
        renderPanel(el);
      }, { fresh: 20000, onError: function (r) { host.innerHTML = UI.empty({ icon: 'alert', title: 'Gagal memuat pengaturan', text: r.message, html: '<button class="btn btn-primary mt-2" type="button" data-retry>Coba lagi</button>' }); var b = UI.$('[data-retry]', host); if (b) b.addEventListener('click', function () { Router.go('admin/settings'); Router.resolve(); }); } });
    }
  });

  // ============================================================
  // AKUN STAF
  // ============================================================
  var staff = { list: [], roles: [], q: '', st: '', role: '' };

  function tempModal(title, email, temp) {
    var m = UI.modal({
      title: title, persistent: true,
      body: '<p class="text-sm text-ink-2 mb-3">Password sementara untuk <strong class="text-ink">' + esc(email) + '</strong>. Catat sekarang — <strong>hanya tampil sekali</strong>. Pengguna wajib menggantinya saat masuk pertama.</p>' +
        '<div class="flex items-center gap-2 bg-tint rounded-md p-3 mb-4"><code class="font-mono tnum text-lg font-bold tracking-wider flex-1 break-all select-all" data-temp>' + esc(temp) + '</code>' +
        '<button type="button" class="btn btn-outline btn-sm" data-copy>' + UI.icon('copy', 16) + 'Salin</button></div>' +
        '<button type="button" class="btn btn-primary btn-block" data-done>Sudah saya catat</button>',
      focus: '[data-copy]'
    });
    m.el.addEventListener('click', async function (e) {
      if (e.target.closest('[data-copy]')) UI.toast((await UI.copy(temp)) ? 'Password disalin.' : 'Salin manual dengan menyorot teks.', 'info', 2000);
      else if (e.target.closest('[data-done]')) m.close();
    });
  }

  function visible() {
    var q = staff.q.toLowerCase();
    return staff.list.filter(function (u) {
      return (!staff.st || u.status === staff.st) && (!staff.role || u.role === staff.role) &&
        (!q || (u.nama + ' ' + u.email).toLowerCase().indexOf(q) > -1);
    });
  }

  function actions(u) {
    return '<button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="edit" data-id="' + esc(u.user_id) + '" aria-label="Ubah ' + esc(u.nama) + '">' + UI.icon('pencil', 16) + '</button>' +
      '<button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="reset" data-id="' + esc(u.user_id) + '" aria-label="Reset password ' + esc(u.nama) + '">' + UI.icon('key', 16) + '</button>' +
      '<button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="toggle" data-id="' + esc(u.user_id) + '" aria-label="' + (u.status === 'Active' ? 'Nonaktifkan ' : 'Aktifkan ') + esc(u.nama) + '">' + UI.icon('power', 16) + '</button>';
  }

  function paintStaff(el) {
    var list = visible(), body = UI.$('[data-rows]', el), cards = UI.$('[data-cards]', el), empty = UI.$('[data-empty]', el);
    UI.$('[data-count]', el).textContent = UI.num(list.length) + ' dari ' + UI.num(staff.list.length) + ' akun';
    empty.hidden = list.length > 0; UI.$('[data-tablewrap]', el).hidden = !list.length; cards.hidden = !list.length;
    if (!list.length) {
      empty.innerHTML = UI.empty({ icon: 'users', title: staff.list.length ? 'Tidak ada yang cocok' : 'Belum ada akun', text: staff.list.length ? 'Ubah kata kunci atau filter.' : 'Klik “Tambah akun” untuk membuat akun pertama.' });
    }
    body.innerHTML = list.map(function (u) {
      return '<tr><td><div class="font-semibold">' + esc(u.nama) + '</div><div class="text-xs text-ink-2">' + esc(u.email) + '</div></td><td>' + UI.chip(App.label(u.role), 'blush') + '</td><td>' + UI.statusChip(u.status) +
        (u.must_change_password ? ' ' + UI.chip('Password sementara', 'warn', 'key') : '') + '</td><td class="text-ink-2 text-xs whitespace-nowrap">' + esc(UI.ago(u.last_login_at)) + '</td><td class="text-right whitespace-nowrap">' + actions(u) + '</td></tr>';
    }).join('');
    cards.innerHTML = list.map(function (u) {
      return '<div class="card p-4"><div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="font-semibold truncate">' + esc(u.nama) + '</div><div class="text-xs text-ink-2 truncate">' + esc(u.email) + '</div></div>' + UI.statusChip(u.status) + '</div>' +
        '<div class="flex flex-wrap items-center gap-2 mt-3">' + UI.chip(App.label(u.role), 'blush') + (u.must_change_password ? UI.chip('Password sementara', 'warn', 'key') : '') + '<span class="text-xs text-ink-2">Masuk: ' + esc(UI.ago(u.last_login_at)) + '</span></div>' +
        '<div class="flex gap-1 mt-3 -mb-1 -ml-2">' + actions(u) + '</div></div>';
    }).join('');
  }

  function setList(el, d) { staff.list = d.list; staff.roles = d.roles; paintStaff(el); }
  function persistStaff() { App.Store.uset('c:staff', { t: Date.now(), h: App.hashStr(JSON.stringify({ list: staff.list, roles: staff.roles })), data: { list: staff.list, roles: staff.roles } }); }

  function roleSelect(id, value, roles) {
    return UI.select({ id: id, label: 'Peran', value: value, required: true, options: roles.map(function (r) { return { value: r, label: App.label(r) }; }) });
  }

  function openForm(el, u) {
    var edit = !!u, roles = staff.roles;
    var m = UI.modal({
      title: edit ? 'Ubah akun' : 'Tambah akun',
      body: '<form novalidate data-mf class="grid gap-4">' +
        UI.field({ id: 'sf-nama', label: 'Nama lengkap', value: u && u.nama, required: true, maxlength: 60 }) +
        UI.field({ id: 'sf-email', label: 'Email (untuk masuk)', type: 'email', value: u && u.email, required: true, readonly: edit, maxlength: 120, autocomplete: 'off' }) +
        UI.field({ id: 'sf-wa', label: 'Nomor WhatsApp', type: 'tel', value: u && u.wa, inputmode: 'tel', maxlength: 20, autocomplete: 'off' }) +
        (roles.length > 1 || edit ? roleSelect('sf-role', u ? u.role : roles[0], roles) : '<div class="text-sm text-ink-2">Peran: <strong class="text-ink">' + esc(App.label(roles[0])) + '</strong></div>') +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button>' +
        '<button type="submit" class="btn btn-primary">' + (edit ? 'Simpan' : 'Buat akun') + '</button></div></form>'
    });
    var form = UI.$('[data-mf]', m.el);
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var nama = UI.$('#sf-nama', m.el).value.trim(), email = UI.$('#sf-email', m.el).value.trim().toLowerCase(), wa = UI.$('#sf-wa', m.el).value.trim();
      var roleEl = UI.$('#sf-role', m.el), role = roleEl ? roleEl.value : roles[0], first = null;
      function bad(id, t) { UI.fieldError(form, id, t); if (!first) first = id; }
      if (nama.length < 2) bad('sf-nama', 'Nama minimal 2 karakter.');
      if (!edit && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) bad('sf-email', 'Format email belum benar.');
      if (wa && wa.replace(/\D/g, '').length < 9) bad('sf-wa', 'Nomor WhatsApp terlalu pendek.');
      if (first) return UI.$('#' + first, m.el).focus();
      var btn = UI.$('button[type=submit]', form); UI.busyBtn(btn, true, 'Menyimpan…');
      var res = edit ? await App.api('staffUpdate', { user_id: u.user_id, nama: nama, wa: wa, role: role }) : await App.api('staffCreate', { nama: nama, email: email, wa: wa, role: role });
      UI.busyBtn(btn, false);
      if (!res.success) return UI.formError(form, res.message);
      var nu = res.data.user;
      if (edit) staff.list = staff.list.map(function (x) { return x.user_id === nu.user_id ? Object.assign({}, x, nu) : x; });
      else staff.list.unshift(nu);
      persistStaff(); App.invalidate('summary'); paintStaff(el); m.close();
      if (edit) UI.toast('Akun diperbarui.', 'ok'); else tempModal('Akun dibuat', nu.email, res.data.temp_password);
    });
  }

  async function toggleStatus(el, u) {
    var off = u.status === 'Active';
    if (off) {
      var yes = await UI.confirm({ title: 'Nonaktifkan akun?', message: u.nama + ' tidak akan bisa masuk dan sesi yang sedang berjalan langsung berakhir.', okText: 'Nonaktifkan', danger: true });
      if (!yes) return;
    }
    var prev = u.status; u.status = off ? 'Inactive' : 'Active'; paintStaff(el);          // optimistis
    var res = await App.api('staffUpdate', { user_id: u.user_id, status: u.status });
    if (!res.success) { u.status = prev; paintStaff(el); return UI.toast(res.message, 'err'); }
    persistStaff(); App.invalidate('summary'); UI.toast(off ? 'Akun dinonaktifkan.' : 'Akun diaktifkan.', 'ok');
  }

  async function resetPw(u) {
    var yes = await UI.confirm({ title: 'Reset password?', message: 'Password lama akan dihapus dan sesi ' + u.nama + ' berakhir. Password sementara baru ditampilkan sekali.', okText: 'Reset password' });
    if (!yes) return;
    var res = await App.api('staffResetPassword', { user_id: u.user_id });
    if (!res.success) return UI.toast(res.message, 'err');
    u.must_change_password = true; persistStaff();
    tempModal('Password direset', u.email, res.data.temp_password);
  }

  Router.register('admin/staff', {
    access: ADMINS, layout: 'admin', title: 'Akun Staf',
    template: function () {
      return '<div class="max-w-5xl grid gap-4"><div class="flex flex-wrap items-end justify-between gap-3"><div><h1 class="font-heading text-2xl sm:text-3xl font-semibold" data-title>Akun Staf</h1><p class="text-sm text-ink-2" data-count></p></div>' +
        '<button class="btn btn-primary" type="button" data-add>' + UI.icon('userPlus', 18) + 'Tambah akun</button></div>' +
        '<div class="grid sm:grid-cols-[1fr_auto_auto] gap-2"><div class="relative"><span class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-2 pointer-events-none">' + UI.icon('search', 18) + '</span>' +
        '<input class="input pl-10" type="search" placeholder="Cari nama atau email" aria-label="Cari akun" data-q></div>' +
        '<select class="select sm:w-40" aria-label="Filter status" data-st><option value="">Semua status</option><option value="Active">Aktif</option><option value="Inactive">Nonaktif</option></select>' +
        '<select class="select sm:w-48" aria-label="Filter peran" data-role></select></div>' +
        '<div data-state></div>' +
        '<div class="card overflow-hidden hidden md:block" data-tablewrap><div class="overflow-x-auto"><table class="tbl"><thead><tr><th>Akun</th><th>Peran</th><th>Status</th><th>Terakhir masuk</th><th></th></tr></thead><tbody data-rows></tbody></table></div></div>' +
        '<div class="grid gap-3 md:hidden" data-cards></div><div class="card" data-empty hidden></div></div>';
    },
    init: function (el) {
      staff = { list: [], roles: [], q: '', st: '', role: '' };           // halaman dibuat ulang (mis. setelah keluar-masuk) → filter bersih
      UI.$('[data-add]', el).addEventListener('click', function () { openForm(el, null); });
      UI.$('[data-q]', el).addEventListener('input', App.debounce(function (e) { staff.q = e.target.value.trim(); paintStaff(el); }, 200));
      UI.$('[data-st]', el).addEventListener('change', function (e) { staff.st = e.target.value; paintStaff(el); });
      UI.$('[data-role]', el).addEventListener('change', function (e) { staff.role = e.target.value; paintStaff(el); });
      el.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return;
        var u = staff.list.find(function (x) { return x.user_id === b.dataset.id; }); if (!u) return;
        if (b.dataset.act === 'edit') openForm(el, u); else if (b.dataset.act === 'reset') resetPw(u); else toggleStatus(el, u);
      });
    },
    show: function (el) {
      UI.$('[data-title]', el).textContent = S.user.role === 'owner' ? 'Akun ' + App.label('admin') : 'Akun Staf';
      var state = UI.$('[data-state]', el); state.innerHTML = UI.skel(4, 'card p-5');
      App.swr('staff', 'staffList', {}, function (d) {
        state.innerHTML = '';
        var sel = UI.$('[data-role]', el);
        sel.innerHTML = '<option value="">Semua peran</option>' + d.roles.map(function (r) { return '<option value="' + r + '">' + esc(App.label(r)) + '</option>'; }).join('');
        sel.hidden = d.roles.length < 2; sel.value = staff.role;
        setList(el, d);
      }, { fresh: 15000, onError: function (r) { state.innerHTML = '<div class="card">' + UI.empty({ icon: 'alert', title: 'Gagal memuat akun', text: r.message }) + '</div>'; } });
    }
  });
})();
