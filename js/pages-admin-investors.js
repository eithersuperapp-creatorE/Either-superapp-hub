/**
 * pages-admin-investors.js — Kelola Investors Hub: investor, laporan bulanan (PDF), profit sharing, pengumuman, dan konten landing.
 * Admin mengelola; Owner hanya melihat. Angka profit sharing selalu diputuskan Admin — saran dari jurnal hanya membantu mengisi.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;
  var $ = UI.$;

  function isAdmin() { return S.user && S.user.role === 'admin'; }
  function errBox(r) { return UI.empty({ icon: 'alert', title: 'Gagal memuat', text: r.message, html: '<button type="button" class="btn btn-primary" data-reload>Coba lagi</button>' }); }
  function periodeLabel(p) { return App.Investor ? App.Investor.periodeLabel(p) : p; }
  function thisMonth() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7); }
  function todayYmd() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()); }
  function pct(n) { return String(n).replace('.', ','); }
  var REP_KIND = { Draft: 'neutral', Terbit: 'ok', Arsip: 'butter' };
  var PS_KIND = { Final: 'info', Dibayar: 'ok', Draft: 'neutral', Batal: 'err' };
  var TABS = [['investor', 'Investor'], ['laporan', 'Laporan'], ['profit', 'Profit Sharing'], ['info', 'Pengumuman'], ['landing', 'Landing']];
  var A = { tab: 'investor', inv: null, rep: null, ps: null, ann: null, content: null, psPer: '' };

  function fileToDataUrl(f) {
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = function () { rej(new Error('Berkas tidak bisa dibaca.')); }; r.readAsDataURL(f); });
  }
  function invOptions(withAll) {
    var o = withAll ? [{ value: '*', label: 'Semua investor (laporan umum)' }] : [];
    return o.concat(((A.inv && A.inv.list) || []).map(function (i) { return { value: i.investor_id, label: i.nama + (i.instansi ? ' · ' + i.instansi : '') }; }));
  }
  function invName(id) { if (id === '*') return 'Semua investor'; var i = ((A.inv && A.inv.list) || []).find(function (x) { return x.investor_id === id; }); return i ? i.nama : id; }
  function actionRow(html) { return isAdmin() ? html : ''; }
  function toolbar(el, btnHtml) { return '<div class="flex flex-wrap items-center justify-between gap-2 mb-3"><div class="flex gap-2">' + App.Export.bar() + '</div>' + (isAdmin() ? btnHtml : '') + '</div>'; }

  // ============================================================
  // TAB: INVESTOR
  // ============================================================
  function paintInv(el) {
    var d = A.inv, box = $('[data-panel]', el);
    box.innerHTML = toolbar(el, '<button type="button" class="btn btn-primary btn-sm" data-inew>' + UI.icon('plus', 16) + 'Tambah investor</button>') +
      (d.total_porsi > 100 ? '<div class="note note-warn mb-3">' + UI.icon('alert', 18, 'shrink-0 mt-0.5') + '<span>Total porsi investor aktif <b>' + pct(d.total_porsi) + '%</b>, melebihi 100%. Periksa kembali porsi masing-masing.</span></div>' : '') +
      '<p class="text-sm text-ink-2 mb-3">Total porsi investor aktif: <b class="tnum text-ink">' + pct(d.total_porsi) + '%</b>. Buat akun berperan Investor lebih dulu di menu Akun Staf, lalu hubungkan di sini.</p>' +
      (d.list.length ? '<ul class="grid md:grid-cols-2 gap-3">' + d.list.map(function (i) {
        return '<li class="card p-4 grid gap-1.5 content-start min-w-0"><div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="font-semibold break-words">' + esc(i.nama) + '</div><div class="text-xs text-ink-2 break-all">' + esc(i.email) + '</div></div>' +
          '<div class="shrink-0 text-right"><div class="font-heading text-xl font-semibold tnum">' + pct(i.porsi_persen) + '%</div>' + UI.chip(i.status, i.status === 'Aktif' ? 'ok' : 'neutral') + '</div></div>' +
          '<div class="text-sm text-ink-2 break-words">' + (i.instansi ? esc(i.instansi) + ' · ' : '') + 'bergabung ' + esc(UI.fmtDate(i.bergabung)) + (i.akun_aktif ? '' : ' · <span class="text-err">akun nonaktif</span>') + '</div>' +
          (i.catatan ? '<div class="text-xs text-ink-2 break-words">' + esc(i.catatan) + '</div>' : '') +
          actionRow('<div class="pt-1"><button type="button" class="btn btn-outline btn-sm" data-iedit="' + esc(i.investor_id) + '">Ubah</button></div>') + '</li>';
      }).join('') + '</ul>' : UI.empty({ icon: 'users', title: 'Belum ada investor', text: 'Hubungkan akun berperan Investor agar bisa masuk ke portal.' }));
  }
  function invSpec() {
    return { title: 'Daftar Investor', subtitle: 'Total porsi aktif ' + pct(A.inv.total_porsi) + '%', filename: 'investor', sections: [{
      name: 'Investor', heading: 'Daftar investor',
      columns: [{ key: 'investor_id', label: 'ID' }, { key: 'nama', label: 'Nama', w: 3 }, { key: 'email', label: 'Email', w: 4 }, { key: 'instansi', label: 'Instansi', w: 3 }, { key: 'porsi_persen', label: 'Porsi', type: 'pct' }, { get: function (i) { return UI.fmtDate(i.bergabung); }, label: 'Bergabung', w: 2 }, { key: 'status', label: 'Status' }],
      rows: A.inv.list, total: { label: 'Total porsi aktif', values: { porsi_persen: A.inv.total_porsi } }
    }] };
  }
  function invForm(el, inv) {
    var free = (A.inv && A.inv.akun_bebas) || [];
    var m = UI.modal({
      title: inv ? 'Ubah investor' : 'Tambah investor',
      body: '<form novalidate class="grid gap-3">' +
        (inv ? '<div class="text-sm"><b>' + esc(inv.nama) + '</b> <span class="text-ink-2">· ' + esc(inv.email) + '</span></div>' :
          UI.select({ id: 'iv-user', label: 'Akun Investor', required: true, value: '', options: [{ value: '', label: free.length ? 'Pilih akun' : 'Tidak ada akun Investor yang belum terhubung' }].concat(free.map(function (u) { return { value: u.user_id, label: u.nama + ' · ' + u.email }; })) })) +
        UI.field({ id: 'iv-ins', label: 'Instansi / perusahaan', maxlength: 80, value: inv ? inv.instansi : '', autocomplete: 'off' }) +
        UI.field({ id: 'iv-porsi', label: 'Porsi bagi hasil (%)', required: true, inputmode: 'decimal', maxlength: 6, value: inv ? inv.porsi_persen : '', hint: 'Antara 0 dan 100, boleh desimal (mis. 12,5).' }) +
        UI.field({ id: 'iv-gab', label: 'Tanggal bergabung', type: 'date', value: inv ? inv.bergabung : todayYmd(), max: todayYmd() }) +
        UI.select({ id: 'iv-st', label: 'Status', value: inv ? inv.status : 'Aktif', options: ['Aktif', 'Nonaktif'] }) +
        '<div><label class="label" for="iv-cat">Catatan internal</label><textarea class="input" id="iv-cat" rows="2" maxlength="300">' + esc(inv ? inv.catatan : '') + '</textarea></div>' +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">Simpan</button></div></form>'
    });
    var form = $('form', m.el);
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var porsi = $('#iv-porsi', form).value.trim().replace(',', '.'), d = { investor_id: inv ? inv.investor_id : undefined, user_id: inv ? undefined : $('#iv-user', form).value, instansi: $('#iv-ins', form).value.trim(), porsi_persen: porsi, bergabung: $('#iv-gab', form).value, status: $('#iv-st', form).value, catatan: $('#iv-cat', form).value.trim() };
      if (!inv && !d.user_id) return UI.fieldError(form, 'iv-user', 'Pilih akun Investor.');
      if (porsi === '' || isNaN(Number(porsi)) || Number(porsi) < 0 || Number(porsi) > 100) return UI.fieldError(form, 'iv-porsi', 'Isi angka 0 sampai 100.');
      var btn = $('[type=submit]', form); UI.busyBtn(btn, true, 'Menyimpan…');
      var r = await App.api('investorSave', d);
      UI.busyBtn(btn, false);
      if (!r.success) return UI.formError(form, r.message);
      UI.toast(r.message, 'ok'); m.close(true); load(el, true);
    });
  }

  // ============================================================
  // TAB: LAPORAN
  // ============================================================
  function paintRep(el) {
    var d = A.rep, box = $('[data-panel]', el);
    box.innerHTML = toolbar(el, '<button type="button" class="btn btn-primary btn-sm" data-rnew>' + UI.icon('plus', 16) + 'Unggah laporan</button>') +
      (d.list.length ? '<ul class="grid gap-3">' + d.list.map(function (r) {
        return '<li class="card p-4 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center"><div class="min-w-0"><div class="flex flex-wrap items-center gap-2"><b class="break-words">' + esc(r.judul) + '</b>' + UI.chip(periodeLabel(r.periode), 'butter') + UI.chip(r.status, REP_KIND[r.status]) + '</div>' +
          '<div class="text-sm text-ink-2 mt-0.5">Untuk: ' + esc(r.untuk) + (r.file_nama ? ' · ' + esc(r.file_nama) : '') + '</div>' + (r.ringkasan ? '<div class="text-xs text-ink-2 mt-0.5 break-words">' + esc(r.ringkasan) + '</div>' : '') + '</div>' +
          '<div class="flex flex-wrap gap-2">' + (r.ada_file ? '<button type="button" class="btn btn-outline btn-sm" data-ropen="' + esc(r.report_id) + '">' + UI.icon('eye', 16) + 'Lihat</button>' : '') + actionRow('<button type="button" class="btn btn-outline btn-sm" data-redit="' + esc(r.report_id) + '">Ubah</button>') + '</div></li>';
      }).join('') + '</ul>' + (d.truncated ? '<p class="text-xs text-ink-2 mt-2">Menampilkan ' + UI.num(d.list.length) + ' dari ' + UI.num(d.count) + ' laporan terbaru.</p>' : '') :
        UI.empty({ icon: 'receipt', title: 'Belum ada laporan', text: 'Unggah PDF laporan bulanan, lalu terbitkan agar tampil di portal investor.' }));
  }
  function repSpec() {
    return { title: 'Laporan Investor', subtitle: UI.num(A.rep.list.length) + ' laporan', filename: 'laporan-investor', sections: [{
      name: 'Laporan', heading: 'Laporan bulanan investor',
      columns: [{ get: function (r) { return periodeLabel(r.periode); }, label: 'Periode', w: 2 }, { key: 'judul', label: 'Judul', w: 4 }, { key: 'untuk', label: 'Untuk', w: 3 }, { key: 'status', label: 'Status' }, { key: 'file_nama', label: 'Berkas', w: 3 }, { get: function (r) { return r.published_at ? UI.fmtDate(r.published_at) : ''; }, label: 'Terbit', w: 2 }],
      rows: A.rep.list
    }] };
  }
  function repForm(el, rep) {
    var m = UI.modal({
      title: rep ? 'Ubah laporan' : 'Unggah laporan', wide: true,
      body: '<form novalidate class="grid gap-3">' +
        UI.select({ id: 'rp-inv', label: 'Penerima', required: true, value: rep ? rep.investor_id : '', options: [{ value: '', label: 'Pilih penerima' }].concat(invOptions(true)) }) +
        '<div class="grid sm:grid-cols-2 gap-3">' + UI.field({ id: 'rp-per', label: 'Periode (bulan)', type: 'month', required: true, value: rep ? rep.periode : thisMonth() }) +
        UI.select({ id: 'rp-st', label: 'Status', value: rep ? rep.status : 'Draft', options: [{ value: 'Draft', label: 'Draft (belum tampil)' }, { value: 'Terbit', label: 'Terbit (tampil di portal)' }, { value: 'Arsip', label: 'Arsip (disembunyikan)' }] }) + '</div>' +
        UI.field({ id: 'rp-jud', label: 'Judul', required: true, maxlength: 120, value: rep ? rep.judul : '', autocomplete: 'off' }) +
        '<div><label class="label" for="rp-rin">Ringkasan</label><textarea class="input" id="rp-rin" rows="3" maxlength="1000">' + esc(rep ? rep.ringkasan : '') + '</textarea></div>' +
        '<div><label class="label" for="rp-file">Berkas PDF' + (rep ? '' : '<span class="req" aria-hidden="true">*</span>') + '</label><input class="input" id="rp-file" type="file" accept="application/pdf,.pdf">' +
        '<div class="hint">Maksimal 2,5 MB. ' + (rep ? 'Kosongkan bila tidak mengganti berkas' + (rep.file_nama ? ' (' + esc(rep.file_nama) + ')' : '') + '.' : 'Wajib diisi.') + '</div><div data-err-for="rp-file"></div></div>' +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">Simpan</button></div></form>'
    });
    var form = $('form', m.el);
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var f = $('#rp-file', form).files[0], d = { report_id: rep ? rep.report_id : undefined, investor_id: $('#rp-inv', form).value, periode: $('#rp-per', form).value, status: $('#rp-st', form).value, judul: $('#rp-jud', form).value.trim(), ringkasan: $('#rp-rin', form).value.trim() };
      if (!d.investor_id) return UI.fieldError(form, 'rp-inv', 'Pilih penerima.');
      if (!/^\d{4}-\d{2}$/.test(d.periode)) return UI.fieldError(form, 'rp-per', 'Pilih bulan laporan.');
      if (d.judul.length < 3) return UI.fieldError(form, 'rp-jud', 'Judul minimal 3 karakter.');
      if (!rep && !f) return UI.fieldError(form, 'rp-file', 'Pilih berkas PDF.');
      if (f) {
        if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') return UI.fieldError(form, 'rp-file', 'Berkas harus PDF.');
        if (f.size > 2560 * 1024) return UI.fieldError(form, 'rp-file', 'Ukuran maksimal 2,5 MB.');
      }
      var btn = $('[type=submit]', form); UI.busyBtn(btn, true, f ? 'Mengunggah…' : 'Menyimpan…');
      try { if (f) { d.file = await fileToDataUrl(f); d.file_nama = f.name; } } catch (err) { UI.busyBtn(btn, false); return UI.formError(form, err.message); }
      var r = await App.api('investorReportSave', d);
      UI.busyBtn(btn, false);
      if (!r.success) return UI.formError(form, r.message);
      UI.toast(r.message, 'ok'); m.close(true); load(el, true);
    });
  }

  // ============================================================
  // TAB: PROFIT SHARING
  // ============================================================
  function paintPs(el) {
    var d = A.ps, box = $('[data-panel]', el);
    box.innerHTML = toolbar(el, '<div class="flex gap-2"><button type="button" class="btn btn-outline btn-sm" data-psuggest>' + UI.icon('chart', 16) + 'Hitung saran</button><button type="button" class="btn btn-primary btn-sm" data-psnew>' + UI.icon('plus', 16) + 'Catat profit sharing</button></div>') +
      '<div class="flex flex-wrap items-end gap-2 mb-3">' + UI.field({ id: 'ps-per', label: 'Filter periode', type: 'month', value: A.psPer, cls: 'w-48' }) + (A.psPer ? '<button type="button" class="btn btn-ghost btn-sm" data-psclear>Semua periode</button>' : '') + '</div>' +
      '<div class="grid grid-cols-2 gap-3 mb-3"><div class="card p-3.5"><div class="text-xs font-semibold text-ink-2">Sudah dibayar</div><div class="font-heading text-xl font-semibold tnum mt-1">' + UI.rp(d.totals.dibayar) + '</div></div>' +
      '<div class="card p-3.5"><div class="text-xs font-semibold text-ink-2">Final, belum dibayar</div><div class="font-heading text-xl font-semibold tnum mt-1">' + UI.rp(d.totals.final) + '</div></div></div>' +
      (d.list.length ? '<div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-xs text-ink-2 border-b divider"><th class="py-2 pr-3 font-semibold">Periode</th><th class="py-2 pr-3 font-semibold">Investor</th><th class="py-2 pr-3 font-semibold text-right">Laba dasar</th><th class="py-2 pr-3 font-semibold text-right">%</th><th class="py-2 pr-3 font-semibold text-right">Bagi hasil</th><th class="py-2 pr-3 font-semibold">Status</th><th class="py-2"></th></tr></thead><tbody>' +
        d.list.map(function (p) {
          return '<tr class="border-b divider last:border-0 ' + (p.status === 'Batal' ? 'opacity-60' : '') + '"><td class="py-2 pr-3 whitespace-nowrap">' + esc(periodeLabel(p.periode)) + '</td><td class="py-2 pr-3 min-w-[8rem]">' + esc(p.nama) + '</td><td class="py-2 pr-3 text-right tnum whitespace-nowrap">' + UI.rp(p.laba_dasar) + '</td><td class="py-2 pr-3 text-right tnum">' + pct(p.persen) + '</td><td class="py-2 pr-3 text-right tnum font-semibold whitespace-nowrap">' + UI.rp(p.nominal) + '</td><td class="py-2 pr-3">' + UI.chip(p.status, PS_KIND[p.status]) + '</td><td class="py-2 text-right">' +
            (isAdmin() && p.status !== 'Batal' ? '<button type="button" class="btn btn-outline btn-sm" data-psedit="' + esc(p.ps_id) + '">Ubah</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div><p class="text-xs text-ink-2 mt-2">' + UI.num(d.count) + ' catatan' + (d.truncated ? ' · menampilkan sebagian' : '') + '. Hanya yang berstatus Final atau Dibayar terlihat oleh investor.</p>' :
        UI.empty({ icon: 'wallet', title: 'Belum ada profit sharing', text: A.psPer ? 'Tidak ada catatan pada periode ini.' : 'Gunakan “Hitung saran” untuk melihat perkiraan dari laba bulan tertentu.' }));
  }
  function psSpec() {
    return { title: 'Profit Sharing Investor', subtitle: A.psPer ? periodeLabel(A.psPer) : 'Semua periode', filename: 'profit-sharing', landscape: true,
      kpi: [['Sudah dibayar', UI.rp(A.ps.totals.dibayar)], ['Final, belum dibayar', UI.rp(A.ps.totals.final)]],
      sections: [{
        name: 'Profit Sharing', heading: 'Profit sharing investor',
        columns: [{ get: function (p) { return periodeLabel(p.periode); }, label: 'Periode', w: 2 }, { key: 'nama', label: 'Investor', w: 3 }, { key: 'laba_dasar', label: 'Laba dasar', type: 'rp', w: 2 }, { key: 'persen', label: 'Persen', type: 'pct' }, { key: 'nominal', label: 'Bagi hasil', type: 'rp', w: 2 }, { key: 'status', label: 'Status' }, { get: function (p) { return p.tanggal_bayar ? UI.fmtDate(p.tanggal_bayar) : ''; }, label: 'Dibayar', w: 2 }, { key: 'alokasi', label: 'Alokasi', w: 4 }, { key: 'catatan', label: 'Catatan', w: 3 }],
        rows: A.ps.list.filter(function (p) { return p.status !== 'Batal'; }), note: 'Catatan berstatus Batal tidak disertakan.'
      }] };
  }
  function psForm(el, p, pre) {
    var edit = !!p, locked = edit && p.status !== 'Draft';
    var base = p || pre || {};
    var stOpts = !edit ? ['Draft', 'Final', 'Dibayar'] : p.status === 'Draft' ? ['Draft', 'Final', 'Dibayar', 'Batal'] : p.status === 'Final' ? ['Final', 'Dibayar', 'Batal'] : ['Dibayar', 'Batal'];
    var m = UI.modal({
      title: edit ? 'Ubah profit sharing' : 'Catat profit sharing', wide: true,
      body: '<form novalidate class="grid gap-3">' +
        (locked ? '<div class="note note-info">' + UI.icon('info', 18, 'shrink-0 mt-0.5') + '<span>Nominal dan dasar perhitungan terkunci setelah Final. Untuk koreksi, batalkan lalu buat ulang.</span></div>' : '') +
        '<div class="grid sm:grid-cols-2 gap-3">' + UI.select({ id: 'ps-inv', label: 'Investor', required: true, value: base.investor_id || '', disabled: edit, options: [{ value: '', label: 'Pilih investor' }].concat(invOptions(false)) }) +
        UI.field({ id: 'ps-per2', label: 'Periode (bulan)', type: 'month', required: true, value: base.periode || A.psPer || thisMonth(), readonly: edit }) + '</div>' +
        '<div class="grid sm:grid-cols-3 gap-3">' + UI.field({ id: 'ps-laba', label: 'Laba dasar (Rp)', inputmode: 'numeric', maxlength: 14, required: true, value: base.laba_dasar !== undefined ? base.laba_dasar : '', readonly: locked }) +
        UI.field({ id: 'ps-pst', label: 'Persentase (%)', inputmode: 'decimal', maxlength: 6, required: true, value: base.persen !== undefined ? base.persen : (base.porsi_persen !== undefined ? base.porsi_persen : ''), readonly: locked }) +
        UI.field({ id: 'ps-nom', label: 'Bagi hasil (Rp)', inputmode: 'numeric', maxlength: 14, required: true, value: base.nominal !== undefined ? base.nominal : '', readonly: locked, hint: locked ? undefined : 'Ketik sendiri atau isi otomatis dari laba × persen.' }) + '</div>' +
        (locked ? '' : '<div><button type="button" class="btn btn-ghost btn-sm" data-calc>' + UI.icon('refresh', 14) + 'Hitung nominal dari laba × persen</button></div>') +
        UI.field({ id: 'ps-ali', label: 'Alokasi keuntungan', maxlength: 400, value: base.alokasi || '', hint: 'Mis. 60% dibagikan, 40% dikembangkan kembali. Tampil di portal investor.', autocomplete: 'off' }) +
        '<div class="grid sm:grid-cols-2 gap-3">' + UI.select({ id: 'ps-st', label: 'Status', value: edit ? p.status : 'Draft', options: stOpts }) +
        '<div data-paid hidden>' + UI.field({ id: 'ps-tgl', label: 'Tanggal dibayar', type: 'date', value: (p && p.tanggal_bayar) || todayYmd(), max: todayYmd() }) + '</div></div>' +
        UI.field({ id: 'ps-cat', label: 'Catatan', maxlength: 300, value: base.catatan || '', autocomplete: 'off' }) +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">Simpan</button></div></form>'
    });
    var form = $('form', m.el), stSel = $('#ps-st', form);
    function sync() { $('[data-paid]', form).hidden = stSel.value !== 'Dibayar'; }
    stSel.addEventListener('change', sync); sync();
    function num(id) { return Number(String($('#' + id, form).value).replace(/[^\d.,-]/g, '').replace(',', '.')); }
    var calc = $('[data-calc]', form);
    if (calc) calc.addEventListener('click', function () {
      var l = num('ps-laba'), pc = num('ps-pst');
      if (!isFinite(l) || !isFinite(pc)) return UI.toast('Isi laba dasar dan persentase dulu.', 'warn');
      $('#ps-nom', form).value = String(Math.max(0, Math.floor(l * pc / 100 + 1e-9)));
    });
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var d = { ps_id: edit ? p.ps_id : undefined, investor_id: edit ? p.investor_id : $('#ps-inv', form).value, periode: edit ? p.periode : $('#ps-per2', form).value, laba_dasar: num('ps-laba'), persen: num('ps-pst'), nominal: num('ps-nom'), alokasi: $('#ps-ali', form).value.trim(), status: stSel.value, tanggal_bayar: $('#ps-tgl', form).value, catatan: $('#ps-cat', form).value.trim() };
      if (!d.investor_id) return UI.fieldError(form, 'ps-inv', 'Pilih investor.');
      if (!/^\d{4}-\d{2}$/.test(d.periode)) return UI.fieldError(form, 'ps-per2', 'Pilih bulan.');
      if (!locked) {
        if (!isFinite(d.laba_dasar)) return UI.fieldError(form, 'ps-laba', 'Isi angka laba dasar.');
        if (!isFinite(d.persen) || d.persen < 0 || d.persen > 100) return UI.fieldError(form, 'ps-pst', 'Isi persentase 0 sampai 100.');
        if (!isFinite(d.nominal) || d.nominal < 0) return UI.fieldError(form, 'ps-nom', 'Isi nominal bagi hasil.');
      }
      if (d.status === 'Batal' && !(await UI.confirm({ title: 'Batalkan profit sharing?', message: 'Catatan ini disembunyikan dari investor dan tidak bisa diubah lagi.', okText: 'Ya, batalkan', danger: true }))) return;
      var btn = $('[type=submit]', form); UI.busyBtn(btn, true, 'Menyimpan…');
      var r = await App.api('profitSharingSave', d);
      UI.busyBtn(btn, false);
      if (!r.success) return UI.formError(form, r.message);
      UI.toast(r.message, 'ok'); m.close(true); load(el, true);
    });
  }
  function suggestModal(el) {
    var m = UI.modal({
      title: 'Saran profit sharing', wide: true,
      body: '<div class="grid gap-3"><div class="flex flex-wrap items-end gap-2">' + UI.field({ id: 'sg-per', label: 'Periode (bulan)', type: 'month', value: A.psPer || thisMonth(), cls: 'w-48' }) + '</div><div data-sg></div></div>'
    });
    async function run() {
      var per = $('#sg-per', m.el).value, box = $('[data-sg]', m.el);
      if (!/^\d{4}-\d{2}$/.test(per)) { box.innerHTML = ''; return; }
      box.innerHTML = UI.loading('Menghitung dari jurnal…');
      var r = await App.api('profitSharingPreview', { periode: per });
      if (!r.success) { box.innerHTML = '<div class="note note-err">' + esc(r.message) + '</div>'; return; }
      var d = r.data;
      box.innerHTML = '<dl class="kv mb-3"><dt>Pendapatan</dt><dd class="tnum">' + UI.rp(d.pendapatan) + '</dd><dt>Pengeluaran</dt><dd class="tnum">' + UI.rp(d.pengeluaran) + '</dd><dt>Laba</dt><dd class="tnum font-semibold ' + (d.laba < 0 ? 'text-err' : '') + '">' + UI.rp(d.laba) + '</dd></dl>' +
        (d.rows.length ? '<ul class="grid gap-2">' + d.rows.map(function (x) {
          return '<li class="card p-3 flex flex-wrap items-center justify-between gap-2"><div class="min-w-0"><div class="font-semibold break-words">' + esc(x.nama) + '</div><div class="text-xs text-ink-2">Porsi ' + pct(x.porsi_persen) + '% · saran ' + UI.rp(x.saran_nominal) + '</div></div>' +
            (x.sudah ? UI.chip('Sudah ada · ' + x.sudah.status, 'neutral') : (isAdmin() ? '<button type="button" class="btn btn-primary btn-sm" data-use="' + esc(x.investor_id) + '">Pakai saran</button>' : '')) + '</li>';
        }).join('') + '</ul>' : '<p class="text-sm text-ink-2">Belum ada investor aktif.</p>') +
        '<p class="text-xs text-ink-2 mt-3">' + esc(d.catatan) + '</p>';
      m.sug = d;
    }
    m.el.addEventListener('change', function (e) { if (e.target.id === 'sg-per') run(); });
    m.el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-use]'); if (!b || !m.sug) return;
      var x = m.sug.rows.find(function (r) { return r.investor_id === b.getAttribute('data-use'); }), per = m.sug.periode, laba = Math.max(0, m.sug.laba);
      m.close(true);
      psForm(el, null, { investor_id: x.investor_id, periode: per, laba_dasar: laba, persen: x.porsi_persen, nominal: x.saran_nominal });
    });
    run();
  }

  // ============================================================
  // TAB: PENGUMUMAN
  // ============================================================
  function paintAnn(el) {
    var d = A.ann, box = $('[data-panel]', el);
    box.innerHTML = toolbar(el, '<button type="button" class="btn btn-primary btn-sm" data-anew>' + UI.icon('plus', 16) + 'Buat pengumuman</button>') +
      (d.list.length ? '<ul class="grid gap-3">' + d.list.map(function (a) {
        return '<li class="card p-4 grid gap-1.5"><div class="flex flex-wrap items-start justify-between gap-2"><div class="min-w-0"><b class="break-words">' + esc(a.judul) + '</b><div class="text-xs text-ink-2">Untuk: ' + esc(a.untuk) + ' · ' + esc(UI.fmtDate(a.created_at)) + '</div></div>' + UI.chip(a.status, a.status === 'Aktif' ? 'ok' : 'neutral') + '</div>' +
          '<p class="text-sm text-ink-2 whitespace-pre-line break-words">' + esc(a.teks) + '</p>' + actionRow('<div><button type="button" class="btn btn-outline btn-sm" data-aedit="' + esc(a.ann_id) + '">Ubah</button></div>') + '</li>';
      }).join('') + '</ul>' : UI.empty({ icon: 'bell', title: 'Belum ada pengumuman', text: 'Pengumuman aktif tampil di portal investor yang dituju.' }));
  }
  function annSpec() {
    return { title: 'Pengumuman Investor', subtitle: UI.num(A.ann.list.length) + ' pengumuman', filename: 'pengumuman-investor', sections: [{
      name: 'Pengumuman', heading: 'Pengumuman investor',
      columns: [{ get: function (a) { return UI.fmtDate(a.created_at); }, label: 'Tanggal', w: 2 }, { key: 'judul', label: 'Judul', w: 4 }, { key: 'untuk', label: 'Untuk', w: 3 }, { key: 'status', label: 'Status' }, { key: 'teks', label: 'Isi', w: 6 }],
      rows: A.ann.list
    }] };
  }
  function annForm(el, a) {
    var all = !a || a.target === '*', sel = all ? [] : String(a.target).split(',');
    var m = UI.modal({
      title: a ? 'Ubah pengumuman' : 'Buat pengumuman', wide: true,
      body: '<form novalidate class="grid gap-3">' + UI.field({ id: 'an-jud', label: 'Judul', required: true, maxlength: 120, value: a ? a.judul : '', autocomplete: 'off' }) +
        '<div><label class="label" for="an-teks">Isi pengumuman<span class="req" aria-hidden="true">*</span></label><textarea class="input" id="an-teks" rows="5" maxlength="1500">' + esc(a ? a.teks : '') + '</textarea><div data-err-for="an-teks"></div></div>' +
        '<fieldset class="grid gap-2"><legend class="label">Penerima</legend>' + UI.switchRow({ id: 'an-all', label: 'Semua investor', checked: all }) +
        '<div data-who class="grid gap-1 ' + (all ? 'hidden' : '') + '">' + invOptions(false).map(function (o) {
          return '<label class="flex items-center gap-2 text-sm py-1"><input type="checkbox" value="' + esc(o.value) + '" ' + (sel.indexOf(o.value) > -1 ? 'checked' : '') + '><span class="min-w-0 break-words">' + esc(o.label) + '</span></label>';
        }).join('') + '</div><div data-err-for="an-all"></div></fieldset>' +
        UI.select({ id: 'an-st', label: 'Status', value: a ? a.status : 'Aktif', options: ['Aktif', 'Nonaktif'] }) +
        '<div data-form-error></div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">Simpan</button></div></form>'
    });
    var form = $('form', m.el);
    $('#an-all', form).addEventListener('change', function (e) { $('[data-who]', form).classList.toggle('hidden', e.target.checked); });
    form.addEventListener('submit', async function (e) {
      e.preventDefault(); UI.clearErrors(form);
      var jud = $('#an-jud', form).value.trim(), teks = $('#an-teks', form).value.trim(), allOn = $('#an-all', form).checked;
      var ids = Array.prototype.map.call(form.querySelectorAll('[data-who] input:checked'), function (x) { return x.value; });
      if (jud.length < 3) return UI.fieldError(form, 'an-jud', 'Judul minimal 3 karakter.');
      if (teks.length < 3) return UI.fieldError(form, 'an-teks', 'Isi minimal 3 karakter.');
      if (!allOn && !ids.length) return UI.fieldError(form, 'an-all', 'Pilih minimal satu investor atau aktifkan “Semua investor”.');
      var btn = $('[type=submit]', form); UI.busyBtn(btn, true, 'Menyimpan…');
      var r = await App.api('investorAnnSave', { ann_id: a ? a.ann_id : undefined, judul: jud, teks: teks, target: allOn ? '*' : ids, status: $('#an-st', form).value });
      UI.busyBtn(btn, false);
      if (!r.success) return UI.formError(form, r.message);
      UI.toast(r.message, 'ok'); m.close(true); load(el, true);
    });
  }

  // ============================================================
  // TAB: LANDING
  // ============================================================
  function hlRow(h, i) {
    return '<div class="card p-3 grid gap-2" data-hl><div class="flex items-center justify-between gap-2"><span class="text-xs font-semibold text-ink-2">Poin ' + (i + 1) + '</span>' + (isAdmin() ? '<button type="button" class="btn btn-ghost btn-sm text-err" data-hlrm>Hapus</button>' : '') + '</div>' +
      '<input class="input" data-hj maxlength="60" placeholder="Judul poin" aria-label="Judul poin ' + (i + 1) + '" value="' + esc(h.judul) + '" ' + (isAdmin() ? '' : 'readonly') + '>' +
      '<textarea class="input" data-ht rows="2" maxlength="240" placeholder="Penjelasan singkat" aria-label="Isi poin ' + (i + 1) + '" ' + (isAdmin() ? '' : 'readonly') + '>' + esc(h.teks) + '</textarea></div>';
  }
  function paintLanding(el) {
    var d = A.content, c = d.content, ro = !isAdmin();
    $('[data-panel]', el).innerHTML = '<form novalidate class="grid gap-4 max-w-2xl" data-land>' +
      (ro ? '<div class="note note-info">' + UI.icon('info', 18, 'shrink-0 mt-0.5') + '<span>Anda melihat konten ini dalam mode baca. Admin yang mengubahnya.</span></div>' : '') +
      '<div class="flex flex-wrap gap-2"><a class="btn btn-outline btn-sm" href="#/investor">' + UI.icon('eye', 16) + 'Lihat landing</a></div>' +
      UI.field({ id: 'ld-head', label: 'Judul landing', required: true, maxlength: 100, value: c.headline, readonly: ro, autocomplete: 'off' }) +
      '<div><label class="label" for="ld-intro">Pengantar<span class="req" aria-hidden="true">*</span></label><textarea class="input" id="ld-intro" rows="4" maxlength="700" ' + (ro ? 'readonly' : '') + '>' + esc(c.intro) + '</textarea><div data-err-for="ld-intro"></div></div>' +
      '<div class="grid gap-2"><div class="flex items-center justify-between gap-2"><span class="label !mb-0">Poin keunggulan (maks. 6)</span>' + (ro ? '' : '<button type="button" class="btn btn-outline btn-sm" data-hladd>' + UI.icon('plus', 14) + 'Tambah poin</button>') + '</div><div class="grid gap-2" data-hls>' + c.highlights.map(hlRow).join('') + '</div></div>' +
      UI.field({ id: 'ld-cta', label: 'Teks tombol konsultasi', required: true, maxlength: 40, value: c.cta_text, readonly: ro, hint: d.wa ? 'Tombol mengarah ke WhatsApp ' + d.wa + '.' : 'Isi nomor “Konsultasi investor” di Pengaturan agar tombol tampil.' }) +
      UI.field({ id: 'ld-book', label: 'Tautan booklet (https)', type: 'url', maxlength: 500, value: c.booklet_url, readonly: ro, placeholder: 'https://…', hint: ro ? '' : 'Tempel tautan sendiri, atau unggah PDF di bawah (tautan terisi otomatis).' }) +
      (ro ? '' : '<div><label class="label" for="ld-file">Unggah booklet (PDF, maks. 2,5 MB)</label><div class="flex flex-wrap gap-2"><input class="input grow min-w-[12rem]" id="ld-file" type="file" accept="application/pdf,.pdf"><button type="button" class="btn btn-outline" data-bk>' + UI.icon('upload', 16) + 'Unggah</button></div><div class="hint">Booklet berupa tautan publik: siapa pun yang memegang tautannya bisa membukanya.</div><div data-err-for="ld-file"></div></div>') +
      '<div data-form-error></div>' + (ro ? '' : '<div><button type="submit" class="btn btn-primary">Simpan landing</button></div>') + '</form>';
  }
  function landingBind(el) {
    el.addEventListener('click', async function (e) {
      var form = $('[data-land]', el); if (!form || !form.contains(e.target)) return;
      if (e.target.closest('[data-hladd]')) {
        var box = $('[data-hls]', form);
        if (box.children.length >= 6) return UI.toast('Maksimal 6 poin.', 'warn');
        box.insertAdjacentHTML('beforeend', hlRow({ judul: '', teks: '' }, box.children.length)); return;
      }
      var rm = e.target.closest('[data-hlrm]');
      if (rm) { rm.closest('[data-hl]').remove(); return; }
      if (e.target.closest('[data-bk]')) {
        var f = $('#ld-file', form).files[0], b = e.target.closest('[data-bk]');
        UI.clearErrors(form);
        if (!f) return UI.fieldError(form, 'ld-file', 'Pilih berkas PDF.');
        if (f.size > 2560 * 1024) return UI.fieldError(form, 'ld-file', 'Ukuran maksimal 2,5 MB.');
        UI.busyBtn(b, true, 'Mengunggah…');
        var data; try { data = await fileToDataUrl(f); } catch (err) { UI.busyBtn(b, false); return UI.formError(form, err.message); }
        var r = await App.api('investorBookletUpload', { file: data });
        UI.busyBtn(b, false);
        if (!r.success) return UI.formError(form, r.message);
        $('#ld-book', form).value = r.data.booklet_url; $('#ld-file', form).value = ''; App.invalidate('inv:public');
        UI.toast(r.message, 'ok');
      }
    });
    el.addEventListener('submit', async function (e) {
      var form = e.target.closest('[data-land]'); if (!form) return;
      e.preventDefault(); UI.clearErrors(form);
      var hl = Array.prototype.map.call(form.querySelectorAll('[data-hl]'), function (r) { return { judul: $('[data-hj]', r).value.trim(), teks: $('[data-ht]', r).value.trim() }; }).filter(function (h) { return h.judul || h.teks; });
      var d = { headline: $('#ld-head', form).value.trim(), intro: $('#ld-intro', form).value.trim(), highlights: hl, cta_text: $('#ld-cta', form).value.trim(), booklet_url: $('#ld-book', form).value.trim() };
      if (d.headline.length < 3) return UI.fieldError(form, 'ld-head', 'Judul minimal 3 karakter.');
      if (d.intro.length < 3) return UI.fieldError(form, 'ld-intro', 'Pengantar minimal 3 karakter.');
      if (d.cta_text.length < 3) return UI.fieldError(form, 'ld-cta', 'Teks tombol minimal 3 karakter.');
      if (d.booklet_url && !/^https:\/\/\S+$/i.test(d.booklet_url)) return UI.fieldError(form, 'ld-book', 'Tautan harus diawali https://');
      var btn = $('[type=submit]', form); UI.busyBtn(btn, true, 'Menyimpan…');
      var r = await App.api('investorContentSave', d);
      UI.busyBtn(btn, false);
      if (!r.success) return UI.formError(form, r.message);
      App.invalidate('inv:public'); UI.toast(r.message, 'ok'); load(el, true);
    });
  }

  // ============================================================
  // Pemuatan & kerangka
  // ============================================================
  function load(el, force) {
    var box = $('[data-panel]', el), t = A.tab;
    var call = t === 'investor' ? ['investorAdmin', {}] : t === 'laporan' ? ['investorReportAdmin', {}] : t === 'profit' ? ['profitSharingAdmin', A.psPer ? { periode: A.psPer } : {}] : t === 'info' ? ['investorAnnAdmin', {}] : ['investorContentGet', {}];
    var have = t === 'investor' ? A.inv : t === 'laporan' ? A.rep : t === 'profit' ? A.ps : t === 'info' ? A.ann : A.content;
    if (!have) box.innerHTML = UI.loading('Memuat…');
    var need = (!A.inv && t !== 'investor') ? App.api('investorAdmin', {}, { silent: true }).then(function (r) { if (r.success) A.inv = r.data; }) : Promise.resolve();
    return need.then(function () { return App.api(call[0], call[1], { silent: !!have }); }).then(function (r) {
      if (A.tab !== t) return;
      if (!r.success) { box.innerHTML = errBox(r); return; }
      if (t === 'investor') { A.inv = r.data; paintInv(el); } else if (t === 'laporan') { A.rep = r.data; paintRep(el); } else if (t === 'profit') { A.ps = r.data; paintPs(el); } else if (t === 'info') { A.ann = r.data; paintAnn(el); } else { A.content = r.data; paintLanding(el); }
      if (force && t !== 'investor') App.api('investorAdmin', {}, { silent: true }).then(function (x) { if (x.success) A.inv = x.data; });
    });
  }
  function drawTabs(el) {
    $('[data-tabs]', el).innerHTML = TABS.map(function (t) { return '<button type="button" role="tab" class="tab" data-tab="' + t[0] + '" aria-selected="' + (A.tab === t[0]) + '">' + t[1] + '</button>'; }).join('');
  }
  var SPEC = { investor: invSpec, laporan: repSpec, profit: psSpec, info: annSpec };

  Router.register('admin/investors', {
    access: ['admin', 'owner'], layout: 'admin', title: 'Investor',
    template: function () {
      return '<div class="grid grid-cols-1 gap-5 max-w-5xl"><div class="flex flex-wrap items-start justify-between gap-3"><div><h1 class="font-heading text-2xl font-semibold">Investor</h1>' +
        '<p class="text-sm text-ink-2">Kelola investor, laporan bulanan, profit sharing, pengumuman, dan landing publik.</p></div>' +
        '<button type="button" class="btn btn-outline btn-sm" data-reload aria-label="Segarkan data">' + UI.icon('refresh', 16) + 'Segarkan</button></div>' +
        '<div class="card"><div class="tabs px-2" role="tablist" aria-label="Bagian Investor" data-tabs></div><div class="p-4 sm:p-5" data-panel role="tabpanel"></div></div></div>';
    },
    init: function (el) {
      el.addEventListener('click', async function (e) {
        var t = e.target.closest('[data-tab]');
        if (t) { A.tab = t.getAttribute('data-tab'); drawTabs(el); return load(el); }
        if (e.target.closest('[data-reload]')) return load(el, true);
        var b;
        if (e.target.closest('[data-inew]')) return invForm(el, null);
        if ((b = e.target.closest('[data-iedit]'))) return invForm(el, A.inv.list.find(function (x) { return x.investor_id === b.getAttribute('data-iedit'); }));
        if (e.target.closest('[data-rnew]')) return repForm(el, null);
        if ((b = e.target.closest('[data-redit]'))) return repForm(el, A.rep.list.find(function (x) { return x.report_id === b.getAttribute('data-redit'); }));
        if ((b = e.target.closest('[data-ropen]'))) return App.Investor.openReport(b.getAttribute('data-ropen'), b);
        if (e.target.closest('[data-psnew]')) return psForm(el, null, null);
        if (e.target.closest('[data-psuggest]')) return suggestModal(el);
        if ((b = e.target.closest('[data-psedit]'))) return psForm(el, A.ps.list.find(function (x) { return x.ps_id === b.getAttribute('data-psedit'); }), null);
        if (e.target.closest('[data-psclear]')) { A.psPer = ''; return load(el, true); }
        if (e.target.closest('[data-anew]')) return annForm(el, null);
        if ((b = e.target.closest('[data-aedit]'))) return annForm(el, A.ann.list.find(function (x) { return x.ann_id === b.getAttribute('data-aedit'); }));
      });
      el.addEventListener('change', function (e) {
        if (e.target.id === 'ps-per' && /^\d{4}-\d{2}$|^$/.test(e.target.value)) { A.psPer = e.target.value; load(el, true); }
      });
      landingBind(el);
      App.Export.bind($('[data-panel]', el), function () {
        var f = SPEC[A.tab]; if (!f || !((A.tab === 'investor' && A.inv) || (A.tab === 'laporan' && A.rep) || (A.tab === 'profit' && A.ps) || (A.tab === 'info' && A.ann))) { UI.toast('Data belum siap.', 'warn'); return null; }
        return f();
      });
    },
    show: function (el) { drawTabs(el); load(el); }
  });
})();
