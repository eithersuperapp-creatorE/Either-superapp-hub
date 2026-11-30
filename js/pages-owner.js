/**
 * pages-owner.js — Dasbor Owner (ringkasan lintas modul) dan Aktivitas Karyawan.
 * Khusus peran Owner, hanya membaca. Semua angka dihitung server (Owner.gs); layar ini menyajikan dan mengekspor.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;
  var $ = UI.$;

  function errBox(r) { return UI.empty({ icon: 'alert', title: 'Gagal memuat', text: r.message, html: '<button type="button" class="btn btn-primary" data-reload>Coba lagi</button>' }); }

  // ---------- tanggal (WIB) ----------
  function ymd(d) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
  function today() { return ymd(new Date()); }
  function addDays(s, n) { var d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function monthStart(s) { return s.slice(0, 8) + '01'; }
  function monthEnd(s) { var d = new Date(s.slice(0, 8) + '01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1, 0); return d.toISOString().slice(0, 10); }
  function prevMonth(s) { var d = new Date(s.slice(0, 8) + '01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1, 1); return d.toISOString().slice(0, 10); }
  var PRESETS = [['bulan', 'Bulan ini'], ['30', '30 hari terakhir'], ['lalu', 'Bulan lalu'], ['tahun', 'Tahun ini'], ['kustom', 'Kustom']];
  function range(preset, cur) {
    var t = today();
    if (preset === '30') return { from: addDays(t, -29), to: t };
    if (preset === 'lalu') { var pm = prevMonth(t); return { from: pm, to: monthEnd(pm) }; }
    if (preset === 'tahun') return { from: t.slice(0, 4) + '-01-01', to: t };
    if (preset === 'kustom') return cur;
    return { from: monthStart(t), to: t };
  }
  function periodBar(F, pfx) {
    return '<div class="flex flex-wrap items-end gap-2">' +
      UI.select({ id: pfx + '-preset', label: 'Periode', value: F.preset, cls: 'w-48', options: PRESETS.map(function (p) { return { value: p[0], label: p[1] }; }) }) +
      '<div data-custom class="' + (F.preset === 'kustom' ? 'flex' : 'hidden') + ' flex-wrap items-end gap-2">' + UI.field({ id: pfx + '-from', label: 'Dari', type: 'date', value: F.from, cls: 'w-40' }) + UI.field({ id: pfx + '-to', label: 'Sampai', type: 'date', value: F.to, cls: 'w-40' }) + '</div></div>';
  }
  function bindPeriod(el, F, pfx, onChange) {
    el.addEventListener('change', function (e) {
      var id = e.target.id;
      if (id === pfx + '-preset') {
        F.preset = e.target.value; var r = range(F.preset, { from: F.from, to: F.to }); F.from = r.from; F.to = r.to;
        var c = $('[data-custom]', el); c.classList.toggle('hidden', F.preset !== 'kustom'); c.classList.toggle('flex', F.preset === 'kustom');
        $('#' + pfx + '-from', el).value = F.from; $('#' + pfx + '-to', el).value = F.to;
        if (F.preset !== 'kustom') onChange();
      } else if (id === pfx + '-from' || id === pfx + '-to') {
        var f = $('#' + pfx + '-from', el).value, t = $('#' + pfx + '-to', el).value;
        if (!f || !t) return;
        if (f > t) return UI.toast('Tanggal awal tidak boleh setelah tanggal akhir.', 'warn');
        F.from = f; F.to = t; onChange();
      }
    });
  }
  function rangeLabel(F) { return UI.fmtDate(F.from) + ' – ' + UI.fmtDate(F.to); }

  // ---------- grafik batang bertumpuk (SVG) ----------
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  function tickLabel(k) { return k.length === 7 ? MON[Number(k.slice(5)) - 1] + ' ' + k.slice(2, 4) : String(Number(k.slice(8))) + ' ' + MON[Number(k.slice(5, 7)) - 1]; }
  function compact(n) {
    var a = Math.abs(n), s = n < 0 ? '-' : '';
    if (a >= 1e9) return s + (a / 1e9).toFixed(a >= 1e10 ? 0 : 1).replace('.', ',') + ' M';
    if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace('.', ',') + ' jt';
    if (a >= 1e3) return s + Math.round(a / 1e3) + ' rb';
    return s + a;
  }
  function niceScale(v) {
    if (v <= 0) return { step: 250, n: 4 };
    var raw = v / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
    return { step: step, n: Math.ceil(v / step - 1e-9) };
  }
  /** layers: [{ key, label, color }] ditumpuk dari bawah; rows: [{ key, <layer.key>: angka }] */
  function stacked(rows, layers, width, fmt, aria) {
    var W = Math.max(300, Math.round(width || 720)), H = 230, L = 46, R = 8, T = 10, B = 28, n = rows.length;
    var sc = niceScale(Math.max.apply(null, rows.map(function (r) { return layers.reduce(function (a, l) { return a + (r[l.key] || 0); }, 0); }).concat([0]))), max = sc.step * sc.n;
    var iw = W - L - R, ih = H - T - B, step = iw / n, bw = Math.max(2, Math.min(26, step * 0.6)), g = '', i;
    for (i = 0; i <= sc.n; i++) {
      var y = T + ih - ih * i / sc.n;
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="currentColor" stroke-opacity="' + (i ? '.12' : '.35') + '"/>' +
        '<text x="' + (L - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".7">' + compact(sc.step * i) + '</text>';
    }
    var every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - L) / 56)))), bars = '';
    rows.forEach(function (r, ix) {
      var cx = L + step * ix + step / 2, tip = tickLabel(r.key);
      layers.forEach(function (l) { var v = r[l.key] || 0; if (v) tip += ' · ' + l.label + ' ' + fmt(v); });
      var yb = T + ih;
      bars += '<g><title>' + esc(tip) + '</title>';
      layers.forEach(function (l) {
        var v = r[l.key] || 0, h = Math.max(ih * v / max, v ? 1 : 0); if (!v) return;
        yb -= h; bars += '<rect x="' + (cx - bw / 2) + '" y="' + yb + '" width="' + bw + '" height="' + h + '" fill="' + l.color + '"/>';
      });
      bars += '</g>';
      if (ix % every === 0) bars += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity=".7">' + tickLabel(r.key) + '</text>';
    });
    return '<div><svg viewBox="0 0 ' + W + ' ' + H + '" class="w-full text-ink" role="img" aria-label="' + esc(aria) + '">' + g + bars + '</svg></div>' +
      '<div class="flex flex-wrap gap-4 text-xs text-ink-2 mt-2">' + layers.map(function (l) { return '<span class="inline-flex items-center gap-1.5"><i class="inline-block w-3 h-3 rounded-sm" style="background:' + l.color + '"></i>' + esc(l.label) + '</span>'; }).join('') + '</div>';
  }

  function bars(title, list, empty, fmt) {
    var total = list.reduce(function (n, x) { return n + x.jumlah; }, 0), max = Math.max.apply(null, list.map(function (x) { return x.jumlah; }).concat([1]));
    return '<section class="card p-4 grid gap-2 content-start min-w-0"><h3 class="font-heading text-lg font-semibold">' + esc(title) + '</h3>' +
      (list.length ? list.map(function (x) {
        return '<div><div class="flex justify-between gap-2 text-sm"><span class="min-w-0 truncate">' + esc(x.nama) + '</span><span class="tnum font-semibold shrink-0">' + (fmt ? fmt(x.jumlah) : UI.num(x.jumlah)) + '</span></div>' +
          '<div class="h-2 rounded-full bg-tint mt-1 overflow-hidden"><div class="h-2 rounded-full" style="width:' + Math.round(x.jumlah / max * 100) + '%;background:var(--primary)"></div></div></div>';
      }).join('') : '<p class="text-sm text-ink-2">' + esc(empty) + '</p>') +
      (total && !fmt ? '<p class="text-xs text-ink-2">Total ' + UI.num(total) + '</p>' : '') + '</section>';
  }
  function stat(label, value, icon, note, cls) {
    return '<div class="card p-3.5 min-w-0"><div class="text-xs font-semibold text-ink-2 flex items-center gap-1.5">' + UI.icon(icon, 14, 'text-primary') + esc(label) + '</div>' +
      '<div class="font-heading text-xl sm:text-2xl font-semibold tnum mt-1.5 break-words ' + (cls || '') + '">' + value + '</div>' + (note ? '<div class="text-xs text-ink-2 mt-0.5">' + note + '</div>' : '') + '</div>';
  }
  var ROLE_ID = { owner: 'Owner', admin: 'Admin', cashier: 'Cashier', employee: 'Employee' };
  function roleLabel(r) { return App.label(r) || ROLE_ID[r] || r; }

  // ============================================================
  // DASBOR OWNER
  // ============================================================
  var D = { preset: 'bulan', from: monthStart(today()), to: today(), d: null, el: null };

  function paintDash(el, d) {
    D.d = d;
    var box = $('[data-dash]', el); if (!box) return;
    var k = d.keuangan, kn = d.kanal.total, pe = d.pesanan, po = d.poin, me = d.member, ev = d.event, ar = d.artikel;
    var w = (box.clientWidth || 760) - 34, onl = kn.online + kn.offline + kn.lain;
    var share = onl > 0 ? Math.round(kn.online / onl * 100) : 0;
    box.innerHTML = '<div class="grid grid-cols-1 gap-4">' +
      '<div class="grid grid-cols-2 lg:grid-cols-4 gap-3">' +
      stat('Pendapatan', UI.rp(k.pendapatan), 'wallet') + stat('Pengeluaran', UI.rp(k.pengeluaran), 'receipt') +
      stat('Laba', UI.rp(k.laba), 'chart', '', k.laba < 0 ? 'text-err' : '') + stat('Transaksi', UI.num(k.transaksi), 'list') + '</div>' +
      '<section class="card p-4 min-w-0"><div class="flex flex-wrap items-center justify-between gap-2 mb-2"><h3 class="font-heading text-lg font-semibold">Penjualan online vs offline</h3>' +
      '<span class="text-xs text-ink-2">' + (d.gran === 'month' ? 'per bulan' : 'per hari') + ' · ' + esc(rangeLabel(D)) + '</span></div>' +
      (onl > 0 ? '<div class="grid sm:grid-cols-3 gap-3 mb-3 text-sm"><div><div class="text-xs text-ink-2">Online (toko)</div><div class="font-semibold tnum">' + UI.rp(kn.online) + '</div></div>' +
        '<div><div class="text-xs text-ink-2">Offline (kasir)</div><div class="font-semibold tnum">' + UI.rp(kn.offline) + '</div></div>' +
        '<div><div class="text-xs text-ink-2">Community & Event</div><div class="font-semibold tnum">' + UI.rp(kn.lain) + '</div></div></div>' +
        stacked(d.kanal.series, [{ key: 'offline', label: 'Offline (kasir)', color: 'var(--primary)' }, { key: 'online', label: 'Online (toko)', color: 'var(--accent)' }, { key: 'lain', label: 'Community & Event', color: 'var(--butter)' }], w, UI.rp, 'Grafik batang pendapatan per kanal pada periode ini; online ' + share + ' persen') :
        UI.empty({ icon: 'chart', title: 'Belum ada pendapatan', text: 'Tidak ada pendapatan pada periode ini.' })) + '</section>' +
      '<div class="grid md:grid-cols-3 gap-3">' +
      bars('Pendapatan per modul', k.per_modul.map(function (x) { return { nama: x.nama, jumlah: x.nominal }; }).filter(function (x) { return x.jumlah > 0; }), 'Belum ada pendapatan.', UI.rp) +
      bars('Pendapatan per metode', k.per_metode.map(function (x) { return { nama: x.nama, jumlah: x.nominal }; }).filter(function (x) { return x.jumlah > 0; }), 'Belum ada pendapatan.', UI.rp) +
      bars('Pengeluaran per kategori', k.per_kategori.map(function (x) { return { nama: x.nama, jumlah: x.nominal }; }).filter(function (x) { return x.jumlah > 0; }), 'Belum ada pengeluaran.', UI.rp) + '</div>' +

      '<div class="grid grid-cols-2 lg:grid-cols-4 gap-3">' +
      stat('Pesanan online', UI.num(pe.total), 'receipt', UI.num(pe.terbuka_sekarang) + ' masih berjalan sekarang') +
      stat('Member', UI.num(me.total), 'users', '+' + UI.num(me.baru) + ' baru pada periode') +
      stat('Poin diberikan', UI.num(po.diberikan), 'star', UI.num(po.ditukar) + ' ditukar · ' + UI.num(po.beredar) + ' beredar') +
      stat('Artikel terbit', UI.num(ar.terbit_periode), 'list', UI.num(ar.draft) + ' draft') + '</div>' +

      '<div class="grid md:grid-cols-2 gap-3">' +
      bars('Pesanan online per status', pe.status, 'Belum ada pesanan pada periode ini.') +
      bars('Poin diberikan per kanal', po.per_channel, 'Belum ada poin diberikan.') + '</div>' +

      '<section class="card p-4 grid gap-3 min-w-0"><h3 class="font-heading text-lg font-semibold">' + esc(App.label('customer', 'Community')) + ' & kode redeem</h3>' +
      '<div class="grid sm:grid-cols-4 gap-3 text-sm"><div><div class="text-xs text-ink-2">Aktif</div><div class="font-semibold tnum">' + UI.num(me.community_aktif) + '</div></div>' +
      '<div><div class="text-xs text-ink-2">Kedaluwarsa</div><div class="font-semibold tnum">' + UI.num(me.community_kedaluwarsa) + '</div></div>' +
      '<div><div class="text-xs text-ink-2">Pengajuan menunggu</div><div class="font-semibold tnum">' + UI.num(me.pengajuan_pending) + '</div></div>' +
      '<div><div class="text-xs text-ink-2">Kode ditebus</div><div class="font-semibold tnum">' + UI.num(me.klaim_kode) + '</div></div></div>' +
      (me.per_kode.length ? '<ul class="grid gap-1 text-sm">' + me.per_kode.map(function (c) { return '<li class="flex justify-between gap-2 border-b divider last:border-0 py-1"><span class="min-w-0 truncate">' + esc(c.nama) + '</span><span class="tnum font-semibold">' + UI.num(c.klaim) + '×</span></li>'; }).join('') + '</ul>' : '') + '</section>' +

      '<section class="card p-4 grid gap-2 min-w-0"><div class="flex flex-wrap justify-between gap-2"><h3 class="font-heading text-lg font-semibold">Event pada periode</h3><span class="text-sm text-ink-2 tnum">' + UI.num(ev.terdaftar) + ' terdaftar · ' + UI.num(ev.hadir) + ' hadir</span></div>' +
      (ev.list.length ? '<div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-xs text-ink-2 border-b divider"><th class="py-2 pr-3 font-semibold">Event</th><th class="py-2 pr-3 font-semibold">Mulai</th><th class="py-2 pr-3 font-semibold text-right">Kuota</th><th class="py-2 pr-3 font-semibold text-right">Terdaftar</th><th class="py-2 font-semibold text-right">Hadir</th></tr></thead><tbody>' +
        ev.list.map(function (e) { return '<tr class="border-b divider last:border-0"><td class="py-2 pr-3 min-w-[9rem]">' + esc(e.judul) + '</td><td class="py-2 pr-3 whitespace-nowrap">' + esc(UI.fmtDate(e.mulai)) + '</td><td class="py-2 pr-3 text-right tnum">' + (e.kuota ? UI.num(e.kuota) : '∞') + '</td><td class="py-2 pr-3 text-right tnum">' + UI.num(e.terdaftar) + '</td><td class="py-2 text-right tnum">' + UI.num(e.hadir) + '</td></tr>'; }).join('') + '</tbody></table></div>' :
        '<p class="text-sm text-ink-2">Tidak ada event pada periode ini.</p>') + '</section>' +

      '<div class="grid md:grid-cols-2 gap-3">' + bars('Artikel terbit per penulis', ar.per_penulis, 'Belum ada artikel terbit pada periode ini.') +
      '<section class="card p-4 grid gap-2 content-start"><h3 class="font-heading text-lg font-semibold">Artikel 6 bulan terakhir</h3>' + stacked(ar.enam_bulan.map(function (x) { return { key: x.key, jumlah: x.jumlah }; }), [{ key: 'jumlah', label: 'Artikel terbit', color: 'var(--primary)' }], Math.max(280, w / 2 - 10), UI.num, 'Grafik jumlah artikel terbit enam bulan terakhir') + '</section></div>' +

      '<section class="card p-4 grid gap-2"><div class="flex flex-wrap items-center justify-between gap-2"><h3 class="font-heading text-lg font-semibold">Tim</h3><a href="#/owner/team" class="btn btn-outline btn-sm">Lihat aktivitas karyawan</a></div>' +
      teamTable(d.tim) + '</section></div>';
  }

  function teamTable(tim) {
    var rows = tim.filter(function (t) { return t.role !== 'owner'; });
    if (!rows.length) return '<p class="text-sm text-ink-2">Belum ada akun staf.</p>';
    return '<div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-xs text-ink-2 border-b divider"><th class="py-2 pr-3 font-semibold">Nama</th><th class="py-2 pr-3 font-semibold">Peran</th><th class="py-2 pr-3 font-semibold text-right">Aksi</th><th class="py-2 pr-3 font-semibold text-right">Transaksi kasir</th><th class="py-2 pr-3 font-semibold text-right">Omzet kasir</th><th class="py-2 font-semibold">Terakhir aktif</th></tr></thead><tbody>' +
      rows.map(function (t) {
        return '<tr class="border-b divider last:border-0"><td class="py-2 pr-3 font-semibold">' + esc(t.nama) + '</td><td class="py-2 pr-3">' + esc(roleLabel(t.role)) + '</td><td class="py-2 pr-3 text-right tnum">' + UI.num(t.aksi) + '</td><td class="py-2 pr-3 text-right tnum">' + UI.num(t.pos_trx) + '</td><td class="py-2 pr-3 text-right tnum">' + UI.rp(t.pos_omzet) + '</td><td class="py-2 whitespace-nowrap text-ink-2">' + (t.terakhir ? esc(UI.ago(t.terakhir)) : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function dashSpec() {
    var d = D.d, k = d.keuangan, kn = d.kanal.total, pe = d.pesanan, po = d.poin, me = d.member, ev = d.event, ar = d.artikel;
    function kv(rows, type) { return { columns: [{ key: 'a', label: 'Indikator', w: 3 }, { key: 'b', label: 'Nilai', type: type || 'int', w: 2 }], rows: rows.map(function (r) { return { a: r[0], b: r[1] }; }) }; }
    var sec = [];
    sec.push(Object.assign({ name: 'Keuangan', heading: 'Ringkasan keuangan' }, kv([['Pendapatan', k.pendapatan], ['Pengeluaran', k.pengeluaran], ['Laba', k.laba], ['Penjualan online (toko)', kn.online], ['Penjualan offline (kasir)', kn.offline], ['Community & Event', kn.lain]], 'rp')));
    sec.push({ name: 'Kanal', heading: 'Pendapatan per kanal (' + (d.gran === 'month' ? 'bulanan' : 'harian') + ')', columns: [{ get: function (r) { return tickLabel(r.key); }, label: 'Periode' }, { key: 'online', label: 'Online', type: 'rp' }, { key: 'offline', label: 'Offline', type: 'rp' }, { key: 'lain', label: 'Community & Event', type: 'rp' }], rows: d.kanal.series,
      total: { label: 'Jumlah', values: { online: kn.online, offline: kn.offline, lain: kn.lain } } });
    sec.push({ name: 'Per modul', heading: 'Pendapatan per modul', columns: [{ key: 'nama', label: 'Modul', w: 3 }, { key: 'nominal', label: 'Pendapatan', type: 'rp', w: 2 }], rows: k.per_modul });
    sec.push({ name: 'Per kategori', heading: 'Pengeluaran per kategori', columns: [{ key: 'nama', label: 'Kategori', w: 3 }, { key: 'nominal', label: 'Pengeluaran', type: 'rp', w: 2 }], rows: k.per_kategori });
    sec.push(Object.assign({ name: 'Operasional', heading: 'Ringkasan operasional' }, kv([
      ['Pesanan online pada periode', pe.total], ['Pesanan online masih berjalan sekarang', pe.terbuka_sekarang], ['Member terdaftar', me.total], ['Member baru pada periode', me.baru],
      ['Community aktif', me.community_aktif], ['Community kedaluwarsa', me.community_kedaluwarsa], ['Pengajuan Community menunggu', me.pengajuan_pending], ['Kode redeem ditebus', me.klaim_kode],
      ['Poin diberikan', po.diberikan], ['Poin ditukar', po.ditukar], ['Poin beredar', po.beredar], ['Artikel terbit pada periode', ar.terbit_periode], ['Artikel draft', ar.draft],
      ['Pendaftar event', ev.terdaftar], ['Hadir event', ev.hadir]])));
    sec.push({ name: 'Pesanan', heading: 'Pesanan online per status', columns: [{ key: 'nama', label: 'Status', w: 3 }, { key: 'jumlah', label: 'Jumlah', type: 'int', w: 2 }], rows: pe.status });
    sec.push({ name: 'Event', heading: 'Event pada periode', columns: [{ key: 'judul', label: 'Event', w: 4 }, { get: function (r) { return UI.fmtDate(r.mulai); }, label: 'Mulai', w: 2 }, { key: 'kuota', label: 'Kuota', type: 'int' }, { key: 'terdaftar', label: 'Terdaftar', type: 'int' }, { key: 'hadir', label: 'Hadir', type: 'int' }], rows: ev.list });
    sec.push({ name: 'Tim', heading: 'Aktivitas tim', columns: [{ key: 'nama', label: 'Nama', w: 3 }, { get: function (r) { return roleLabel(r.role); }, label: 'Peran', w: 2 }, { key: 'aksi', label: 'Aksi', type: 'int' }, { key: 'pos_trx', label: 'Transaksi kasir', type: 'int' }, { key: 'pos_omzet', label: 'Omzet kasir', type: 'rp', w: 2 }], rows: d.tim.filter(function (t) { return t.role !== 'owner'; }) });
    return {
      title: 'Dasbor Owner', subtitle: 'Periode ' + rangeLabel(D), filename: 'dasbor-owner', landscape: false,
      kpi: [['Pendapatan', UI.rp(k.pendapatan)], ['Pengeluaran', UI.rp(k.pengeluaran)], ['Laba', UI.rp(k.laba)], ['Transaksi', UI.num(k.transaksi)], ['Pesanan online', UI.num(pe.total)], ['Member baru', UI.num(me.baru)]],
      sections: sec
    };
  }

  function loadDash(el, force) {
    var box = $('[data-dash]', el);
    if (!D.d) box.innerHTML = UI.loading('Menghitung dasbor…');
    return App.api('ownerDashboard', { from: D.from, to: D.to, force: force ? true : undefined }, { silent: !!D.d }).then(function (r) {
      if (!r.success) { if (!D.d) box.innerHTML = errBox(r); else UI.toast(r.message, 'err'); return; }
      paintDash(el, r.data);
    });
  }

  Router.register('owner', {
    access: ['owner'], layout: 'admin', title: 'Dasbor Owner',
    template: function () {
      return '<div class="grid grid-cols-1 gap-5 max-w-5xl"><div class="flex flex-wrap items-start justify-between gap-3"><div><h1 class="font-heading text-2xl font-semibold">Dasbor Owner</h1>' +
        '<p class="text-sm text-ink-2">Ringkasan keuangan, penjualan, poin, Community, event, artikel, dan tim dalam satu layar.</p></div>' +
        '<div class="flex flex-wrap gap-2">' + App.Export.bar() + '<button type="button" class="btn btn-outline btn-sm" data-reload aria-label="Segarkan data">' + UI.icon('refresh', 16) + 'Segarkan</button></div></div>' +
        '<div class="card p-4" data-bar></div><div data-dash class="min-w-0"></div></div>';
    },
    init: function (el) {
      $('[data-bar]', el).innerHTML = periodBar(D, 'ow');
      bindPeriod(el, D, 'ow', function () { D.d = null; loadDash(el); });
      el.addEventListener('click', function (e) { if (e.target.closest('[data-reload]')) loadDash(el, true); });
      App.Export.bind($('[data-export-bar]', el), function () {
        if (!D.d) { UI.toast('Data belum siap.', 'warn'); return null; }
        return dashSpec();
      });
    },
    show: function (el) {
      D.el = el;
      var r = range(D.preset, { from: D.from, to: D.to }); D.from = r.from; D.to = r.to;
      loadDash(el);
    }
  });
  window.addEventListener('resize', App.debounce(function () { if (D.el && D.el.isConnected && !D.el.hidden && D.d) paintDash(D.el, D.d); }, 250));

  // ============================================================
  // AKTIVITAS KARYAWAN
  // ============================================================
  var T = { preset: 'bulan', from: monthStart(today()), to: today(), user: '', modul: '', q: '', d: null };

  function paintTeam(el, d) {
    T.d = d;
    var sel = $('#tm-user', el), cur = T.user;
    sel.innerHTML = '<option value="">Semua karyawan</option>' + d.team.filter(function (t) { return t.role !== 'owner'; }).map(function (t) { return '<option value="' + esc(t.user_id) + '"' + (t.user_id === cur ? ' selected' : '') + '>' + esc(t.nama) + ' · ' + esc(roleLabel(t.role)) + '</option>'; }).join('');
    var rows = d.team.filter(function (t) { return t.role !== 'owner'; });
    $('[data-team]', el).innerHTML = rows.length ? '<div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">' + rows.map(function (t) {
      var mods = Object.keys(t.per_modul || {}).sort(function (a, b) { return t.per_modul[b] - t.per_modul[a]; }).slice(0, 3);
      return '<article class="card p-3.5 grid gap-1.5 min-w-0"><div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="font-semibold truncate">' + esc(t.nama) + '</div><div class="text-xs text-ink-2">' + esc(roleLabel(t.role)) + (t.status && t.status !== 'Active' ? ' · nonaktif' : '') + '</div></div>' +
        '<div class="text-right"><div class="font-heading text-xl font-semibold tnum">' + UI.num(t.aksi) + '</div><div class="text-xs text-ink-2">aksi</div></div></div>' +
        (t.role === 'cashier' || t.pos_trx ? '<div class="text-sm"><span class="tnum font-semibold">' + UI.num(t.pos_trx) + '</span> transaksi kasir · <span class="tnum font-semibold">' + UI.rp(t.pos_omzet) + '</span></div>' : '') +
        (mods.length ? '<div class="flex flex-wrap gap-1">' + mods.map(function (m) { return UI.chip(m + ' ' + t.per_modul[m], 'neutral'); }).join('') + '</div>' : '') +
        '<div class="text-xs text-ink-2">Terakhir aktif: ' + (t.terakhir ? esc(UI.ago(t.terakhir)) : '—') + (t.last_login_at ? ' · masuk ' + esc(UI.ago(t.last_login_at)) : '') + '</div></article>';
    }).join('') + '</div>' : UI.empty({ icon: 'users', title: 'Belum ada akun staf', text: 'Akun Admin, Cashier, dan Employee muncul di sini.' });
    var msel = $('#tm-modul', el);
    if (msel.options.length < 2) msel.innerHTML = '<option value="">Semua modul</option>' + d.per_modul.map(function (m) { return '<option value="' + esc(m.nama) + '">' + esc(m.nama) + ' (' + m.jumlah + ')</option>'; }).join('');
    $('[data-alist]', el).innerHTML = d.list.length ? '<div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-xs text-ink-2 border-b divider"><th class="py-2 pr-3 font-semibold">Waktu</th><th class="py-2 pr-3 font-semibold">Siapa</th><th class="py-2 pr-3 font-semibold">Modul</th><th class="py-2 font-semibold">Aksi</th></tr></thead><tbody>' +
      d.list.map(function (a) {
        return '<tr class="border-b divider last:border-0"><td class="py-2 pr-3 whitespace-nowrap">' + esc(UI.fmtDate(a.ts, true)) + '</td><td class="py-2 pr-3 min-w-[7rem]">' + esc(a.nama) + '<div class="text-xs text-ink-2">' + esc(roleLabel(a.role)) + '</div></td><td class="py-2 pr-3">' + UI.chip(a.modul, 'neutral') + '</td><td class="py-2 min-w-[10rem]">' + esc(a.aksi) + (a.ref || a.detail ? '<div class="text-xs text-ink-2 break-words">' + esc([a.ref, a.detail].filter(Boolean).join(' · ')) + '</div>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="text-xs text-ink-2 mt-2">' + UI.num(d.count) + ' aksi' + (d.truncated ? ' · menampilkan sebagian, persempit periode atau filter' : '') + '</p>' :
      UI.empty({ icon: 'list', title: 'Tidak ada aktivitas', text: 'Tidak ada aksi tercatat pada periode & filter ini.' });
    $('[data-note]', el).textContent = d.catatan || '';
  }
  function loadTeam(el) {
    var box = $('[data-alist]', el); if (!T.d) box.innerHTML = UI.loading('Memuat aktivitas…');
    return App.api('employeeActivity', { from: T.from, to: T.to, user_id: T.user, modul: T.modul, q: T.q }, { silent: !!T.d }).then(function (r) {
      if (!r.success) { box.innerHTML = errBox(r); return; }
      paintTeam(el, r.data);
    });
  }
  function teamSpec() {
    return App.api('employeeActivity', { from: T.from, to: T.to, user_id: T.user, modul: T.modul, q: T.q, full: true }).then(function (r) {
      if (!r.success) throw new Error(r.message);
      var d = r.data;
      return {
        title: 'Aktivitas Karyawan', subtitle: 'Periode ' + rangeLabel(T), filename: 'aktivitas-karyawan', landscape: true,
        kpi: [['Total aksi pada periode', UI.num(d.total)], ['Aksi sesuai filter', UI.num(d.count)]],
        sections: [
          { name: 'Ringkasan', heading: 'Ringkasan per karyawan', columns: [{ key: 'nama', label: 'Nama', w: 3 }, { get: function (t) { return roleLabel(t.role); }, label: 'Peran', w: 2 }, { key: 'aksi', label: 'Aksi', type: 'int' }, { key: 'pos_trx', label: 'Transaksi kasir', type: 'int' }, { key: 'pos_omzet', label: 'Omzet kasir', type: 'rp', w: 2 }, { get: function (t) { return t.terakhir ? UI.fmtDate(t.terakhir, true) : ''; }, label: 'Terakhir aktif', w: 3 }], rows: d.team.filter(function (t) { return t.role !== 'owner'; }) },
          { name: 'Aktivitas', heading: 'Rincian aktivitas', columns: [{ get: function (a) { return UI.fmtDate(a.ts, true); }, label: 'Waktu', w: 3 }, { key: 'nama', label: 'Nama', w: 2 }, { get: function (a) { return roleLabel(a.role); }, label: 'Peran', w: 2 }, { key: 'modul', label: 'Modul', w: 2 }, { key: 'aksi', label: 'Aksi', w: 3 }, { key: 'ref', label: 'Referensi', w: 3 }, { key: 'detail', label: 'Detail', w: 4 }], rows: d.list,
            note: d.truncated ? 'Daftar dibatasi ' + UI.num(d.list.length) + ' aksi terbaru. Persempit periode untuk data lengkap.' : d.catatan }
        ]
      };
    });
  }

  Router.register('owner/team', {
    access: ['owner'], layout: 'admin', title: 'Karyawan',
    template: function () {
      return '<div class="grid grid-cols-1 gap-5 max-w-5xl"><div class="flex flex-wrap items-start justify-between gap-3"><div><h1 class="font-heading text-2xl font-semibold">Aktivitas Karyawan</h1>' +
        '<p class="text-sm text-ink-2">Siapa melakukan apa, kapan. Aksi menambah, mengubah, atau menyetujui data tercatat otomatis.</p></div>' +
        '<div class="flex flex-wrap gap-2">' + App.Export.bar() + '<button type="button" class="btn btn-outline btn-sm" data-reload aria-label="Segarkan data">' + UI.icon('refresh', 16) + 'Segarkan</button></div></div>' +
        '<div class="card p-4 grid gap-3"><div data-bar></div><div class="flex flex-wrap items-end gap-2">' +
        '<div class="grow min-w-[11rem]"><label class="label" for="tm-q">Cari</label><input class="input" id="tm-q" type="search" maxlength="60" placeholder="Nama, aksi, atau referensi" autocomplete="off"></div>' +
        '<div class="w-56"><label class="label" for="tm-user">Karyawan</label><select class="select" id="tm-user"><option value="">Semua karyawan</option></select></div>' +
        '<div class="w-48"><label class="label" for="tm-modul">Modul</label><select class="select" id="tm-modul"><option value="">Semua modul</option></select></div></div></div>' +
        '<div data-team class="min-w-0"></div><section class="card p-4 grid grid-cols-1 gap-2 min-w-0"><h3 class="font-heading text-lg font-semibold">Rincian aktivitas</h3><div data-alist class="min-w-0"></div><p class="text-xs text-ink-2" data-note></p></section></div>';
    },
    init: function (el) {
      $('[data-bar]', el).innerHTML = periodBar(T, 'tm');
      bindPeriod(el, T, 'tm', function () { T.d = null; loadTeam(el); });
      var run = App.debounce(function () { T.q = $('#tm-q', el).value.trim(); loadTeam(el); }, 300);
      el.addEventListener('input', function (e) { if (e.target.id === 'tm-q') run(); });
      el.addEventListener('change', function (e) {
        if (e.target.id === 'tm-user') { T.user = e.target.value; loadTeam(el); } else if (e.target.id === 'tm-modul') { T.modul = e.target.value; loadTeam(el); }
      });
      el.addEventListener('click', function (e) { if (e.target.closest('[data-reload]')) loadTeam(el); });
      App.Export.bind($('[data-export-bar]', el), teamSpec);
    },
    show: function (el) {
      var r = range(T.preset, { from: T.from, to: T.to }); T.from = r.from; T.to = r.to;
      loadTeam(el);
    }
  });
})();
