/**
 * pages-admin-orders.js — Pesanan untuk staf (Admin & E-commerce Employee): daftar dengan filter cepat,
 * detail + aksi operasional (ubah status, verifikasi bukti, catat bayar, terima atas nama, batal/refund, jadwal PO).
 *
 * Semua aturan (urutan status, kelayakan aksi, hak akses) diputuskan server. Layar ini hanya menampilkan
 * apa yang server izinkan (order.ops) dan meneruskan perintah. Status asal dikirim (from) agar dua staf
 * yang membuka pesanan yang sama tidak saling menimpa.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;
  var $ = UI.$, $$ = UI.$$;

  var O = { list: [], total: 0, counts: { all: 0, by_status: {}, pay_wait: 0, late: 0 }, q: '', status: '', jenis: '', sort: '', quick: 'all', el: null };
  var STATUSES = ['Menunggu Bayar', 'Menunggu Konfirmasi', 'Dikonfirmasi', 'Diverifikasi', 'Diproses', 'Siap Diambil', 'Siap Diantar', 'Dikirim', 'Diterima', 'Dibatalkan', 'Dipindahkan ke POS'];
  var NEXT_LABEL = { 'Dikonfirmasi': 'Konfirmasi pesanan', 'Diproses': 'Mulai proses', 'Siap Diambil': 'Siap diambil', 'Siap Diantar': 'Siap diantar', 'Dikirim': 'Tandai dikirim' };
  var NEXT_HINT = { 'Dikonfirmasi': 'Pelanggan otomatis dikabari lewat WhatsApp.', 'Siap Diambil': 'Bila belum lunas, pelanggan dikabari untuk melunasi.', 'Siap Diantar': 'Bila belum lunas, pelanggan dikabari untuk melunasi.' };
  var QUICK = [['all', 'Semua'], ['proof', 'Bukti bayar'], ['confirm', 'Perlu konfirmasi'], ['process', 'Diproses'], ['late', 'Terlambat']];

  function isAdmin() { return S.user && S.user.role === 'admin'; }
  function ui() { return App.storeUi; }
  function badges(o) { return ui().statusChip(o.status) + ' ' + ui().payChip(o.status_pembayaran) + (o.late ? ' ' + UI.chip('Terlambat', 'err', 'clock') : ''); }
  function dropCache() { if (S.user) App.Store.clearPrefix('u:' + S.user.user_id + ':c:orders:'); }

  // ============================================================
  // DAFTAR
  // ============================================================
  function queryParams() {
    var d = { status: O.status, jenis: O.jenis, q: O.q };
    if (O.sort) d.sort = O.sort;
    if (O.quick === 'proof') { d.pay = 'Menunggu Verifikasi'; d.status = ''; }
    else if (O.quick === 'confirm') d.status = 'Menunggu Konfirmasi';
    else if (O.quick === 'process') d.status = 'Diproses';
    else if (O.quick === 'late') { d.late = true; d.status = ''; }
    return d;
  }
  function paintQuick(el) {
    var c = O.counts || {}, bs = c.by_status || {};
    var n = { all: c.all, proof: c.pay_wait, confirm: bs['Menunggu Konfirmasi'], process: bs['Diproses'], late: c.late };
    $('[data-quick]', el).innerHTML = QUICK.map(function (q) {
      var v = n[q[0]] || 0, hot = v > 0 && (q[0] === 'proof' || q[0] === 'confirm' || q[0] === 'late');
      return '<button type="button" class="qpill" data-q-key="' + q[0] + '" aria-pressed="' + (O.quick === q[0]) + '">' + esc(q[1]) + '<span class="qn' + (hot ? ' hot' : '') + '">' + UI.num(v) + '</span></button>';
    }).join('');
  }
  function paintOrders(el) {
    var list = O.list, none = !list.length;
    paintQuick(el);
    $('[data-count]', el).textContent = O.total > list.length ? 'Menampilkan ' + UI.num(list.length) + ' dari ' + UI.num(O.total) + ' pesanan' : UI.num(list.length) + ' pesanan';
    $('[data-empty]', el).hidden = !none; $('[data-tablewrap]', el).hidden = none; $('[data-cards]', el).hidden = none;
    var filtered = O.q || O.status || O.jenis || O.quick !== 'all';
    if (none) $('[data-empty]', el).innerHTML = UI.empty({ icon: 'receipt', title: filtered ? 'Tidak ada pesanan yang cocok' : 'Belum ada pesanan', text: filtered ? 'Ubah filter atau kata kunci pencarian.' : 'Pesanan dari toko akan muncul di sini.' });
    $('[data-rows]', el).innerHTML = list.map(function (o) {
      return '<tr class="cursor-pointer" data-order="' + esc(o.order_no) + '" tabindex="0"><td><div class="font-mono tnum font-semibold text-xs">' + esc(o.order_no) + '</div><div class="text-xs text-ink-2">' + UI.fmtDate(o.ts, true) + '</div></td>' +
        '<td><div class="font-semibold">' + esc(o.nama) + '</div><div class="text-xs text-ink-2">' + esc(o.wa_pelanggan) + ' · ' + esc(o.customer_type) + '</div></td>' +
        '<td>' + (o.jenis_pesanan === 'PO' ? UI.chip('PO', 'apricot') + '<div class="text-xs text-ink-2 mt-0.5">' + esc(o.po_tanggal_target) + '</div>' : UI.chip('Ready', 'neutral')) + '<div class="text-xs text-ink-2 mt-0.5">' + esc(o.metode) + '</div></td>' +
        '<td class="tnum font-semibold whitespace-nowrap">' + UI.rp(o.total) + '</td><td><div class="flex flex-wrap gap-1">' + badges(o) + '</div></td></tr>';
    }).join('');
    $('[data-cards]', el).innerHTML = list.map(function (o) {
      return '<button type="button" class="card p-4 text-left grid gap-2 w-full" data-order="' + esc(o.order_no) + '"><div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="font-mono tnum text-xs font-bold break-all">' + esc(o.order_no) + '</div><div class="font-semibold">' + esc(o.nama) + '</div></div><div class="font-semibold tnum shrink-0">' + UI.rp(o.total) + '</div></div>' +
        '<div class="text-xs text-ink-2">' + UI.fmtDate(o.ts, true) + ' · ' + esc(o.metode) + (o.jenis_pesanan === 'PO' ? ' · PO ' + esc(o.po_tanggal_target) : '') + '</div><div class="flex flex-wrap gap-1">' + badges(o) + '</div></button>';
    }).join('');
  }

  function ordersSpec() {
    var d = Object.assign(queryParams(), { full: true });
    return App.api('ordersList', d).then(function (r) {
      if (!r.success) throw new Error(r.message);
      var rows = r.data.list, tot = rows.filter(function (o) { return o.status !== 'Dibatalkan' && o.status !== 'Dipindahkan ke POS'; }).reduce(function (n, o) { return n + o.total; }, 0);
      return {
        title: 'Pesanan Online', subtitle: UI.num(r.data.total) + ' pesanan sesuai filter', filename: 'pesanan-online', landscape: true,
        sections: [{
          name: 'Pesanan', heading: 'Daftar pesanan',
          columns: [{ key: 'order_no', label: 'No. pesanan', w: 3 }, { get: function (o) { return UI.fmtDate(o.ts, true); }, label: 'Waktu', w: 3 }, { key: 'nama', label: 'Pelanggan', w: 3 }, { key: 'wa_pelanggan', label: 'WhatsApp', w: 3 }, { key: 'customer_type', label: 'Tipe', w: 2 }, { get: function (o) { return o.jenis_pesanan === 'PO' ? 'PO ' + (o.po_tanggal_target || '') : 'Ready'; }, label: 'Jenis', w: 3 }, { key: 'metode', label: 'Metode', w: 3 }, { key: 'status', label: 'Status', w: 3 }, { key: 'status_pembayaran', label: 'Pembayaran', w: 3 }, { key: 'total', label: 'Total', type: 'rp', w: 2 }],
          rows: rows, total: { label: 'Total (tanpa dibatalkan)', values: { total: tot } },
          note: r.data.truncated ? 'Dibatasi ' + UI.num(rows.length) + ' pesanan terbaru. Persempit filter untuk data lengkap.' : ''
        }]
      };
    });
  }
  function loadOrders(el, force) {
    var d = queryParams(), key = 'orders:' + JSON.stringify(d);
    if (!O.list.length) { $('[data-empty]', el).hidden = false; $('[data-empty]', el).innerHTML = UI.loading('Memuat pesanan…'); $('[data-tablewrap]', el).hidden = true; $('[data-cards]', el).hidden = true; }
    return App.swr(key, 'ordersList', d, function (r) { O.list = r.list; O.total = r.total; O.counts = r.counts || O.counts; paintOrders(el); }, {
      fresh: force ? 0 : 10000, force: !!force,
      onError: function (r) { $('[data-empty]', el).hidden = false; $('[data-empty]', el).innerHTML = UI.empty({ icon: 'alert', title: 'Gagal memuat pesanan', text: r.message }); }
    });
  }
  var refreshSoon = (function () { var t; return function () { clearTimeout(t); t = setTimeout(function () { if (O.el) loadOrders(O.el, true); if (App.Notif) App.Notif.refresh(true); }, 350); }; })();

  // ============================================================
  // DETAIL + AKSI
  // ============================================================
  function opsHtml(o) {
    var op = o.ops || {}, h = '', next = (op.next || [])[0], admin = isAdmin();
    var closed = o.status === 'Diterima' || o.status === 'Dibatalkan';
    if (closed) return '<div class="note ' + (o.status === 'Diterima' ? 'note-ok' : 'note-err') + '">' + UI.icon(o.status === 'Diterima' ? 'check' : 'alert', 18, 'shrink-0 mt-0.5') + '<span>Pesanan ' + (o.status === 'Diterima' ? '<b>sudah diterima</b> pelanggan. Tidak ada tindakan lagi.' : '<b>dibatalkan</b>' + (o.alasan_batal ? ': ' + esc(o.alasan_batal) : '') + '.') + '</span></div>';
    h += '<div class="card-flat p-4 grid gap-3" data-ops><div class="flex flex-wrap items-baseline justify-between gap-2"><h3 class="font-heading text-lg font-semibold">Tindakan</h3>' +
      '<div class="text-xs text-ink-2 tnum">Dibayar <b>' + UI.rp(op.paid) + '</b> · sisa <b>' + UI.rp(op.remaining) + '</b></div></div>';
    if (next) {
      var blocked = next === 'Diproses' && op.process_block;
      if (blocked) h += '<div class="note note-warn">' + UI.icon('alert', 18, 'shrink-0 mt-0.5') + '<span>' + esc(op.process_block) + '</span></div>';
      h += '<div class="flex flex-wrap items-end gap-2"><div class="grow min-w-[11rem]"><label class="label" for="op-note">Catatan <span class="text-ink-2 font-normal">(opsional)</span></label><input class="input" id="op-note" maxlength="200" autocomplete="off" placeholder="mis. Siap sore ini"></div>' +
        '<button type="button" class="btn btn-primary" data-status="' + esc(next) + '"' + (blocked ? ' disabled' : '') + '>' + esc(NEXT_LABEL[next] || next) + UI.icon('chevronRight', 18) + '</button></div>' +
        (NEXT_HINT[next] && !blocked ? '<div class="hint">' + esc(NEXT_HINT[next]) + '</div>' : '');
    } else if (!op.can_receive) {
      h += '<div class="text-sm text-ink-2">Menunggu langkah berikutnya (mis. pembayaran atau konfirmasi pelanggan).</div>';
    }
    var sec = [];
    if (op.can_receive) sec.push('<button type="button" class="btn btn-accent btn-sm" data-receive>' + UI.icon('check', 16) + 'Tandai diterima</button>');
    if (op.can_record) sec.push('<button type="button" class="btn btn-outline btn-sm" data-record>' + UI.icon('wallet', 16) + 'Catat pembayaran</button>');
    if (admin && op.can_schedule) sec.push('<button type="button" class="btn btn-outline btn-sm" data-schedule>' + UI.icon('calendar', 16) + 'Ubah jadwal PO</button>');
    if (admin && op.can_cancel) sec.push('<button type="button" class="btn btn-outline btn-sm text-err" data-cancel>' + UI.icon('x', 16) + 'Batalkan pesanan</button>');
    if (sec.length) h += '<div class="flex flex-wrap gap-2 pt-1 border-t divider">' + sec.join('') + '</div>';
    return h + '</div>';
  }
  function paymentsHtml(o) {
    if (!o.payments.length) return '';
    return '<div><h3 class="font-heading text-lg font-semibold mb-1.5">Pembayaran</h3><ul class="grid gap-2 text-sm">' + o.payments.map(function (p) {
      var kind = p.status_verifikasi === 'Terverifikasi' ? 'ok' : p.status_verifikasi === 'Ditolak' ? 'err' : p.status_verifikasi === 'Dikembalikan' ? 'neutral' : 'info';
      var act = '';
      if (p.status_verifikasi === 'Menunggu') act = '<button type="button" class="btn btn-sm btn-primary" data-verify="' + esc(p.payment_id) + '">' + UI.icon('eye', 16) + 'Periksa bukti</button>';
      else if (p.ada_bukti) act = '<button type="button" class="btn btn-sm btn-ghost" data-proof="' + esc(p.payment_id) + '">' + UI.icon('image', 16) + 'Lihat bukti</button>';
      return '<li class="card-flat p-3 grid gap-1"><div class="flex flex-wrap items-center justify-between gap-2"><span class="font-semibold">' + esc(p.tipe) + ' · ' + esc(p.metode) + '</span>' +
        '<span class="flex items-center gap-2"><span class="tnum font-semibold">' + UI.rp(p.nominal) + '</span>' + UI.chip(p.status_verifikasi, kind) + '</span></div>' +
        '<div class="text-xs text-ink-2">' + UI.fmtDate(p.ts, true) + (p.verified_by ? ' · ' + esc(p.verified_by) : '') + (p.catatan ? ' · “' + esc(p.catatan) + '”' : '') + '</div>' + (act ? '<div>' + act + '</div>' : '') + '</li>';
    }).join('') + '</ul></div>';
  }
  function detailHtml(o) {
    return '<div class="grid gap-4"><div class="flex flex-wrap gap-1.5">' + badges(o) + (o.jenis_pesanan === 'PO' ? UI.chip('Pre-Order', 'apricot') : '') + '</div>' + opsHtml(o) + paymentsHtml(o) +
      '<dl class="kv"><dt>Pelanggan</dt><dd>' + esc(o.nama) + ' <span class="text-ink-2">(' + esc(o.customer_type) + (o.member_id ? ' · ' + esc(o.member_id) : '') + ')</span></dd>' +
      '<dt>WhatsApp</dt><dd>' + esc(o.wa_pelanggan) + '</dd><dt>Dibuat</dt><dd>' + UI.fmtDate(o.ts, true) + '</dd>' +
      '<dt>Pengambilan</dt><dd>' + esc(o.metode) + (o.alamat ? ' — ' + esc(o.alamat) : '') + '</dd>' +
      (o.po_tanggal_target ? '<dt>Tanggal PO</dt><dd>' + ui().fmtYmd(o.po_tanggal_target) + '</dd>' : '') +
      '<dt>Pembayaran</dt><dd>' + esc(o.metode_bayar) + (o.mode_bayar === 'later' ? ' · bayar nanti' : o.mode_bayar === 'cash' ? ' · di tempat' : '') + '</dd></dl>' +
      '<div class="card-flat p-3"><ul class="grid gap-1.5 text-sm">' + o.items.map(function (i) { return '<li class="flex justify-between gap-3"><span><span class="tnum">' + i.qty + '×</span> ' + esc(i.nama) + (i.tipe_penjualan === 'Pre-Order' ? ' <span class="text-xs text-ink-2">(PO)</span>' : '') + '</span><span class="tnum">' + UI.rp(i.subtotal) + '</span></li>'; }).join('') + '</ul>' +
      '<div class="border-t divider mt-2 pt-2 grid gap-1 text-sm">' + (o.dp_amount ? '<div class="flex justify-between"><span class="text-ink-2">DP (' + o.dp_percent + '%)</span><span class="tnum">' + UI.rp(o.dp_amount) + '</span></div>' : '') +
      (o.refund_amount ? '<div class="flex justify-between"><span class="text-ink-2">Pengembalian</span><span class="tnum">' + UI.rp(o.refund_amount) + '</span></div>' : '') +
      '<div class="flex justify-between font-semibold"><span>Total</span><span class="tnum">' + UI.rp(o.total) + '</span></div></div></div>' +
      '<div><h3 class="font-heading text-lg font-semibold mb-2">Riwayat</h3><ol class="timeline">' + o.history.slice().reverse().map(function (h) {
        return '<li><div class="font-semibold text-sm">' + esc(h.status) + '</div><div class="text-xs text-ink-2">' + UI.fmtDate(h.ts, true) + (h.oleh ? ' · ' + esc(h.oleh) : '') + (h.pelaku ? ' · ' + esc(h.pelaku) : '') + (h.atas_nama ? ' · atas nama ' + esc(h.atas_nama) : '') + '</div>' + (h.catatan ? '<div class="text-xs">' + esc(h.catatan) + '</div>' : '') + '</li>';
      }).join('') + '</ol></div></div>';
  }

  /** Kirim aksi → server mengembalikan pesanan terbaru → gambar ulang detail & daftar. */
  async function act(m, action, data, okMsg, btn) {
    if (btn) UI.busyBtn(btn, true, 'Memproses…');
    var res = await App.api(action, data);
    if (btn) UI.busyBtn(btn, false);
    if (!res.success) {
      UI.toast(res.message, 'err', 5000);
      if (/sudah berubah|sudah diproses/.test(res.message || '')) reload(m);       // data di layar sudah usang
      return null;
    }
    var o = res.data.order; show(m, o);
    var i = O.list.findIndex(function (x) { return x.order_no === o.order_no; });
    if (i > -1) { Object.keys(O.list[i]).forEach(function (k) { if (o[k] !== undefined) O.list[i][k] = o[k]; }); if (O.el) paintOrders(O.el); }
    dropCache(); refreshSoon(); UI.toast(okMsg || res.message || 'Tersimpan.', 'ok');
    return o;
  }
  async function reload(m) {
    var res = await App.api('orderGet', { order_no: m.no }, { silent: true });
    if (res.success) show(m, res.data.order);
  }
  function show(m, o) { m.order = o; m.body.innerHTML = detailHtml(o); }

  function proofInto(box, pid) {
    box.innerHTML = UI.loading('Memuat bukti…');
    App.api('paymentProofView', { payment_id: pid }, { silent: true }).then(function (r) {
      if (!r.success) { box.innerHTML = '<div class="p-4 text-sm text-center text-ink-2">' + esc(r.message) + '</div>'; return; }
      box.innerHTML = '<img class="proof-img" alt="Bukti pembayaran" src="' + r.data.data_url + '">';
    });
  }

  function verifyModal(m, o, p) {
    var rest = (o.ops && o.ops.remaining) || 0;
    var vm = UI.modal({
      title: 'Periksa bukti pembayaran', wide: true,
      body: '<div class="grid md:grid-cols-[1fr_300px] gap-4"><div class="rounded-lg bg-tint min-h-52 grid place-items-center overflow-hidden" data-img></div>' +
        '<form novalidate data-vf class="grid gap-3 content-start"><dl class="kv" style="grid-template-columns:6rem 1fr"><dt>Pesanan</dt><dd class="font-mono text-xs break-all">' + esc(o.order_no) + '</dd><dt>Jenis</dt><dd>' + esc(p.tipe) + ' · ' + esc(p.metode) + '</dd><dt>Sisa tagihan</dt><dd class="tnum font-semibold">' + UI.rp(rest) + '</dd></dl>' +
        UI.field({ id: 'vf-nominal', label: 'Nominal diterima (Rp)', type: 'number', value: Math.min(p.nominal, rest) || p.nominal, inputmode: 'numeric', min: 1, hint: 'Sesuaikan bila yang ditransfer berbeda dari tagihan.' }) +
        UI.field({ id: 'vf-note', label: 'Catatan', maxlength: 150, placeholder: 'Wajib bila ditolak, mis. “Nominal kurang”' }) +
        '<div data-form-error></div><div class="grid grid-cols-2 gap-2"><button type="button" class="btn btn-outline text-err" data-reject>Tolak</button><button type="submit" class="btn btn-primary">Terima</button></div>' +
        '<div class="hint">Pelanggan melihat alasan penolakan dan bisa mengunggah ulang.</div></form></div>'
    });
    proofInto($('[data-img]', vm.el), p.payment_id);
    var form = $('[data-vf]', vm.el);
    async function send(decision, btn) {
      UI.clearErrors(form);
      var note = $('#vf-note', form).value.trim(), nom = $('#vf-nominal', form).value.trim();
      if (decision === 'reject' && note.length < 3) return UI.fieldError(form, 'vf-note', 'Isi alasan penolakan (minimal 3 huruf).');
      var data = { payment_id: p.payment_id, decision: decision, catatan: note };
      if (decision === 'approve') { if (!/^\d+$/.test(nom) || Number(nom) < 1) return UI.fieldError(form, 'vf-nominal', 'Isi nominal dengan angka.'); data.nominal = Number(nom); }
      var r = await act(m, 'paymentVerify', data, decision === 'approve' ? 'Pembayaran diterima.' : 'Bukti ditolak.', btn);
      if (r) vm.close(); else if (btn && !vm.el.isConnected) return;
    }
    form.addEventListener('submit', function (e) { e.preventDefault(); send('approve', $('button[type=submit]', form)); });
    $('[data-reject]', form).addEventListener('click', function (e) { send('reject', e.currentTarget); });
  }

  function recordModal(m, o) {
    var op = o.ops, methods = (S.settings && S.settings.payment_methods && S.settings.payment_methods.length) ? S.settings.payment_methods : ['Cash', 'QRIS', 'Manual Transfer'];
    var vm = UI.modal({
      title: 'Catat pembayaran',
      body: '<form novalidate data-rf class="grid gap-4"><div class="note note-info">' + UI.icon('info', 18, 'shrink-0 mt-0.5') + '<span>Dipakai untuk pembayaran tunai atau transfer yang sudah Anda cek sendiri. Langsung tercatat <b>terverifikasi</b>.</span></div>' +
        '<div class="flex justify-between text-sm"><span class="text-ink-2">Sisa tagihan</span><b class="tnum">' + UI.rp(op.remaining) + '</b></div>' +
        UI.field({ id: 'rf-nominal', label: 'Nominal (Rp)', type: 'number', required: true, value: op.remaining, inputmode: 'numeric', min: 1, max: op.remaining }) +
        UI.select({ id: 'rf-metode', label: 'Metode', value: o.metode_bayar, options: methods }) +
        UI.field({ id: 'rf-note', label: 'Catatan', maxlength: 150, placeholder: 'opsional' }) +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">Simpan pembayaran</button></div></form>'
    });
    var form = $('[data-rf]', vm.el);
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var raw = $('#rf-nominal', form).value.trim(), n = Number(raw);
      if (!/^\d+$/.test(raw) || n < 1) return UI.fieldError(form, 'rf-nominal', 'Isi nominal dengan angka.');
      if (n > op.remaining) return UI.fieldError(form, 'rf-nominal', 'Melebihi sisa tagihan (' + UI.rp(op.remaining) + ').');
      var r = await act(m, 'paymentRecord', { order_no: o.order_no, nominal: n, metode: $('#rf-metode', form).value, catatan: $('#rf-note', form).value.trim() }, 'Pembayaran dicatat.', $('button[type=submit]', form));
      if (r) vm.close();
    });
  }

  function cancelModal(m, o) {
    var op = o.ops, hasPaid = op.paid > 0;
    var vm = UI.modal({
      title: 'Batalkan pesanan',
      body: '<form novalidate data-cf class="grid gap-4"><div class="note note-warn">' + UI.icon('alert', 18, 'shrink-0 mt-0.5') + '<span>Pesanan <b>' + esc(o.order_no) + '</b> akan dibatalkan. Stok Ready Stock dikembalikan otomatis. Tindakan ini tidak dapat diurungkan.</span></div>' +
        UI.field({ id: 'cf-alasan', label: 'Alasan pembatalan', required: true, maxlength: 200, placeholder: 'mis. Stok rusak / Pelanggan meminta batal' }) +
        (hasPaid ? UI.field({ id: 'cf-refund', label: 'Pengembalian dana (Rp)', type: 'number', value: String(op.refund_suggest || 0), inputmode: 'numeric', min: 0, max: op.paid, hint: 'Sudah dibayar ' + UI.rp(op.paid) + '. Isi 0 bila tanpa pengembalian. Pengembaliannya sendiri Anda transfer manual.' }) : '') +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Tidak jadi</button><button type="submit" class="btn btn-danger">Batalkan pesanan</button></div></form>'
    });
    var form = $('[data-cf]', vm.el);
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var alasan = $('#cf-alasan', form).value.trim(); if (alasan.length < 3) return UI.fieldError(form, 'cf-alasan', 'Isi alasan (minimal 3 huruf).');
      var data = { order_no: o.order_no, alasan: alasan };
      if (hasPaid) {
        var raw = $('#cf-refund', form).value.trim(), n = Number(raw);
        if (!/^\d+$/.test(raw)) return UI.fieldError(form, 'cf-refund', 'Isi dengan angka (0 bila tanpa pengembalian).');
        if (n > op.paid) return UI.fieldError(form, 'cf-refund', 'Tidak boleh melebihi ' + UI.rp(op.paid) + '.');
        data.refund = n;
      }
      var r = await act(m, 'orderCancelStaff', data, 'Pesanan dibatalkan.', $('button[type=submit]', form));
      if (r) vm.close();
    });
  }

  function scheduleModal(m, o) {
    var today = new Date(); today = today.getFullYear() + '-' + ('0' + (today.getMonth() + 1)).slice(-2) + '-' + ('0' + today.getDate()).slice(-2);
    var vm = UI.modal({
      title: 'Ubah jadwal Pre-Order',
      body: '<form novalidate data-sf class="grid gap-4"><div class="flex justify-between text-sm"><span class="text-ink-2">Jadwal sekarang</span><b>' + ui().fmtYmd(o.po_tanggal_target) + '</b></div>' +
        UI.field({ id: 'sc-date', label: 'Tanggal baru', type: 'date', required: true, value: o.po_tanggal_target, min: today }) +
        UI.field({ id: 'sc-alasan', label: 'Alasan', maxlength: 150, placeholder: 'mis. Permintaan pelanggan' }) +
        '<div class="hint">Kuota tanggal tujuan diperiksa. Pelanggan tidak otomatis diberi tahu — hubungi lewat WhatsApp bila perlu.</div>' +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">Simpan jadwal</button></div></form>'
    });
    var form = $('[data-sf]', vm.el);
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var t = $('#sc-date', form).value; if (!t) return UI.fieldError(form, 'sc-date', 'Pilih tanggal.');
      var r = await act(m, 'poSchedule', { order_no: o.order_no, tanggal: t, alasan: $('#sc-alasan', form).value.trim() }, 'Jadwal diubah.', $('button[type=submit]', form));
      if (r) vm.close();
    });
  }

  async function openOrder(no) {
    var m = UI.modal({ title: 'Pesanan ' + no, wide: true, body: UI.loading('Memuat detail…') });
    m.no = no;
    m.body.addEventListener('click', async function (e) {
      var o = m.order; if (!o) return;
      var b;
      if ((b = e.target.closest('[data-status]'))) {
        var note = ($('#op-note', m.body) || {}).value || '';
        return act(m, 'orderStatusSet', { order_no: o.order_no, status: b.dataset.status, from: o.status, catatan: note.trim() }, 'Status diubah ke “' + b.dataset.status + '”.', b);
      }
      if ((b = e.target.closest('[data-verify]'))) { var p = o.payments.find(function (x) { return x.payment_id === b.dataset.verify; }); if (p) verifyModal(m, o, p); return; }
      if ((b = e.target.closest('[data-proof]'))) {
        var pm = UI.modal({ title: 'Bukti pembayaran', body: '<div class="rounded-lg bg-tint min-h-40 grid place-items-center overflow-hidden" data-img></div>' });
        return proofInto($('[data-img]', pm.el), b.dataset.proof);
      }
      if (e.target.closest('[data-record]')) return recordModal(m, o);
      if (e.target.closest('[data-cancel]')) return cancelModal(m, o);
      if (e.target.closest('[data-schedule]')) return scheduleModal(m, o);
      if ((b = e.target.closest('[data-receive]'))) {
        var ok = await UI.confirm({ title: 'Tandai diterima?', message: 'Gunakan bila pelanggan sudah menerima pesanannya. Tercatat atas nama pelanggan oleh Anda.', okText: 'Ya, sudah diterima' });
        if (ok) act(m, 'orderReceiveStaff', { order_no: o.order_no }, 'Pesanan ditandai diterima.', b);
      }
    });
    var res = await App.api('orderGet', { order_no: no });
    if (!res.success) { m.body.innerHTML = UI.empty({ icon: 'alert', title: 'Tidak dapat dibuka', text: res.message }); return; }
    show(m, res.data.order);
  }
  App.openStaffOrder = openOrder;

  Router.register('admin/orders', {
    access: ['admin', 'employee'], layout: 'admin', title: 'Pesanan',
    template: function () {
      return '<div class="max-w-6xl grid gap-4"><div class="flex flex-wrap items-end justify-between gap-3"><div><h1 class="font-heading text-2xl sm:text-3xl font-semibold">Pesanan</h1><p class="text-sm text-ink-2" data-count aria-live="polite">&nbsp;</p></div>' +
        '<div class="flex flex-wrap items-center gap-2">' + App.Export.bar() + '<button type="button" class="btn btn-outline" data-reload>' + UI.icon('refresh', 18) + 'Segarkan</button></div></div>' +
        '<div class="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" data-quick role="group" aria-label="Filter cepat"></div>' +
        '<div class="card p-3 grid sm:grid-cols-[1fr_auto_auto_auto] gap-2"><div class="relative"><span class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-2 pointer-events-none">' + UI.icon('search', 18) + '</span><input type="search" class="input pl-10" placeholder="Cari nomor, nama, atau WhatsApp…" aria-label="Cari pesanan" data-q maxlength="60"></div>' +
        '<select class="select" aria-label="Status" data-f="status"><option value="">Semua status</option>' + STATUSES.map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select>' +
        '<select class="select" aria-label="Jenis" data-f="jenis"><option value="">Ready &amp; PO</option><option value="Ready">Ready Stock</option><option value="PO">Pre-Order</option></select>' +
        '<select class="select" aria-label="Urutan" data-f="sort"><option value="">Terbaru dulu</option><option value="target">Tanggal PO terdekat</option></select></div>' +
        '<div class="card overflow-hidden hidden md:block" data-tablewrap hidden><div class="overflow-x-auto"><table class="tbl"><thead><tr><th>Pesanan</th><th>Pelanggan</th><th>Jenis</th><th>Total</th><th>Status</th></tr></thead><tbody data-rows></tbody></table></div></div>' +
        '<div class="grid gap-3 md:hidden" data-cards hidden></div><div class="card" data-empty hidden></div></div>';
    },
    init: function (el) {
      O = { list: [], total: 0, counts: { all: 0, by_status: {}, pay_wait: 0, late: 0 }, q: '', status: '', jenis: '', sort: '', quick: 'all', el: el };
      App.Export.bind($('[data-export-bar]', el), ordersSpec);
      el.addEventListener('click', function (e) {
        var r = e.target.closest('[data-order]'); if (r) return openOrder(r.dataset.order);
        var q = e.target.closest('[data-q-key]');
        if (q) { O.quick = q.dataset.qKey; if (O.quick !== 'all') { O.status = ''; $('[data-f=status]', el).value = ''; } loadOrders(el); paintQuick(el); return; }
        if (e.target.closest('[data-reload]')) { var b = e.target.closest('[data-reload]'); UI.busyBtn(b, true, 'Memuat…'); loadOrders(el, true).then(function () { UI.busyBtn(b, false); if (App.Notif) App.Notif.refresh(true); }); }
      });
      el.addEventListener('keydown', function (e) { var r = e.key === 'Enter' && e.target.closest('tr[data-order]'); if (r) openOrder(r.dataset.order); });
      $('[data-q]', el).addEventListener('input', App.debounce(function (e) { O.q = e.target.value.trim(); loadOrders(el); }, 300));
      $$('[data-f]', el).forEach(function (s) { s.addEventListener('change', function () { O[s.dataset.f] = s.value; if (s.dataset.f === 'status' && s.value) O.quick = 'all'; loadOrders(el); paintQuick(el); }); });
    },
    show: function (el, params) {
      O.el = el; paintQuick(el); loadOrders(el);
      if (params && params.no) openOrder(String(params.no).toUpperCase());           // tautan dari notifikasi: #/admin/orders?no=ORD-…
    }
  });
})();
