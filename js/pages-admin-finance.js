/**
 * pages-admin-finance.js — Keuangan: ringkasan (KPI + arus kas), jurnal, dan pengeluaran manual.
 * Pendapatan masuk otomatis dari POS, E-commerce (Diterima + Lunas), Community, dan Event. Owner hanya melihat.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;
  var $ = UI.$, $$ = UI.$$;

  function isAdmin() { return S.user && S.user.role === 'admin'; }
  function errBox(r) { return UI.empty({ icon: 'alert', title: 'Gagal memuat', text: r.message, html: '<button type="button" class="btn btn-primary" data-reload>Coba lagi</button>' }); }

  // ---------- tanggal (WIB) ----------
  function ymd(d) {
    var p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    return p;
  }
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
  var F = { tab: 'ringkasan', preset: 'bulan', from: monthStart(today()), to: today(), jm: '', jj: '', q: '', eq: '', ea: '', rep: null, jur: null, exp: null, acc: null };

  function periodBar() {
    return '<div class="flex flex-wrap items-end gap-2">' +
      UI.select({ id: 'fn-preset', label: 'Periode', value: F.preset, cls: 'w-48', options: PRESETS.map(function (p) { return { value: p[0], label: p[1] }; }) }) +
      '<div data-custom class="' + (F.preset === 'kustom' ? 'flex' : 'hidden') + ' flex-wrap items-end gap-2">' + UI.field({ id: 'fn-from', label: 'Dari', type: 'date', value: F.from, cls: 'w-40' }) + UI.field({ id: 'fn-to', label: 'Sampai', type: 'date', value: F.to, cls: 'w-40' }) + '</div></div>';
  }
  function rangeLabel() { return UI.fmtDate(F.from) + ' – ' + UI.fmtDate(F.to); }

  // ---------- grafik arus kas (SVG) ----------
  function compact(n) {
    var a = Math.abs(n), s = n < 0 ? '-' : '';
    if (a >= 1e9) return s + (a / 1e9).toFixed(a >= 1e10 ? 0 : 1).replace('.', ',') + ' M';
    if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace('.', ',') + ' jt';
    if (a >= 1e3) return s + Math.round(a / 1e3) + ' rb';
    return s + a;
  }
  /** Langkah sumbu yang "bulat": mengembalikan { step, n } dengan n ≤ 5 selang. */
  function niceScale(v) {
    if (v <= 0) return { step: 250, n: 4 };
    var raw = v / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
    return { step: step, n: Math.ceil(v / step - 1e-9) };
  }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  function tickLabel(k) { return k.length === 7 ? MON[Number(k.slice(5)) - 1] + ' ' + k.slice(2, 4) : String(Number(k.slice(8))) + ' ' + MON[Number(k.slice(5, 7)) - 1]; }

  function chart(rows, width) {
    var W = Math.max(300, Math.round(width || 720)), H = 230, L = 46, R = 8, T = 10, B = 28, n = rows.length;
    var sc = niceScale(Math.max.apply(null, rows.map(function (r) { return Math.max(r.masuk, r.keluar); }).concat([0]))), max = sc.step * sc.n;
    var iw = W - L - R, ih = H - T - B, step = iw / n, bw = Math.max(1.5, Math.min(18, step * 0.36));
    var g = '', i;
    for (i = 0; i <= sc.n; i++) {
      var y = T + ih - ih * i / sc.n, v = sc.step * i;
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="currentColor" stroke-opacity="' + (i ? '.12' : '.35') + '"/>' +
        '<text x="' + (L - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".7">' + compact(v) + '</text>';
    }
    var every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - L) / 56)))), bars = '';
    rows.forEach(function (r, ix) {
      var cx = L + step * ix + step / 2, hm = ih * r.masuk / max, hk = ih * r.keluar / max;
      bars += '<g><title>' + tickLabel(r.key) + ' — Masuk ' + UI.rp(r.masuk) + ' · Keluar ' + UI.rp(r.keluar) + '</title>' +
        '<rect x="' + (cx - bw - 0.5) + '" y="' + (T + ih - hm) + '" width="' + bw + '" height="' + Math.max(hm, r.masuk ? 1 : 0) + '" rx="2" fill="var(--primary)"/>' +
        '<rect x="' + (cx + 0.5) + '" y="' + (T + ih - hk) + '" width="' + bw + '" height="' + Math.max(hk, r.keluar ? 1 : 0) + '" rx="2" fill="var(--accent)"/></g>';
      if (ix % every === 0) bars += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity=".7">' + tickLabel(r.key) + '</text>';
    });
    var tot = rows.reduce(function (a, r) { return { m: a.m + r.masuk, k: a.k + r.keluar }; }, { m: 0, k: 0 });
    return '<div><svg viewBox="0 0 ' + W + ' ' + H + '" class="w-full text-ink" role="img" aria-label="Grafik batang arus kas: masuk ' + UI.rp(tot.m) + ', keluar ' + UI.rp(tot.k) + ' pada periode ini">' + g + bars + '</svg></div>' +
      '<div class="flex flex-wrap gap-4 text-xs text-ink-2 mt-2"><span class="inline-flex items-center gap-1.5"><i class="inline-block w-3 h-3 rounded-sm" style="background:var(--primary)"></i>Pemasukan</span>' +
      '<span class="inline-flex items-center gap-1.5"><i class="inline-block w-3 h-3 rounded-sm" style="background:var(--accent)"></i>Pengeluaran</span></div>';
  }

  function breakdown(title, list, total, empty) {
    var rows = list.filter(function (x) { return x.nominal > 0; });
    return '<section class="card p-4 grid gap-2 content-start"><h3 class="font-heading text-lg font-semibold">' + esc(title) + '</h3>' +
      (rows.length ? rows.map(function (x) {
        var pct = total > 0 ? Math.round(x.nominal / total * 100) : 0;
        return '<div><div class="flex justify-between gap-2 text-sm"><span class="min-w-0 truncate">' + esc(x.nama) + '</span><span class="tnum font-semibold shrink-0">' + UI.rp(x.nominal) + ' <span class="text-ink-2 font-normal">(' + pct + '%)</span></span></div>' +
          '<div class="h-2 rounded-full bg-tint mt-1 overflow-hidden"><div class="h-2 rounded-full" style="width:' + pct + '%;background:var(--primary)"></div></div></div>';
      }).join('') : '<p class="text-sm text-ink-2">' + esc(empty) + '</p>') + '</section>';
  }

  function paintRingkasan(el, d) {
    F.rep = d;
    if (!$('[data-rep]', el)) return;
    var kpi = [['Pendapatan', UI.rp(d.pendapatan), 'wallet', ''], ['Pengeluaran', UI.rp(d.pengeluaran), 'receipt', ''], ['Laba', UI.rp(d.laba), 'chart', d.laba < 0 ? 'text-err' : ''], ['Transaksi', UI.num(d.transaksi), 'list', '']];
    $('[data-rep]', el).innerHTML = '<div class="grid grid-cols-1 gap-4">' +
      '<div class="grid grid-cols-2 lg:grid-cols-4 gap-3">' + kpi.map(function (k) {
        return '<div class="card p-3.5"><div class="text-xs font-semibold text-ink-2 flex items-center gap-1.5">' + UI.icon(k[2], 14, 'text-primary') + k[0] + '</div><div class="font-heading text-xl sm:text-2xl font-semibold tnum mt-1.5 ' + k[3] + ' break-words">' + k[1] + '</div></div>';
      }).join('') + '</div>' +
      '<section class="card p-4 min-w-0"><div class="flex flex-wrap items-center justify-between gap-2 mb-2"><h3 class="font-heading text-lg font-semibold">Arus kas</h3><span class="text-xs text-ink-2">' + (d.gran === 'month' ? 'per bulan' : 'per hari') + ' · ' + esc(rangeLabel()) + '</span></div>' +
      (d.pendapatan + d.pengeluaran > 0 ? chart(d.cashflow, ($('[data-rep]', el).clientWidth || 760) - 34) : UI.empty({ icon: 'chart', title: 'Belum ada transaksi', text: 'Tidak ada pemasukan atau pengeluaran pada periode ini.' })) + '</section>' +
      '<div class="grid md:grid-cols-3 gap-3">' + breakdown('Pendapatan per modul', d.per_modul, d.pendapatan, 'Belum ada pendapatan.') +
      breakdown('Pendapatan per metode', d.per_metode, d.pendapatan, 'Belum ada pendapatan.') + breakdown('Pengeluaran per kategori', d.per_kategori, d.pengeluaran, 'Belum ada pengeluaran.') + '</div>' +
      '<section class="card p-4 grid gap-2"><h3 class="font-heading text-lg font-semibold">Posisi keuangan</h3><dl class="kv"><dt>Kas awal periode</dt><dd class="tnum">' + UI.rp(d.posisi.kas_awal) + '</dd><dt>Laba berjalan</dt><dd class="tnum">' + UI.rp(d.posisi.laba_berjalan) + '</dd>' +
      '<dt>Kas akhir periode</dt><dd class="tnum font-semibold">' + UI.rp(d.posisi.kas_akhir) + '</dd></dl><p class="text-xs text-ink-2">' + esc(d.posisi.catatan) + '</p></section></div>';
  }

  // ---------- jurnal ----------
  var MODUL = ['POS', 'E-commerce', 'Community', 'Event', 'Pengeluaran'];
  function paintJurnal(el, d) {
    F.jur = d;
    var rows = d.list.map(function (e) {
      return '<tr class="border-b divider last:border-0 ' + (e.status === 'Batal' ? 'opacity-60' : '') + '"><td class="py-2 pr-3 whitespace-nowrap">' + esc(UI.fmtDate(e.tanggal)) + '</td><td class="py-2 pr-3">' + UI.chip(e.modul, 'neutral') + '</td>' +
        '<td class="py-2 pr-3 min-w-[10rem]">' + esc(e.keterangan || e.akun) + '<div class="text-xs text-ink-2">' + esc(e.akun) + (e.metode ? ' · ' + esc(e.metode) : '') + '</div></td>' +
        '<td class="py-2 text-right tnum whitespace-nowrap font-semibold ' + (e.jenis === 'Beban' ? 'text-err' : 'text-ok') + '">' + (e.jenis === 'Beban' ? '−' : '+') + UI.rp(e.nominal) + '</td></tr>';
    }).join('');
    $('[data-jlist]', el).innerHTML = d.list.length ? '<div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-xs text-ink-2 border-b divider"><th class="py-2 pr-3 font-semibold">Tanggal</th><th class="py-2 pr-3 font-semibold">Modul</th><th class="py-2 pr-3 font-semibold">Keterangan</th><th class="py-2 text-right font-semibold">Nominal</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="text-xs text-ink-2 mt-2">' + UI.num(d.count) + ' entri' + (d.truncated ? ' · menampilkan sebagian, persempit periode atau filter' : '') + '</p>' :
      UI.empty({ icon: 'list', title: 'Tidak ada entri', text: 'Tidak ada jurnal pada periode & filter ini.' });
  }

  // ---------- pengeluaran ----------
  function paintExp(el, d) {
    F.exp = d;
    var adm = isAdmin();
    $('[data-elist]', el).innerHTML = (d.list.length ? '<ul class="grid gap-2">' + d.list.map(function (e) {
      var v = e.status === 'Batal';
      return '<li class="card p-3.5 grid gap-1 ' + (v ? 'opacity-60' : '') + '"><div class="flex flex-wrap items-start justify-between gap-2"><div class="min-w-0"><div class="font-semibold break-words">' + esc(e.keterangan) + '</div>' +
        '<div class="text-xs text-ink-2">' + esc(UI.fmtDate(e.tanggal)) + ' · ' + esc(e.kategori) + ' · ' + esc(e.metode) + '</div></div>' +
        '<div class="text-right"><div class="font-semibold tnum ' + (v ? 'line-through' : 'text-err') + '">' + UI.rp(e.nominal) + '</div>' + (v ? UI.chip('Batal', 'neutral') : '') + '</div></div>' +
        (adm && !v ? '<div class="flex gap-2 pt-1"><button type="button" class="btn btn-outline btn-sm" data-eedit="' + esc(e.expense_id) + '">Ubah</button><button type="button" class="btn btn-ghost btn-sm text-err" data-evoid="' + esc(e.expense_id) + '">Batalkan</button></div>' : '') + '</li>';
    }).join('') + '</ul>' : UI.empty({ icon: 'receipt', title: 'Belum ada pengeluaran', text: 'Tidak ada pengeluaran pada periode ini.' })) +
      '<p class="text-xs text-ink-2 mt-2">Total aktif <b class="tnum text-ink">' + UI.rp(d.total) + '</b> · ' + UI.num(d.count) + ' catatan' + (d.truncated ? ' · menampilkan sebagian' : '') + '</p>';
  }

  function methods() { var m = (S.settings && S.settings.payment_methods) || ['Cash', 'QRIS', 'Manual Transfer']; return m; }
  function expForm(el, ex) {
    var cats = (F.acc || []).filter(function (a) { return a.jenis === 'Beban' && (a.status === 'Aktif' || (ex && a.account_id === ex.account_id)); });
    var m = UI.modal({
      title: ex ? 'Ubah pengeluaran' : 'Catat pengeluaran',
      body: '<form novalidate class="grid gap-3">' + UI.field({ id: 'ex-tgl', label: 'Tanggal', type: 'date', required: true, value: ex ? ex.tanggal : today(), max: today() }) +
        UI.select({ id: 'ex-acc', label: 'Kategori', required: true, value: ex ? ex.account_id : '', options: [{ value: '', label: 'Pilih kategori' }].concat(cats.map(function (a) { return { value: a.account_id, label: a.nama }; })) }) +
        UI.field({ id: 'ex-nom', label: 'Nominal (Rp)', required: true, inputmode: 'numeric', maxlength: 12, value: ex ? ex.nominal : '' }) +
        UI.select({ id: 'ex-met', label: 'Dibayar dengan', required: true, value: ex ? ex.metode : '', options: [{ value: '', label: 'Pilih metode' }].concat(methods()) }) +
        UI.field({ id: 'ex-ket', label: 'Keterangan', required: true, maxlength: 150, value: ex ? ex.keterangan : '', autocomplete: 'off' }) +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">Simpan</button></div></form>'
    });
    var form = $('form', m.el);
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var d = { expense_id: ex ? ex.expense_id : undefined, tanggal: $('#ex-tgl', form).value, account_id: $('#ex-acc', form).value, nominal: $('#ex-nom', form).value.replace(/\D/g, ''), metode: $('#ex-met', form).value, keterangan: $('#ex-ket', form).value.trim() }, bad = false;
      function need(id, msg) { UI.fieldError(form, id, msg); if (!bad) $('#' + id, form).focus(); bad = true; }
      if (!d.tanggal) need('ex-tgl', 'Isi tanggal.');
      if (!d.account_id) need('ex-acc', 'Pilih kategori.');
      if (!(Number(d.nominal) > 0)) need('ex-nom', 'Isi nominal.');
      if (!d.metode) need('ex-met', 'Pilih metode.');
      if (d.keterangan.length < 3) need('ex-ket', 'Keterangan minimal 3 karakter.');
      if (bad) return;
      var btn = $('[type=submit]', form); UI.busyBtn(btn, true, 'Menyimpan…');
      var r = await App.api('expenseSave', d);
      UI.busyBtn(btn, false);
      if (!r.success) return UI.formError(form, r.message);
      UI.toast(r.message, 'ok'); m.close(true); refresh(el);
    });
  }
  function voidForm(el, ex) {
    var m = UI.modal({
      title: 'Batalkan pengeluaran?',
      body: '<form novalidate class="grid gap-3"><p class="text-sm text-ink-2">' + esc(ex.keterangan) + ' · ' + UI.rp(ex.nominal) + '. Catatan ini dikeluarkan dari laporan.</p>' + UI.field({ id: 'vd-a', label: 'Alasan', required: true, maxlength: 120, autocomplete: 'off' }) +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Kembali</button><button type="submit" class="btn btn-danger">Batalkan pengeluaran</button></div></form>'
    });
    var form = $('form', m.el);
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var a = $('#vd-a', form).value.trim();
      if (a.length < 3) return UI.fieldError(form, 'vd-a', 'Isi alasan minimal 3 karakter.');
      var btn = $('[type=submit]', form); UI.busyBtn(btn, true, 'Membatalkan…');
      var r = await App.api('expenseVoid', { expense_id: ex.expense_id, alasan: a });
      UI.busyBtn(btn, false);
      if (!r.success) return UI.formError(form, r.message);
      UI.toast(r.message, 'ok'); m.close(true); refresh(el);
    });
  }

  function catForm(el) {
    var m = UI.modal({ title: 'Kategori pengeluaran', body: '<div data-cats></div>' });
    function draw() {
      var list = (F.acc || []).filter(function (a) { return a.jenis === 'Beban'; });
      $('[data-cats]', m.el).innerHTML = '<ul class="grid gap-1.5 mb-4">' + list.map(function (a) {
        return '<li class="flex items-center justify-between gap-2 py-1.5 border-b divider last:border-0"><span class="min-w-0 truncate ' + (a.status !== 'Aktif' ? 'text-ink-2 line-through' : '') + '">' + esc(a.nama) + '</span>' +
          '<span class="flex gap-1"><button type="button" class="btn btn-ghost btn-sm" data-rn="' + esc(a.account_id) + '">Ganti nama</button><button type="button" class="btn btn-ghost btn-sm" data-tg="' + esc(a.account_id) + '">' + (a.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan') + '</button></span></li>';
      }).join('') + '</ul><form novalidate data-add class="grid sm:grid-cols-[1fr_auto] gap-2 sm:items-end">' + UI.field({ id: 'ct-new', label: 'Kategori baru', maxlength: 40, autocomplete: 'off', cls: 'min-w-0' }) + '<button type="submit" class="btn btn-primary">Tambah</button><div class="sm:col-span-2" data-form-error></div></form>';
    }
    async function save(d) { var r = await App.api('financeAccountSave', d); if (!r.success) { UI.toast(r.message, 'err'); return false; } UI.toast(r.message, 'ok'); await loadAcc(true); draw(); return true; }
    draw();
    m.el.addEventListener('click', async function (e) {
      var b = e.target.closest('[data-tg]');
      if (b) { var a = F.acc.find(function (x) { return x.account_id === b.getAttribute('data-tg'); }); return save({ account_id: a.account_id, nama: a.nama, status: a.status === 'Aktif' ? 'Nonaktif' : 'Aktif' }); }
      b = e.target.closest('[data-rn]');
      if (b) {
        var ac = F.acc.find(function (x) { return x.account_id === b.getAttribute('data-rn'); });
        var li = b.closest('li'); li.innerHTML = '<input class="input" value="' + esc(ac.nama) + '" maxlength="40" aria-label="Nama kategori" data-rnin><button type="button" class="btn btn-primary btn-sm" data-rnok="' + esc(ac.account_id) + '">Simpan</button>';
        $('[data-rnin]', li).focus(); return;
      }
      b = e.target.closest('[data-rnok]');
      if (b) { var ac2 = F.acc.find(function (x) { return x.account_id === b.getAttribute('data-rnok'); }); return save({ account_id: ac2.account_id, nama: $('[data-rnin]', b.closest('li')).value.trim(), status: ac2.status }); }
    });
    m.el.addEventListener('submit', async function (e) {
      e.preventDefault(); var f = e.target; UI.clearErrors(f);
      var v = $('#ct-new', f).value.trim();
      if (v.length < 2) return UI.fieldError(f, 'ct-new', 'Nama minimal 2 karakter.');
      var r = await App.api('financeAccountSave', { nama: v });
      if (!r.success) return UI.formError(f, r.message);
      UI.toast(r.message, 'ok'); await loadAcc(true); draw();
    });
    m.closed.then(function () { if (F.exp) paintExp(el, F.exp); });
  }

  // ---------- pemuatan ----------
  function loadAcc(force) {
    if (F.acc && !force) return Promise.resolve();
    return App.api('financeAccounts', {}, { silent: true }).then(function (r) { if (r.success) F.acc = r.data.accounts; });
  }
  function panelHtml() {
    if (F.tab === 'jurnal') return '<div class="grid grid-cols-1 gap-3">' + periodBar() + '<div class="flex flex-wrap items-end gap-2"><div class="grow min-w-[11rem]"><label class="label" for="fn-q">Cari</label><input class="input" id="fn-q" type="search" maxlength="60" placeholder="Keterangan, referensi, metode" value="' + esc(F.q) + '" autocomplete="off"></div>' +
      UI.select({ id: 'fn-jm', label: 'Modul', value: F.jm, cls: 'w-44', options: [{ value: '', label: 'Semua modul' }].concat(MODUL) }) +
      UI.select({ id: 'fn-jj', label: 'Jenis', value: F.jj, cls: 'w-40', options: [{ value: '', label: 'Semua' }, { value: 'Pendapatan', label: 'Pemasukan' }, { value: 'Beban', label: 'Pengeluaran' }] }) + '</div><div data-jlist></div></div>';
    if (F.tab === 'pengeluaran') return '<div class="grid grid-cols-1 gap-3">' + periodBar() + '<div class="flex flex-wrap items-end gap-2"><div class="grow min-w-[11rem]"><label class="label" for="fn-eq">Cari</label><input class="input" id="fn-eq" type="search" maxlength="60" placeholder="Keterangan atau kategori" value="' + esc(F.eq) + '" autocomplete="off"></div>' +
      (isAdmin() ? '<button type="button" class="btn btn-outline" data-cats>Kelola kategori</button><button type="button" class="btn btn-primary" data-enew>' + UI.icon('plus', 16) + 'Catat pengeluaran</button>' : '') + '</div><div data-elist></div></div>';
    return '<div class="grid grid-cols-1 gap-4">' + periodBar() + '<div data-rep class="min-w-0"></div></div>';
  }
  function fetchTab(el, force) {
    var p = { from: F.from, to: F.to };
    if (F.tab === 'ringkasan') {
      var box = $('[data-rep]', el); if (!F.rep) box.innerHTML = UI.loading('Menghitung laporan…');
      return App.api('financeReport', p, { silent: !!F.rep }).then(function (r) { if (!r.success) { box.innerHTML = errBox(r); return; } paintRingkasan(el, r.data); });
    }
    if (F.tab === 'jurnal') {
      var jb = $('[data-jlist]', el); jb.innerHTML = UI.loading('Memuat jurnal…');
      return App.api('journalList', { from: F.from, to: F.to, modul: F.jm, jenis: F.jj, q: F.q }).then(function (r) { if (!r.success) { jb.innerHTML = errBox(r); return; } paintJurnal(el, r.data); });
    }
    var eb = $('[data-elist]', el); eb.innerHTML = UI.loading('Memuat pengeluaran…');
    return Promise.all([loadAcc(false), App.api('expenseList', { from: F.from, to: F.to, q: F.eq })]).then(function (rs) { var r = rs[1]; if (!r.success) { eb.innerHTML = errBox(r); return; } paintExp(el, r.data); });
  }
  function refresh(el) { F.rep = null; return fetchTab(el, true); }
  function drawTabs(el) {
    $('[data-tabs]', el).innerHTML = [['ringkasan', 'Ringkasan'], ['jurnal', 'Jurnal'], ['pengeluaran', 'Pengeluaran']].map(function (t) {
      return '<button type="button" role="tab" class="tab" data-tab="' + t[0] + '" aria-selected="' + (F.tab === t[0]) + '">' + t[1] + '</button>';
    }).join('');
    $('[data-panel]', el).innerHTML = '<div class="flex justify-end mb-3">' + App.Export.bar() + '</div>' + panelHtml();
  }


  // ---------- ekspor ----------
  var JUN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  function exportSpec() {
    var base = { subtitle: 'Periode ' + rangeLabel(), landscape: false };
    if (F.tab === 'ringkasan') {
      var d = F.rep; if (!d) { UI.toast('Laporan belum siap.', 'warn'); return null; }
      return Object.assign(base, {
        title: 'Laporan Keuangan', filename: 'laporan-keuangan',
        kpi: [['Pendapatan', UI.rp(d.pendapatan)], ['Pengeluaran', UI.rp(d.pengeluaran)], ['Laba', UI.rp(d.laba)], ['Transaksi', UI.num(d.transaksi)], ['Kas awal periode', UI.rp(d.posisi.kas_awal)], ['Kas akhir periode', UI.rp(d.posisi.kas_akhir)]],
        sections: [
          { name: 'Arus kas', heading: 'Arus kas ' + (d.gran === 'month' ? 'bulanan' : 'harian'), columns: [{ get: function (r) { return r.key.length === 7 ? JUN[Number(r.key.slice(5)) - 1] + ' ' + r.key.slice(0, 4) : UI.fmtDate(r.key); }, label: 'Periode', w: 2 }, { key: 'masuk', label: 'Pemasukan', type: 'rp' }, { key: 'keluar', label: 'Pengeluaran', type: 'rp' }], rows: d.cashflow, total: { label: 'Jumlah', values: { masuk: d.pendapatan, keluar: d.pengeluaran } } },
          { name: 'Per modul', heading: 'Pendapatan per modul', columns: [{ key: 'nama', label: 'Modul', w: 3 }, { key: 'nominal', label: 'Pendapatan', type: 'rp', w: 2 }], rows: d.per_modul.filter(function (x) { return x.nominal > 0; }) },
          { name: 'Per metode', heading: 'Pendapatan per metode pembayaran', columns: [{ key: 'nama', label: 'Metode', w: 3 }, { key: 'nominal', label: 'Pendapatan', type: 'rp', w: 2 }], rows: d.per_metode.filter(function (x) { return x.nominal > 0; }) },
          { name: 'Per kategori', heading: 'Pengeluaran per kategori', columns: [{ key: 'nama', label: 'Kategori', w: 3 }, { key: 'nominal', label: 'Pengeluaran', type: 'rp', w: 2 }], rows: d.per_kategori.filter(function (x) { return x.nominal > 0; }), note: d.posisi.catatan }
        ]
      });
    }
    if (F.tab === 'jurnal') {
      return App.api('journalList', { from: F.from, to: F.to, modul: F.jm, jenis: F.jj, q: F.q, full: true }).then(function (r) {
        if (!r.success) throw new Error(r.message);
        var rows = r.data.list, aktif = rows.filter(function (e) { return e.status !== 'Batal'; });
        var masuk = aktif.filter(function (e) { return e.jenis !== 'Beban'; }).reduce(function (n, e) { return n + e.nominal; }, 0), keluar = aktif.filter(function (e) { return e.jenis === 'Beban'; }).reduce(function (n, e) { return n + e.nominal; }, 0);
        return Object.assign(base, {
          title: 'Jurnal Keuangan', filename: 'jurnal-keuangan', landscape: true,
          sections: [{ name: 'Jurnal', heading: 'Jurnal keuangan', columns: [{ get: function (e) { return UI.fmtDate(e.tanggal); }, label: 'Tanggal', w: 2 }, { key: 'modul', label: 'Modul', w: 2 }, { key: 'akun', label: 'Akun', w: 3 }, { key: 'keterangan', label: 'Keterangan', w: 5 }, { key: 'metode', label: 'Metode', w: 2 }, { key: 'ref', label: 'Referensi', w: 3 }, { get: function (e) { return e.jenis === 'Beban' ? 'Pengeluaran' : 'Pemasukan'; }, label: 'Jenis', w: 2 }, { key: 'nominal', label: 'Nominal', type: 'rp', w: 2 }, { key: 'status', label: 'Status' }], rows: rows,
            total: { label: 'Selisih aktif', values: { nominal: masuk - keluar } }, note: 'Entri aktif: pemasukan ' + UI.rp(masuk) + ', pengeluaran ' + UI.rp(keluar) + '. Entri berstatus Batal tidak dihitung.' + (r.data.truncated ? ' Dibatasi ' + UI.num(rows.length) + ' entri terbaru; persempit periode untuk data lengkap.' : '') }]
        });
      });
    }
    return App.api('expenseList', { from: F.from, to: F.to, q: F.eq, full: true }).then(function (r) {
      if (!r.success) throw new Error(r.message);
      return Object.assign(base, {
        title: 'Pengeluaran', filename: 'pengeluaran', landscape: true,
        sections: [{ name: 'Pengeluaran', heading: 'Pengeluaran', columns: [{ get: function (e) { return UI.fmtDate(e.tanggal); }, label: 'Tanggal', w: 2 }, { key: 'kategori', label: 'Kategori', w: 3 }, { key: 'keterangan', label: 'Keterangan', w: 5 }, { key: 'metode', label: 'Metode', w: 2 }, { key: 'nominal', label: 'Nominal', type: 'rp', w: 2 }, { key: 'status', label: 'Status' }], rows: r.data.list,
          total: { label: 'Total aktif', values: { nominal: r.data.total } }, note: r.data.truncated ? 'Dibatasi ' + UI.num(r.data.list.length) + ' catatan terbaru.' : '' }]
      });
    });
  }

  Router.register('admin/finance', {
    access: ['admin', 'owner'], layout: 'admin', title: 'Keuangan',
    template: function () {
      return '<div class="grid grid-cols-1 gap-5 max-w-5xl"><div class="flex flex-wrap items-start justify-between gap-3"><div><h1 class="font-heading text-2xl font-semibold">Keuangan</h1>' +
        '<p class="text-sm text-ink-2">Pendapatan masuk otomatis dari Kasir, Toko, Community, dan Event. Pengeluaran dicatat manual.</p></div><div class="flex gap-2">' +
        '<button type="button" class="btn btn-outline btn-sm" data-sync hidden>' + UI.icon('refresh', 16) + 'Sinkronkan jurnal</button>' +
        '<button type="button" class="btn btn-outline btn-sm" data-reload aria-label="Segarkan data">' + UI.icon('refresh', 16) + 'Segarkan</button></div></div>' +
        '<div class="card"><div class="tabs px-2" role="tablist" aria-label="Bagian Keuangan" data-tabs></div><div class="p-4 sm:p-5" data-panel role="tabpanel"></div></div></div>';
    },
    init: function (el) {
      App.Export.bind($('[data-panel]', el), exportSpec);
      el.addEventListener('click', async function (e) {
        var t = e.target.closest('[data-tab]');
        if (t) { F.tab = t.getAttribute('data-tab'); drawTabs(el); return fetchTab(el); }
        if (e.target.closest('[data-reload]')) return refresh(el);
        var b;
        if ((b = e.target.closest('[data-sync]'))) {
          UI.busyBtn(b, true, 'Menyinkronkan…');
          var r = await App.api('financeSync', {});
          UI.busyBtn(b, false);
          if (!r.success) return UI.toast(r.message, 'err');
          UI.toast(r.message, 'ok'); return refresh(el);
        }
        if (e.target.closest('[data-enew]')) return loadAcc(false).then(function () { expForm(el, null); });
        if ((b = e.target.closest('[data-eedit]'))) { var ex = F.exp.list.find(function (x) { return x.expense_id === b.getAttribute('data-eedit'); }); return expForm(el, ex); }
        if ((b = e.target.closest('[data-evoid]'))) { var ev = F.exp.list.find(function (x) { return x.expense_id === b.getAttribute('data-evoid'); }); return voidForm(el, ev); }
        if (e.target.closest('[data-cats]')) return loadAcc(false).then(function () { catForm(el); });
      });
      var run = App.debounce(function () { F.q = ($('#fn-q', el) || { value: '' }).value.trim(); F.eq = ($('#fn-eq', el) || { value: '' }).value.trim(); fetchTab(el); }, 300);
      el.addEventListener('input', function (e) { if (e.target.id === 'fn-q' || e.target.id === 'fn-eq') run(); });
      el.addEventListener('change', function (e) {
        var id = e.target.id;
        if (id === 'fn-preset') {
          F.preset = e.target.value; var r = range(F.preset, { from: F.from, to: F.to }); F.from = r.from; F.to = r.to; F.rep = null;
          var c = $('[data-custom]', el); c.classList.toggle('hidden', F.preset !== 'kustom'); c.classList.toggle('flex', F.preset === 'kustom');
          $('#fn-from', el).value = F.from; $('#fn-to', el).value = F.to;
          if (F.preset !== 'kustom') fetchTab(el);
        } else if (id === 'fn-from' || id === 'fn-to') {
          var f = $('#fn-from', el).value, t = $('#fn-to', el).value;
          if (!f || !t) return;
          if (f > t) return UI.toast('Tanggal awal tidak boleh setelah tanggal akhir.', 'warn');
          F.from = f; F.to = t; F.rep = null; fetchTab(el);
        } else if (id === 'fn-jm') { F.jm = e.target.value; fetchTab(el); } else if (id === 'fn-jj') { F.jj = e.target.value; fetchTab(el); }
      });
    },
    show: function (el) {
      F.el = el;
      $('[data-sync]', el).hidden = !isAdmin();
      var r = range(F.preset, { from: F.from, to: F.to }); F.from = r.from; F.to = r.to;
      drawTabs(el); fetchTab(el);
    }
  });
  window.addEventListener('resize', App.debounce(function () { if (F.el && F.el.isConnected && !F.el.hidden && F.tab === 'ringkasan' && F.rep) paintRingkasan(F.el, F.rep); }, 250));
})();
