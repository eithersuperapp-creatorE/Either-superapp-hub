/**
 * pages-investors.js — Investors Hub sisi investor.
 *   #/investor        Landing publik (konten, booklet, konsultasi WhatsApp)
 *   #/portal          Beranda investor
 *   #/portal/laporan  Laporan bulanan (PDF)
 *   #/portal/profit   Profit sharing
 *   #/portal/info     Pengumuman
 *
 * Investor hanya menerima data miliknya: server menentukan identitas dari akun yang masuk, bukan dari parameter di sini.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;
  var $ = UI.$;

  var MON_FULL = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  /** "2026-11" → "November 2026" */
  function periodeLabel(p) { var m = /^(\d{4})-(\d{2})$/.exec(String(p || '')); return m ? MON_FULL[Number(m[2]) - 1] + ' ' + m[1] : String(p || ''); }
  function waLink(n) {
    var d = String(n || '').replace(/\D/g, '');
    if (d.length < 9) return '';
    if (d.charAt(0) === '0') d = '62' + d.slice(1);
    return 'https://wa.me/' + d;
  }
  function errBox(r) { return UI.empty({ icon: 'alert', title: 'Gagal memuat', text: r.message, html: '<button type="button" class="btn btn-primary" data-reload>Coba lagi</button>' }); }
  var PS_KIND = { Final: 'info', Dibayar: 'ok', Draft: 'neutral', Batal: 'err' };

  // ============================================================
  // Berkas laporan: PDF dari server (data URL) → Blob → buka / unduh
  // ============================================================
  function dataUrlToBlob(u) {
    var i = u.indexOf(','), bin = atob(u.slice(i + 1)), n = bin.length, b = new Uint8Array(n);
    for (var k = 0; k < n; k++) b[k] = bin.charCodeAt(k);
    return new Blob([b], { type: 'application/pdf' });
  }
  /** Dipakai juga oleh halaman Admin. */
  async function openReport(report_id, btn) {
    UI.busyBtn(btn, true, 'Membuka…');
    var r = await App.api('investorReportFile', { report_id: report_id });
    UI.busyBtn(btn, false);
    if (!r.success) return UI.toast(r.message, 'err');
    var blob;
    try { blob = dataUrlToBlob(r.data.data_url); } catch (e) { return UI.toast('Berkas laporan rusak.', 'err'); }
    var url = URL.createObjectURL(blob), kb = Math.max(1, Math.round(blob.size / 1024));
    var m = UI.modal({
      title: 'Laporan siap',
      body: '<p class="text-sm text-ink-2 mb-4 break-words">' + esc(r.data.nama) + ' · ' + UI.num(kb) + ' KB</p><div class="flex flex-col sm:flex-row gap-2">' +
        '<a class="btn btn-primary" href="' + url + '" target="_blank" rel="noopener">' + UI.icon('eye', 16) + 'Buka PDF</a>' +
        '<a class="btn btn-outline" href="' + url + '" download="' + esc(r.data.nama) + '">' + UI.icon('download', 16) + 'Unduh</a></div>'
    });
    m.closed.then(function () { setTimeout(function () { URL.revokeObjectURL(url); }, 60000); });
  }
  App.Investor = { openReport: openReport, periodeLabel: periodeLabel };

  // ============================================================
  // LANDING PUBLIK
  // ============================================================
  Router.register('investor', {
    access: 'public', layout: 'customer', title: 'Investor',
    template: function () { return '<div class="max-w-4xl mx-auto grid gap-6" data-land>' + UI.loading('Memuat…') + '</div>'; },
    init: function (el) { el.addEventListener('click', function (e) { if (e.target.closest('[data-reload]')) Router.resolve(); }); },
    show: function (el) {
      var box = $('[data-land]', el);
      App.swr('inv:public', 'investorPublic', {}, function (d) {
        var c = d.content, u = S.user, wa = waLink(d.wa), isInv = u && u.role === 'investor';
        box.innerHTML =
          '<section class="card p-6 sm:p-10 grid gap-4 text-center justify-items-center"><span class="chip chip-blush">' + esc(App.label('investor')) + '</span>' +
          '<h1 class="font-heading text-3xl sm:text-4xl font-semibold max-w-2xl break-words">' + esc(c.headline) + '</h1>' +
          '<p class="text-ink-2 max-w-2xl whitespace-pre-line break-words">' + esc(c.intro) + '</p>' +
          '<div class="flex flex-col sm:flex-row flex-wrap justify-center gap-2 pt-2">' +
          (wa ? '<a class="btn btn-primary" href="' + esc(wa) + '" target="_blank" rel="noopener">' + UI.icon('phone', 16) + esc(c.cta_text) + '</a>' : '') +
          (c.booklet_url ? '<a class="btn btn-outline" href="' + esc(c.booklet_url) + '" target="_blank" rel="noopener">' + UI.icon('download', 16) + 'Lihat booklet</a>' : '') +
          (isInv ? '<a class="btn btn-outline" href="#/portal">' + UI.icon('dashboard', 16) + 'Buka portal</a>' : (!u ? '<a class="btn btn-outline" href="#/login">' + UI.icon('login', 16) + 'Masuk portal investor</a>' : '')) +
          '</div></section>' +
          (c.highlights.length ? '<section aria-label="Keunggulan"><ul class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">' + c.highlights.map(function (h) {
            return '<li class="card p-4 grid gap-1.5 content-start"><div class="w-9 h-9 rounded-full bg-tint text-primary grid place-items-center">' + UI.icon('sparkles', 18) + '</div><h2 class="font-heading text-lg font-semibold break-words">' + esc(h.judul) + '</h2><p class="text-sm text-ink-2 break-words">' + esc(h.teks) + '</p></li>';
          }).join('') + '</ul></section>' : '') +
          '<section class="card p-5 grid gap-2"><h2 class="font-heading text-lg font-semibold">Untuk investor yang sudah bergabung</h2>' +
          '<p class="text-sm text-ink-2">Laporan keuangan bulanan, rincian profit sharing, dan pengumuman tersedia di portal privat. Setiap investor hanya melihat data miliknya.</p></section>';
      }, { fresh: 120000, onError: function (r) { box.innerHTML = errBox(r); } });
    }
  });

  // ============================================================
  // PORTAL — kerangka bersama
  // ============================================================
  function gate(d, box) {
    if (!d.linked) { box.innerHTML = UI.empty({ icon: 'info', title: 'Profil investor belum dihubungkan', text: 'Akun Anda sudah aktif, tetapi Admin belum menghubungkannya ke data investor. Hubungi Admin.' }); return false; }
    if (!d.aktif) { box.innerHTML = UI.empty({ icon: 'info', title: 'Profil investor tidak aktif', text: 'Profil Anda sedang dinonaktifkan. Hubungi Admin bila ini tidak sesuai.' }); return false; }
    return true;
  }
  function stat(label, value, icon, note) {
    return '<div class="card p-3.5 min-w-0"><div class="text-xs font-semibold text-ink-2 flex items-center gap-1.5">' + UI.icon(icon, 14, 'text-primary') + esc(label) + '</div>' +
      '<div class="font-heading text-xl sm:text-2xl font-semibold tnum mt-1.5 break-words">' + value + '</div>' + (note ? '<div class="text-xs text-ink-2 mt-0.5">' + esc(note) + '</div>' : '') + '</div>';
  }
  function reportCard(r) {
    return '<li class="card p-4 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center"><div class="min-w-0"><div class="flex flex-wrap items-center gap-2"><b class="break-words">' + esc(r.judul) + '</b>' + UI.chip(periodeLabel(r.periode), 'butter') +
      (r.investor_id === '*' ? UI.chip('Laporan umum', 'neutral') : '') + '</div>' +
      (r.ringkasan ? '<p class="text-sm text-ink-2 mt-1 break-words whitespace-pre-line">' + esc(r.ringkasan) + '</p>' : '') +
      '<div class="text-xs text-ink-2 mt-1">Terbit ' + esc(UI.fmtDate(r.published_at || r.updated_at)) + (r.file_nama ? ' · ' + esc(r.file_nama) : '') + '</div></div>' +
      (r.ada_file ? '<button type="button" class="btn btn-primary btn-sm" data-open="' + esc(r.report_id) + '">' + UI.icon('eye', 16) + 'Lihat laporan</button>' : '') + '</li>';
  }
  function newsCard(a) {
    return '<li class="card p-4 grid gap-1"><div class="flex flex-wrap items-center justify-between gap-2"><b class="break-words">' + esc(a.judul) + '</b><span class="text-xs text-ink-2">' + esc(UI.fmtDate(a.tanggal)) + '</span></div>' +
      '<p class="text-sm text-ink-2 whitespace-pre-line break-words">' + esc(a.teks) + '</p></li>';
  }
  function openHandler(el) {
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-open]');
      if (b) return openReport(b.getAttribute('data-open'), b);
      if (e.target.closest('[data-reload]')) Router.resolve();
    });
  }
  function header(title, text) { return '<div><h1 class="font-heading text-2xl font-semibold">' + esc(title) + '</h1><p class="text-sm text-ink-2">' + esc(text) + '</p></div>'; }

  // ============================================================
  // BERANDA
  // ============================================================
  Router.register('portal', {
    access: ['investor'], layout: 'customer', title: 'Portal Investor',
    template: function () { return '<div class="max-w-3xl mx-auto grid gap-5" data-box>' + UI.loading('Memuat portal…') + '</div>'; },
    init: openHandler,
    show: function (el) {
      var box = $('[data-box]', el);
      App.swr('inv:home', 'investorHome', {}, function (d) {
        if (!gate(d, box)) return;
        var p = d.profil, t = d.profit, lap = d.laporan_terbaru, ps = d.profit_terakhir, wa = waLink(d.wa);
        box.innerHTML =
          '<div class="flex flex-wrap items-start justify-between gap-3"><div><h1 class="font-heading text-2xl font-semibold">Halo, ' + esc(p.nama) + '</h1>' +
          '<p class="text-sm text-ink-2">' + (p.instansi ? esc(p.instansi) + ' · ' : '') + 'bergabung ' + esc(UI.fmtDate(p.bergabung)) + '</p></div>' +
          (wa ? '<a class="btn btn-outline btn-sm" href="' + esc(wa) + '" target="_blank" rel="noopener">' + UI.icon('phone', 16) + 'Hubungi kami</a>' : '') + '</div>' +
          '<div class="grid grid-cols-2 lg:grid-cols-3 gap-3">' + stat('Porsi bagi hasil', String(p.porsi_persen).replace('.', ',') + '%', 'chart') +
          stat('Sudah dibayar', UI.rp(t.dibayar), 'wallet', t.count + ' periode final') + stat('Menunggu dibayar', UI.rp(t.final), 'clock', 'sudah final, belum dibayar') + '</div>' +
          '<section class="card p-4 grid gap-2"><div class="flex items-center justify-between gap-2"><h2 class="font-heading text-lg font-semibold">Laporan terbaru</h2><a class="text-sm font-semibold text-primary underline underline-offset-2" href="#/portal/laporan">Semua (' + UI.num(d.laporan_total) + ')</a></div>' +
          (lap ? '<ul>' + reportCard(lap) + '</ul>' : '<p class="text-sm text-ink-2">Belum ada laporan yang diterbitkan untuk Anda.</p>') + '</section>' +
          '<section class="card p-4 grid gap-2"><div class="flex items-center justify-between gap-2"><h2 class="font-heading text-lg font-semibold">Profit sharing terakhir</h2><a class="text-sm font-semibold text-primary underline underline-offset-2" href="#/portal/profit">Riwayat</a></div>' +
          (ps ? '<div class="flex flex-wrap items-center justify-between gap-2"><div><b>' + esc(periodeLabel(ps.periode)) + '</b> ' + UI.chip(ps.status, PS_KIND[ps.status]) + '<div class="text-xs text-ink-2">' + (ps.alokasi ? esc(ps.alokasi) : 'Persentase ' + String(ps.persen).replace('.', ',') + '% dari laba ' + UI.rp(ps.laba_dasar)) + '</div></div><div class="font-heading text-xl font-semibold tnum">' + UI.rp(ps.nominal) + '</div></div>' :
            '<p class="text-sm text-ink-2">Belum ada profit sharing yang difinalkan.</p>') + '</section>' +
          '<section class="card p-4 grid gap-2"><div class="flex items-center justify-between gap-2"><h2 class="font-heading text-lg font-semibold">Pengumuman</h2><a class="text-sm font-semibold text-primary underline underline-offset-2" href="#/portal/info">Semua (' + UI.num(d.pengumuman_total) + ')</a></div>' +
          (d.pengumuman.length ? '<ul class="grid gap-2">' + d.pengumuman.map(newsCard).join('') + '</ul>' : '<p class="text-sm text-ink-2">Belum ada pengumuman.</p>') + '</section>';
      }, { fresh: 30000, onError: function (r) { box.innerHTML = errBox(r); } });
    }
  });

  // ============================================================
  // LAPORAN
  // ============================================================
  Router.register('portal/laporan', {
    access: ['investor'], layout: 'customer', title: 'Laporan',
    template: function () { return '<div class="max-w-3xl mx-auto grid gap-5">' + header('Laporan bulanan', 'Laporan keuangan yang diterbitkan untuk Anda. Berkas PDF hanya bisa dibuka setelah masuk akun.') + '<div data-box>' + UI.loading('Memuat laporan…') + '</div></div>'; },
    init: openHandler,
    show: function (el) {
      var box = $('[data-box]', el);
      App.swr('inv:reports', 'investorReports', {}, function (d) {
        box.innerHTML = d.list.length ? '<ul class="grid gap-3">' + d.list.map(reportCard).join('') + '</ul>' :
          UI.empty({ icon: 'receipt', title: 'Belum ada laporan', text: 'Laporan bulanan akan muncul di sini setelah diterbitkan Admin.' });
      }, { fresh: 30000, onError: function (r) { box.innerHTML = errBox(r); } });
    }
  });

  // ============================================================
  // PROFIT SHARING
  // ============================================================
  var P = { d: null };
  function profitSpec() {
    var d = P.d, u = S.user || {};
    return {
      title: 'Profit Sharing', subtitle: [u.nama, 'Porsi ' + String(d.porsi_persen).replace('.', ',') + '%'].filter(Boolean).join(' · '), filename: 'profit-sharing',
      kpi: [['Sudah dibayar', UI.rp(d.totals.dibayar)], ['Menunggu dibayar', UI.rp(d.totals.final)]],
      sections: [{
        name: 'Profit Sharing', heading: 'Riwayat profit sharing',
        columns: [{ get: function (r) { return periodeLabel(r.periode); }, label: 'Periode', w: 2 }, { key: 'laba_dasar', label: 'Laba dasar', type: 'rp', w: 2 }, { key: 'persen', label: 'Persentase', type: 'pct' }, { key: 'nominal', label: 'Bagi hasil', type: 'rp', w: 2 }, { key: 'status', label: 'Status' }, { get: function (r) { return r.tanggal_bayar ? UI.fmtDate(r.tanggal_bayar) : ''; }, label: 'Dibayar', w: 2 }, { key: 'alokasi', label: 'Alokasi keuntungan', w: 4 }],
        rows: d.list, total: { label: 'Jumlah', values: { nominal: d.totals.dibayar + d.totals.final } }
      }]
    };
  }
  Router.register('portal/profit', {
    access: ['investor'], layout: 'customer', title: 'Profit Sharing',
    template: function () {
      return '<div class="max-w-3xl mx-auto grid gap-5"><div class="flex flex-wrap items-start justify-between gap-3">' + header('Profit sharing', 'Bagi hasil yang sudah difinalkan Admin. Nominal tidak berubah setelah final.') + App.Export.bar() + '</div><div data-box>' + UI.loading('Memuat…') + '</div></div>';
    },
    init: function (el) {
      openHandler(el);
      App.Export.bind($('[data-export-bar]', el), function () { if (!P.d) { UI.toast('Data belum siap.', 'warn'); return null; } return profitSpec(); });
    },
    show: function (el) {
      var box = $('[data-box]', el);
      App.swr('inv:profit', 'investorProfit', {}, function (d) {
        P.d = d;
        box.innerHTML = '<div class="grid grid-cols-2 gap-3 mb-4">' + stat('Sudah dibayar', UI.rp(d.totals.dibayar), 'wallet') + stat('Menunggu dibayar', UI.rp(d.totals.final), 'clock') + '</div>' +
          (d.list.length ? '<ul class="grid gap-3">' + d.list.map(function (p) {
            return '<li class="card p-4 grid gap-1.5"><div class="flex flex-wrap items-start justify-between gap-2"><div><b>' + esc(periodeLabel(p.periode)) + '</b> ' + UI.chip(p.status, PS_KIND[p.status]) + '</div><div class="font-heading text-xl font-semibold tnum">' + UI.rp(p.nominal) + '</div></div>' +
              '<div class="text-sm text-ink-2">' + String(p.persen).replace('.', ',') + '% dari laba dasar ' + UI.rp(p.laba_dasar) + (p.tanggal_bayar ? ' · dibayar ' + esc(UI.fmtDate(p.tanggal_bayar)) : '') + '</div>' +
              (p.alokasi ? '<div class="text-sm break-words"><span class="text-ink-2">Alokasi keuntungan:</span> ' + esc(p.alokasi) + '</div>' : '') + (p.catatan ? '<div class="text-xs text-ink-2 break-words">' + esc(p.catatan) + '</div>' : '') + '</li>';
          }).join('') + '</ul>' : UI.empty({ icon: 'wallet', title: 'Belum ada profit sharing', text: 'Bagi hasil muncul di sini setelah difinalkan Admin.' }));
      }, { fresh: 30000, onError: function (r) { box.innerHTML = errBox(r); } });
    }
  });

  // ============================================================
  // PENGUMUMAN
  // ============================================================
  Router.register('portal/info', {
    access: ['investor'], layout: 'customer', title: 'Pengumuman',
    template: function () { return '<div class="max-w-3xl mx-auto grid gap-5">' + header('Pengumuman', 'Kabar terbaru untuk investor.') + '<div data-box>' + UI.loading('Memuat…') + '</div></div>'; },
    init: openHandler,
    show: function (el) {
      var box = $('[data-box]', el);
      App.swr('inv:news', 'investorNews', {}, function (d) {
        box.innerHTML = d.list.length ? '<ul class="grid gap-3">' + d.list.map(newsCard).join('') + '</ul>' : UI.empty({ icon: 'bell', title: 'Belum ada pengumuman', text: 'Pengumuman dari Admin akan tampil di sini.' });
      }, { fresh: 30000, onError: function (r) { box.innerHTML = errBox(r); } });
    }
  });
})();
