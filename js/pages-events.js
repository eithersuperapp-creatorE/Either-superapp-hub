/**
 * pages-events.js — Event untuk pengunjung & Member: daftar event, detail + pendaftaran, pembayaran (transfer / tautan),
 * dan "Tiket Saya" (QR e-ticket yang dipindai petugas di pintu masuk).
 *
 * Aturan pendaftaran dicek server (level, kuota, jadwal). Layar ini hanya menampilkan hasilnya.
 */
(function () {
  'use strict';
  var App = window.App, UI = window.UI, esc = UI.esc, Router = App.Router, S = App.state;
  var $ = UI.$;

  function errBox(r) { return UI.empty({ icon: 'alert', title: 'Gagal memuat', text: r.message, html: '<button type="button" class="btn btn-primary" data-reload>Coba lagi</button>' }); }
  function fmtRange(e) {
    var a = UI.fmtDate(e.mulai, true), b = new Date(e.selesai), s = new Date(e.mulai);
    var same = s.toDateString() === b.toDateString();
    return same ? a + ' – ' + b.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }) : a + ' → ' + UI.fmtDate(e.selesai, true);
  }
  function priceChip(e) { return e.tipe === 'Berbayar' ? UI.chip(UI.rp(e.harga), 'butter', 'tag') : UI.chip('Gratis', 'ok', 'check'); }
  function lvlName(l) { return l === 'Community' ? App.label('customer', 'Community') : App.label('customer', 'Member'); }
  var REG = {
    'Menunggu Pembayaran': ['Menunggu pembayaran', 'warn', 'clock'],
    'Menunggu Verifikasi': ['Menunggu verifikasi', 'info', 'clock'],
    'Terdaftar': ['Terdaftar', 'ok', 'check'],
    'Ditolak': ['Ditolak', 'err', 'x'],
    'Dibatalkan': ['Dibatalkan', 'neutral', 'x']
  };
  function regChip(st) { var x = REG[st] || [st, 'neutral']; return UI.chip(x[0], x[1], x[2]); }
  function poster(url, cls) {
    return '<div class="img-slot bg-tint grid place-items-center text-primary/30 ' + (cls || '') + '">' +
      (url ? '<img src="' + esc(url) + '" alt="" loading="lazy" decoding="async" class="content-img w-full h-full object-cover" referrerpolicy="no-referrer">' : UI.icon('calendar', 32)) + '</div>';
  }

  // ------------------------------------------------------------
  // Panel pembayaran (dipakai di detail event & Tiket Saya)
  // ------------------------------------------------------------
  function payPanel(reg, pay, ev) {
    if (!pay || (!pay.transfer && !pay.link)) return '<div class="note note-info">' + UI.icon('info', 18, 'shrink-0 mt-0.5') + '<span class="text-sm">Cara pembayaran belum diatur. Hubungi Admin.</span></div>';
    var opts = [{ value: '', label: 'Pilih cara bayar' }];
    if (pay.transfer) pay.transfer.methods.forEach(function (m) { opts.push({ value: m, label: m }); });
    if (pay.link) opts.push({ value: 'Link Pembayaran', label: 'Link Pembayaran' });
    var h = '<div class="grid gap-3"><dl class="kv"><dt>Total bayar</dt><dd class="font-semibold tnum">' + UI.rp(reg.nominal) + '</dd></dl>';
    if (reg.catatan) h += '<div class="note note-warn">' + UI.icon('alert', 18, 'shrink-0 mt-0.5') + '<span class="text-sm">' + esc(reg.catatan) + '</span></div>';
    if (pay.transfer && pay.transfer.instructions) h += '<div class="card-flat p-3 text-sm whitespace-pre-line">' + esc(pay.transfer.instructions) + '</div>';
    if (pay.link) h += '<a class="btn btn-outline" href="' + esc(pay.link) + '" target="_blank" rel="noopener noreferrer">' + UI.icon('wallet', 16) + 'Buka link pembayaran</a>';
    h += '<form data-evpay="' + esc(reg.reg_id) + '" novalidate class="grid gap-3">' +
      UI.select({ id: 'evp-metode-' + reg.reg_id, label: 'Cara pembayaran', required: true, options: opts }) +
      '<div><span class="label">Bukti pembayaran<span class="req" aria-hidden="true">*</span></span><div class="flex items-center gap-3">' +
      '<label class="btn btn-outline cursor-pointer" data-upload-lbl>' + UI.icon('upload', 16) + '<span>Pilih foto bukti</span>' +
      '<input type="file" data-evfile accept="image/png,image/jpeg,image/webp" class="sr-only" aria-label="Foto bukti pembayaran"></label>' +
      '<img data-prev alt="Pratinjau bukti pembayaran" class="h-16 w-16 rounded-md object-cover border divider" hidden></div><div data-err-for="evp-file-' + esc(reg.reg_id) + '"></div></div>' +
      UI.field({ id: 'evp-ref-' + reg.reg_id, label: 'Nomor referensi (opsional)', maxlength: 80, autocomplete: 'off' }) +
      '<div data-form-error></div><div><button type="submit" class="btn btn-primary">Kirim bukti</button></div></form></div>';
    return h;
  }

  /** Pasang penanganan unggah + kirim bukti di sebuah elemen halaman. onDone dipanggil setelah sukses. */
  function bindPay(el, onDone) {
    el.addEventListener('change', async function (e) {
      if (!e.target.matches('[data-evfile]')) return;
      var form = e.target.closest('form'), f = e.target.files && e.target.files[0], rid = form.getAttribute('data-evpay');
      if (!f) return;
      UI.fieldError(form, 'evp-file-' + rid, '');
      try {
        form._bukti = await App.compressImage(f, 1400, 0.82);
        var img = $('[data-prev]', form); img.src = form._bukti; img.hidden = false; $('[data-upload-lbl] span', form).textContent = 'Ganti foto';
      } catch (err) { form._bukti = ''; UI.fieldError(form, 'evp-file-' + rid, err.message); }
    });
    el.addEventListener('submit', async function (e) {
      var form = e.target.closest('[data-evpay]'); if (!form) return;
      e.preventDefault();
      var rid = form.getAttribute('data-evpay'), btn = $('[type=submit]', form);
      UI.clearErrors(form);
      var metode = $('#evp-metode-' + rid, form).value;
      if (!metode) { UI.fieldError(form, 'evp-metode-' + rid, 'Pilih cara pembayaran.'); return $('#evp-metode-' + rid, form).focus(); }
      if (!form._bukti) return UI.fieldError(form, 'evp-file-' + rid, 'Unggah foto bukti pembayaran.');
      UI.busyBtn(btn, true, 'Mengirim…');
      var r = await App.api('eventPaymentProof', { reg_id: rid, metode: metode, bukti: form._bukti, referensi: $('#evp-ref-' + rid, form).value.trim() });
      UI.busyBtn(btn, false);
      if (!r.success) return UI.formError(form, r.message);
      UI.toast(r.message || 'Bukti terkirim.', 'ok');
      App.invalidate('events:tickets');
      onDone();
    });
  }

  // ------------------------------------------------------------
  // Tiket (QR) — modal & cetak
  // ------------------------------------------------------------
  function ticketHtml(reg) {
    var ev = reg.event || {}, code = reg.ticket_code || (reg.ticket && reg.ticket.code) || '', qr = '';
    try { qr = window.QR.svg(code, { label: 'QR tiket ' + code, size: 200 }); } catch (err) { qr = '<div class="text-xs text-ink-2">QR tidak dapat dibuat.</div>'; }
    return '<div class="ticket-print text-center grid gap-2 justify-items-center">' +
      '<div class="font-heading text-lg font-semibold leading-snug">' + esc(ev.judul || '') + '</div>' +
      '<div class="text-xs text-ink-2">' + esc(ev.mulai ? UI.fmtDate(ev.mulai, true) : '') + (ev.lokasi ? ' · ' + esc(ev.lokasi) : '') + '</div>' +
      '<div class="bg-white rounded-md p-3 border divider w-52 max-w-full">' + qr + '</div>' +
      '<div class="font-mono tnum text-lg font-bold tracking-[.2em] text-black select-all">' + esc(code) + '</div>' +
      '<div class="text-xs text-ink-2">Satu tiket hanya berlaku untuk satu kali pemindaian.</div></div>';
  }
  function showTicket(reg) {
    var m = UI.modal({
      title: 'E-ticket',
      body: '<div data-tk>' + ticketHtml(reg) + '</div><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-5">' +
        '<button type="button" class="btn btn-outline" data-copy>' + UI.icon('copy', 16) + 'Salin kode</button>' +
        '<button type="button" class="btn btn-primary" data-print>' + UI.icon('printer', 16) + 'Cetak / Simpan PDF</button></div>'
    });
    m.el.addEventListener('click', function (e) {
      if (e.target.closest('[data-copy]')) UI.copy(reg.ticket_code || (reg.ticket && reg.ticket.code)).then(function (ok) { UI.toast(ok ? 'Kode disalin.' : 'Gagal menyalin.', ok ? 'ok' : 'err'); });
      if (e.target.closest('[data-print]')) {
        var root = $('#print-root');
        root.innerHTML = $('[data-tk]', m.el).outerHTML;
        document.body.classList.add('printing-card');
        var clean = function () { document.body.classList.remove('printing-card'); root.innerHTML = ''; window.removeEventListener('afterprint', clean); };
        window.addEventListener('afterprint', clean);
        setTimeout(function () { window.print(); setTimeout(clean, 1500); }, 60);
      }
    });
  }
  App.ticketModal = showTicket;

  // ------------------------------------------------------------
  // Daftar event
  // ------------------------------------------------------------
  var L = { scope: 'upcoming', data: {} };

  function card(e) {
    var mine = e.mine ? regChip(e.mine.status) : '';
    var full = e.sisa !== null && e.sisa <= 0 && !e.mine;
    return '<a class="card overflow-hidden grid content-start hover:shadow-md transition-shadow" href="#/event?id=' + encodeURIComponent(e.event_id) + '">' +
      '<div class="relative">' + poster(e.poster, 'aspect-[16/9]') + '<span class="absolute top-2 left-2">' + priceChip(e) + '</span>' +
      (e.status === 'Dibatalkan' ? '<span class="absolute top-2 right-2">' + UI.chip('Dibatalkan', 'err') + '</span>' : '') + '</div>' +
      '<div class="p-3.5 grid gap-1.5"><h2 class="font-heading text-lg font-semibold leading-snug line-clamp-2">' + esc(e.judul) + '</h2>' +
      '<div class="text-sm text-ink-2 flex items-start gap-1.5">' + UI.icon('calendar', 14, 'mt-0.5 shrink-0') + '<span>' + esc(UI.fmtDate(e.mulai, true)) + '</span></div>' +
      (e.lokasi ? '<div class="text-sm text-ink-2 flex items-start gap-1.5"><span class="mt-0.5 shrink-0">' + UI.icon('store', 14) + '</span><span class="min-w-0 break-words">' + esc(e.lokasi) + '</span></div>' : '') +
      '<div class="flex flex-wrap items-center gap-1.5 pt-1">' + mine +
      (e.min_level === 'Community' ? UI.chip(lvlName('Community'), 'blush', 'star') : '') +
      (full ? UI.chip('Penuh', 'err') : (e.sisa !== null && !e.mine && L.scope === 'upcoming' ? UI.chip('Sisa ' + UI.num(e.sisa), 'neutral') : '')) + '</div></div></a>';
  }

  function paintList(el, d) {
    var box = $('[data-grid]', el);
    L.data[L.scope] = d;
    $('[data-count]', el).textContent = d.list.length ? d.list.length + ' event' : ' ';
    box.innerHTML = d.list.length ? d.list.map(card).join('') :
      '<div class="col-span-full">' + UI.empty({ icon: 'calendar', title: L.scope === 'upcoming' ? 'Belum ada event mendatang' : 'Belum ada event yang lewat', text: L.scope === 'upcoming' ? 'Pantau terus, event baru akan muncul di sini.' : 'Event yang sudah selesai akan tersimpan di sini.' }) + '</div>';
  }
  function loadList(el, force) {
    var box = $('[data-grid]', el), sc = L.scope;
    if (!L.data[sc]) box.innerHTML = new Array(4).join('<div class="card overflow-hidden"><div class="skel aspect-[16/9]"></div><div class="p-3.5"><div class="skel h-4 mb-2"></div><div class="skel h-4 w-1/2"></div></div></div>');
    else paintList(el, L.data[sc]);
    return App.swr('events:list:' + sc + ':' + (S.user ? S.user.user_id || S.user.role : 'g'), 'eventList', { scope: sc }, function (d) { if (L.scope === sc) paintList(el, d); }, {
      fresh: 30000, force: !!force, onError: function (r) { box.innerHTML = '<div class="col-span-full">' + errBox(r) + '</div>'; }
    });
  }

  Router.register('events', {
    access: 'public', layout: 'customer', title: 'Event',
    template: function () {
      return '<div class="grid grid-cols-1 gap-4"><div class="flex flex-wrap items-end justify-between gap-3"><div><h1 class="font-heading text-2xl font-semibold">Event</h1>' +
        '<p class="text-sm text-ink-2" data-count aria-live="polite">&nbsp;</p></div>' +
        '<a class="btn btn-outline btn-sm" href="#/tickets" data-tix-link hidden>' + UI.icon('tag', 16) + 'Tiket Saya</a></div>' +
        '<div class="tabs" role="tablist" aria-label="Jadwal event"><button type="button" role="tab" class="tab" data-scope="upcoming">Mendatang</button><button type="button" role="tab" class="tab" data-scope="past">Sudah lewat</button></div>' +
        '<div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4" data-grid></div></div>';
    },
    init: function (el) {
      el.addEventListener('click', function (e) {
        var t = e.target.closest('[data-scope]');
        if (t) { L.scope = t.getAttribute('data-scope'); syncTabs(el); return loadList(el, false); }
        if (e.target.closest('[data-reload]')) loadList(el, true);
      });
    },
    show: function (el) {
      $('[data-tix-link]', el).hidden = !(S.user && S.user.role === 'customer');
      syncTabs(el); loadList(el, false);
    }
  });
  function syncTabs(el) { UI.$$('[data-scope]', el).forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-scope') === L.scope)); }); }

  // ------------------------------------------------------------
  // Detail event
  // ------------------------------------------------------------
  var D = { id: '', d: null };

  function actionCard(d) {
    var e = d.event, m = d.mine, c = d.can;
    if (m) {
      var h = '<section class="card p-4 grid gap-3" aria-labelledby="ev-ah"><div class="flex items-center justify-between gap-2"><h2 id="ev-ah" class="font-heading text-lg font-semibold">Pendaftaran kamu</h2>' + regChip(m.status) + '</div>';
      if (m.status === 'Terdaftar') {
        h += '<p class="text-sm text-ink-2">Kamu sudah terdaftar. Tunjukkan e-ticket saat masuk.</p><div class="flex flex-wrap gap-2">' +
          '<button type="button" class="btn btn-primary" data-showtix>' + UI.icon('tag', 16) + 'Lihat e-ticket</button>' +
          (!(m.nominal > 0) && !d.ended ? '<button type="button" class="btn btn-outline" data-cancelreg>Batalkan</button>' : '') + '</div>' +
          (m.nominal > 0 ? '<p class="text-xs text-ink-2">Tiket berbayar tidak bisa dibatalkan sendiri. Hubungi Admin bila ada kendala.</p>' : '');
      } else if (m.status === 'Menunggu Verifikasi') {
        h += '<p class="text-sm text-ink-2">Bukti pembayaran sudah dikirim. Admin akan memeriksanya, lalu e-ticket dikirim ke kamu.</p>';
      } else if (m.status === 'Menunggu Pembayaran') {
        h += '<div data-paybox>' + payPanel(m, d.pay, e) + '</div><div><button type="button" class="btn btn-ghost btn-sm" data-cancelreg>Batalkan pendaftaran</button></div>';
      }
      return h + '</section>';
    }
    if (c.ok) {
      return '<section class="card p-4 grid gap-3" aria-labelledby="ev-ah"><h2 id="ev-ah" class="font-heading text-lg font-semibold">Daftar event ini</h2>' +
        '<dl class="kv"><dt>Tiket</dt><dd class="font-semibold">' + (e.tipe === 'Berbayar' ? UI.rp(e.harga) : 'Gratis') + '</dd>' +
        (e.sisa !== null ? '<dt>Sisa kuota</dt><dd class="tnum">' + UI.num(e.sisa) + '</dd>' : '') + '</dl>' +
        (e.tipe === 'Berbayar' ? '<p class="text-xs text-ink-2">Setelah mendaftar, kamu akan diminta membayar dan mengunggah bukti. Kuota ditahan untukmu selama menunggu pembayaran.</p>' : '') +
        '<div><button type="button" class="btn btn-primary" data-register>' + (e.tipe === 'Berbayar' ? 'Daftar & bayar' : 'Daftar sekarang') + '</button></div></section>';
    }
    var cta = '';
    if (c.why === 'login') cta = S.user ? '' : '<div class="flex flex-wrap gap-2"><a class="btn btn-primary" href="#/login">Masuk</a><a class="btn btn-outline" href="#/register">Daftar</a></div>';
    if (c.why === 'level') cta = '<a class="btn btn-primary" href="#/community">Gabung ' + esc(lvlName('Community')) + '</a>';
    return '<section class="card p-4 grid gap-3" aria-labelledby="ev-ah"><h2 id="ev-ah" class="font-heading text-lg font-semibold">Pendaftaran</h2>' +
      '<div class="note note-info">' + UI.icon('info', 18, 'shrink-0 mt-0.5') + '<span class="text-sm">' + esc(S.user && c.why === 'login' && S.user.role !== 'customer' ? 'Pendaftaran event hanya untuk akun pelanggan.' : c.msg) + '</span></div>' + cta + '</section>';
  }

  function paintDetail(el, d) {
    D.d = d;
    var e = d.event;
    var speakers = d.speakers.length ? '<section class="grid gap-2" aria-labelledby="ev-sh"><h2 id="ev-sh" class="font-heading text-lg font-semibold">Pembicara</h2><ul class="grid sm:grid-cols-2 gap-2">' +
      d.speakers.map(function (s) {
        return '<li class="card-flat p-3"><div class="font-semibold">' + esc(s.nama) + '</div>' + (s.jabatan ? '<div class="text-xs text-ink-2">' + esc(s.jabatan) + '</div>' : '') +
          (s.bio ? '<p class="text-sm text-ink-2 mt-1">' + esc(s.bio) + '</p>' : '') + '</li>';
      }).join('') + '</ul></section>' : '';
    $('[data-body]', el).innerHTML = '<div class="grid lg:grid-cols-[1fr_340px] gap-5 items-start"><div class="grid gap-4 min-w-0">' +
      '<div class="card overflow-hidden">' + (e.poster ? poster(e.poster, 'aspect-[16/9]') : '') + '<div class="p-4 grid gap-2"><div class="flex flex-wrap items-center gap-1.5">' + priceChip(e) +
      (e.min_level === 'Community' ? UI.chip(lvlName('Community'), 'blush', 'star') : '') + (e.sisa !== null && !d.ended ? UI.chip('Sisa kuota ' + UI.num(e.sisa), e.sisa > 0 ? 'neutral' : 'err') : '') + (e.status === 'Dibatalkan' ? UI.chip('Dibatalkan', 'err') : '') + (d.ended ? UI.chip('Selesai', 'neutral') : '') + '</div>' +
      '<h1 class="font-heading text-2xl font-semibold leading-snug">' + esc(e.judul) + '</h1>' +
      '<div class="text-sm text-ink-2 flex items-start gap-1.5">' + UI.icon('calendar', 16, 'mt-0.5 shrink-0') + '<span>' + esc(fmtRange(e)) + '</span></div>' +
      (e.lokasi ? '<div class="text-sm text-ink-2 flex items-start gap-1.5"><span class="mt-0.5 shrink-0">' + UI.icon('store', 16) + '</span><span class="min-w-0 break-words">' + esc(e.lokasi) + '</span></div>' : '') + '</div></div>' +
      (e.deskripsi ? '<section class="card p-4"><h2 class="font-heading text-lg font-semibold mb-2">Tentang event</h2><p class="text-sm whitespace-pre-line break-words">' + esc(e.deskripsi) + '</p></section>' : '') +
      speakers + '</div><div class="grid gap-3 lg:sticky lg:top-20" data-action>' + actionCard(d) + '</div></div>';
  }

  Router.register('event', {
    access: 'public', layout: 'customer', title: 'Detail Event',
    template: function () {
      return '<div class="grid gap-4"><div><a href="#/events" class="btn btn-ghost btn-sm -ml-2">' + UI.icon('chevronLeft', 16) + 'Semua event</a></div><div data-body></div></div>';
    },
    init: function (el) {
      bindPay(el, function () { loadDetail(el, true); });
      el.addEventListener('click', async function (e) {
        if (e.target.closest('[data-reload]')) return loadDetail(el, true);
        var b;
        if ((b = e.target.closest('[data-register]'))) {
          UI.busyBtn(b, true, 'Mendaftar…');
          var r = await App.api('eventRegister', { event_id: D.id });
          UI.busyBtn(b, false);
          if (!r.success) { UI.toast(r.message, 'err'); return loadDetail(el, true); }
          UI.toast(r.message, 'ok'); invalidate(); loadDetail(el, true);
        }
        if (e.target.closest('[data-showtix]') && D.d && D.d.mine) {
          showTicket({ ticket_code: D.d.mine.ticket_code, event: D.d.event });
        }
        if ((b = e.target.closest('[data-cancelreg]'))) {
          if (!(await UI.confirm({ title: 'Batalkan pendaftaran?', message: 'Kuota akan dilepas dan tiket tidak berlaku lagi.', okText: 'Ya, batalkan', danger: true }))) return;
          UI.busyBtn(b, true, 'Membatalkan…');
          var r2 = await App.api('eventCancel', { reg_id: D.d.mine.reg_id });
          UI.busyBtn(b, false);
          if (!r2.success) return UI.toast(r2.message, 'err');
          UI.toast(r2.message, 'ok'); invalidate(); loadDetail(el, true);
        }
      });
    },
    show: function (el, params) {
      var id = String((params && params.id) || '');
      if (id !== D.id) { D.id = id; D.d = null; $('[data-body]', el).innerHTML = ''; }
      loadDetail(el, false);
    }
  });
  function invalidate() { App.invalidate('events:tickets'); ['upcoming', 'past'].forEach(function (s) { App.invalidate('events:list:' + s + ':' + (S.user ? S.user.user_id || S.user.role : 'g')); }); }
  function loadDetail(el, force) {
    var body = $('[data-body]', el);
    if (!D.d) body.innerHTML = UI.loading('Memuat event…');
    return App.swr('event:' + D.id + ':' + (S.user ? S.user.user_id || S.user.role : 'g'), 'eventGet', { event_id: D.id }, function (d) { paintDetail(el, d); }, {
      fresh: 15000, force: !!force, onError: function (r) { body.innerHTML = errBox(r); }
    });
  }

  // ------------------------------------------------------------
  // Tiket Saya
  // ------------------------------------------------------------
  var T = { d: null };
  function ticketRow(r) {
    var ev = r.event || {}, tk = r.ticket, used = tk && tk.status === 'Dipakai', batal = tk && tk.status === 'Batal';
    var h = '<li class="card p-4 grid gap-3"><div class="flex items-start justify-between gap-2"><div class="min-w-0"><a class="font-heading text-lg font-semibold leading-snug hover:underline" href="#/event?id=' + encodeURIComponent(r.event_id) + '">' + esc(ev.judul || r.event_id) + '</a>' +
      '<div class="text-sm text-ink-2 mt-0.5">' + esc(ev.mulai ? UI.fmtDate(ev.mulai, true) : '') + (ev.lokasi ? ' · ' + esc(ev.lokasi) : '') + '</div></div>' +
      '<div class="flex flex-col items-end gap-1 shrink-0">' + regChip(r.status) + (used ? UI.chip('Sudah dipakai', 'neutral', 'check') : '') + (batal && r.status === 'Terdaftar' ? UI.chip('Tiket batal', 'err') : '') + '</div></div>';
    if (r.status === 'Terdaftar' && tk) {
      h += '<div class="flex flex-wrap items-center gap-2"><span class="font-mono tnum font-bold tracking-wider">' + esc(tk.code) + '</span>' +
        (!used && !batal ? '<button type="button" class="btn btn-primary btn-sm" data-tix="' + esc(r.reg_id) + '">' + UI.icon('tag', 16) + 'Tampilkan QR</button>' : '') + '</div>' +
        (used ? '<div class="text-xs text-ink-2">Dipindai ' + esc(UI.fmtDate(tk.used_at, true)) + '</div>' : '');
    } else if (r.status === 'Menunggu Pembayaran') {
      h += '<details class="group"><summary class="btn btn-outline btn-sm w-fit cursor-pointer">Bayar sekarang</summary><div class="pt-3" data-ev="' + esc(r.event_id) + '">' + payPanel(r, r.pay, ev) + '</div></details>';
    } else if (r.status === 'Menunggu Verifikasi') {
      h += '<p class="text-sm text-ink-2">Bukti pembayaran sedang diperiksa Admin.</p>';
    } else if (r.catatan) {
      h += '<p class="text-xs text-ink-2">' + esc(r.catatan) + '</p>';
    }
    return h + '</li>';
  }
  function paintTix(el, d) {
    T.d = d;
    $('[data-list]', el).innerHTML = d.list.length ? '<ul class="grid gap-3">' + d.list.map(ticketRow).join('') + '</ul>' :
      UI.empty({ icon: 'tag', title: 'Belum ada tiket', text: 'Daftar ke sebuah event dan tiketmu akan muncul di sini.', html: '<a class="btn btn-primary" href="#/events">Lihat event</a>' });
  }
  function loadTix(el, force) {
    var box = $('[data-list]', el);
    if (!T.d) box.innerHTML = UI.loading('Memuat tiket…');
    return App.swr('events:tickets', 'myTickets', {}, function (d) { paintTix(el, d); }, { fresh: 0, force: !!force, onError: function (r) { box.innerHTML = errBox(r); } });
  }
  Router.register('tickets', {
    access: ['customer'], layout: 'customer', title: 'Tiket Saya',
    template: function () {
      return '<div class="max-w-2xl mx-auto grid gap-4"><div class="flex flex-wrap items-center justify-between gap-2"><div><h1 class="font-heading text-2xl font-semibold">Tiket Saya</h1>' +
        '<p class="text-sm text-ink-2">Pendaftaran event dan e-ticket kamu.</p></div><a class="btn btn-outline btn-sm" href="#/events">' + UI.icon('calendar', 16) + 'Cari event</a></div><div data-list></div></div>';
    },
    init: function (el) {
      bindPay(el, function () { loadTix(el, true); });
      el.addEventListener('click', function (e) {
        if (e.target.closest('[data-reload]')) return loadTix(el, true);
        var b = e.target.closest('[data-tix]');
        if (b && T.d) { var r = T.d.list.find(function (x) { return x.reg_id === b.getAttribute('data-tix'); }); if (r) showTicket(r); }
      });
    },
    show: function (el) { loadTix(el, false); }
  });
})();
