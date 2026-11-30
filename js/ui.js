/**
 * ui.js — Komponen antarmuka bersama: toast, bilah progres, loader beranimasi, modal, konfirmasi,
 * pembuat field formulir, format tanggal/angka. Semua string pengguna di-escape lewat UI.esc().
 */
(function () {
  'use strict';
  var App = window.App, Icons = window.Icons;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var UI = window.UI = { $: $, $$: $$ };

  UI.esc = function (s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; });
  };
  var esc = UI.esc;
  UI.icon = function (n, size, cls) { return Icons.svg(n, size, cls); };

  // ============================================================
  // Animasi menunggu: bilah progres + pil pemuat + splash
  // ============================================================
  var MSGS = ['Menyeduh data…', 'Menghangatkan oven…', 'Menakar biji kopi…', 'Menyiapkan cangkir…', 'Hampir siap…'];
  var SLOW_MSG = 'Server sedang bangun, sebentar lagi…';
  var pbar, pill, pillMsg, tShow, tRot, tSlow, rot = 0, started = 0;

  function setMsg(el, text) {
    if (!el) return;
    el.style.opacity = 0;
    setTimeout(function () { el.textContent = text; el.style.opacity = 1; }, 120);
  }

  App.hooks.busy = function (n) {
    pbar = pbar || $('#pbar'); pill = pill || $('#loader-pill'); pillMsg = pillMsg || $('#loader-msg');
    if (n > 0 && !started) {
      started = Date.now(); rot = 0;
      pbar.classList.add('on');
      pillMsg.textContent = MSGS[0];
      tShow = setTimeout(function () {                       // tidak berkedip untuk permintaan cepat
        pill.classList.add('on');
        tRot = setInterval(function () { rot = (rot + 1) % MSGS.length; setMsg(pillMsg, MSGS[rot]); }, 2200);
      }, 700);
      tSlow = setTimeout(function () {                       // > 5 dtk: jujur bahwa server sedang bangun
        clearInterval(tRot); pill.classList.add('on'); setMsg(pillMsg, SLOW_MSG);
      }, 5000);
    } else if (n === 0 && started) {
      clearTimeout(tShow); clearTimeout(tSlow); clearInterval(tRot);
      started = 0; pbar.classList.remove('on'); pill.classList.remove('on');
    }
  };

  var splashT;
  UI.splash = {
    start: function () {
      var el = $('#splash-msg'), i = 0;
      splashT = setInterval(function () { i = (i + 1) % MSGS.length; setMsg(el, MSGS[i]); }, 1800);
      setTimeout(function () { if ($('#splash') && !$('#splash').classList.contains('done')) { clearInterval(splashT); setMsg(el, SLOW_MSG); } }, 5000);
    },
    name: function (n) { var e = $('#splash-name'); if (e && n) e.textContent = n; },
    hide: function () {
      clearInterval(splashT);
      var s = $('#splash'); if (!s) return;
      s.classList.add('done'); setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 500);
    }
  };

  UI.cup = function (size, cls) {
    return '<svg class="cup ' + (cls || '') + '" viewBox="0 0 64 64" width="' + (size || 48) + '" height="' + (size || 48) + '" aria-hidden="true"><g><path class="steam" d="M24 22c-3-4 3-6 0-10"/><path class="steam" d="M32 22c-3-4 3-6 0-10"/><path class="steam" d="M40 22c-3-4 3-6 0-10"/></g><g class="body"><path d="M14 28h34v12a14 14 0 0 1-14 14h-6A14 14 0 0 1 14 40z" fill="currentColor"/><path d="M48 31h4a6 6 0 0 1 0 12h-5" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><rect x="10" y="57" width="44" height="3" rx="1.5" fill="currentColor" opacity=".3"/></g></svg>';
  };

  /** Blok pemuat di dalam halaman (saat belum ada cache sama sekali). */
  UI.loading = function (text) {
    return '<div class="flex flex-col items-center justify-center gap-3 py-16 text-primary" role="status">' + UI.cup(56) + '<div class="text-sm text-ink-2">' + esc(text || MSGS[0]) + '</div></div>';
  };
  UI.skel = function (lines, cls) {
    var h = '';
    for (var i = 0; i < (lines || 3); i++) h += '<div class="skel h-4 mb-3" style="width:' + (i % 3 === 2 ? 55 : 100 - i * 8) + '%"></div>';
    return '<div class="' + (cls || '') + '" aria-hidden="true">' + h + '</div>';
  };

  UI.busyBtn = function (btn, on, text) {
    if (!btn) return;
    if (on) {
      btn._orig = btn.innerHTML; btn.disabled = true; btn.setAttribute('aria-busy', 'true');
      btn.innerHTML = '<span class="spin" aria-hidden="true"></span><span>' + esc(text || 'Memproses…') + '</span>';
    } else {
      btn.disabled = false; btn.removeAttribute('aria-busy');
      if (btn._orig !== undefined) { btn.innerHTML = btn._orig; btn._orig = undefined; }
    }
  };

  // ============================================================
  // Toast
  // ============================================================
  var TOAST_ICON = { ok: 'check', err: 'alert', warn: 'alert', info: 'info' };
  UI.toast = function (msg, type, ms) {
    type = type === 'success' ? 'ok' : type === 'error' ? 'err' : (type || 'info');
    var box = $('#toasts'), t = document.createElement('div');
    t.className = 'toast toast-' + type + ' pointer-events-auto';
    t.setAttribute('role', type === 'err' ? 'alert' : 'status');
    t.innerHTML = '<span class="mt-0.5 shrink-0 ' + (type === 'ok' ? 'text-ok' : type === 'err' ? 'text-err' : type === 'warn' ? 'text-warn' : 'text-info') + '">' + Icons.svg(TOAST_ICON[type] || 'info', 18) + '</span><span class="min-w-0 break-words">' + esc(msg) + '</span>';
    box.appendChild(t);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    var close = function () { t.classList.add('out'); setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 220); };
    setTimeout(close, ms || (type === 'err' ? 6500 : 4000));
    t.addEventListener('click', close);
  };
  App.hooks.toast = UI.toast;

  // ============================================================
  // Modal (aksesibel: fokus terkunci, ESC, kembalikan fokus)
  // ============================================================
  var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  var modalSeq = 0;
  UI.modal = function (o) {
    var root = $('#modal-root'), prevFocus = document.activeElement, id = 'm' + (++modalSeq);
    var back = document.createElement('div'); back.className = 'modal-back';
    back.innerHTML = '<div class="modal ' + (o.wide ? 'wide' : '') + '" role="dialog" aria-modal="true" aria-labelledby="' + id + '-t">' +
      '<div class="flex items-start justify-between gap-3 px-5 pt-5 pb-2"><h2 id="' + id + '-t" class="font-heading text-xl font-semibold text-ink">' + esc(o.title || '') + '</h2>' +
      (o.persistent ? '' : '<button type="button" class="btn btn-ghost btn-icon -mr-2 -mt-1" data-close aria-label="Tutup">' + Icons.svg('x', 20) + '</button>') + '</div>' +
      '<div class="px-5 pb-5" data-body>' + (o.body || '') + '</div></div>';
    root.appendChild(back);
    var box = back.firstChild, resolve, closed = new Promise(function (r) { resolve = r; }), isClosed = false;
    var api = { el: box, body: $('[data-body]', box), closed: closed };
    api.close = function (val) {
      if (isClosed) return; isClosed = true;
      document.removeEventListener('keydown', onKey, true);
      back.style.opacity = 0; back.style.transition = 'opacity .12s';
      setTimeout(function () { if (back.parentNode) back.parentNode.removeChild(back); }, 120);
      if (prevFocus && prevFocus.focus) try { prevFocus.focus(); } catch (e) { /* abaikan */ }
      resolve(val);
    };
    function onKey(e) {
      if (e.key === 'Escape' && !o.persistent) { e.stopPropagation(); api.close(undefined); return; }
      if (e.key !== 'Tab') return;
      var f = $$(FOCUSABLE, box).filter(function (x) { return x.offsetParent !== null; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', onKey, true);
    back.addEventListener('mousedown', function (e) { if (e.target === back && !o.persistent) api.close(undefined); });
    box.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) api.close(undefined); });
    setTimeout(function () {
      var f = $(o.focus || 'input:not([type=hidden]),select,textarea', box) || $('button:not([data-close])', box) || $('[data-close]', box);
      if (f) f.focus();
    }, 30);
    if (o.onOpen) o.onOpen(api);
    return api;
  };

  UI.confirm = function (o) {
    return new Promise(function (resolve) {
      var m = UI.modal({
        title: o.title || 'Konfirmasi',
        body: '<p class="text-sm text-ink-2 mb-5">' + esc(o.message || '') + '</p><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">' +
          '<button type="button" class="btn btn-outline" data-no>' + esc(o.cancelText || 'Batal') + '</button>' +
          '<button type="button" class="btn ' + (o.danger ? 'btn-danger' : 'btn-primary') + '" data-yes>' + esc(o.okText || 'Ya, lanjutkan') + '</button></div>',
        focus: '[data-no]'
      });
      m.el.addEventListener('click', function (e) {
        if (e.target.closest('[data-yes]')) m.close(true); else if (e.target.closest('[data-no]')) m.close(false);
      });
      m.closed.then(function (v) { resolve(!!v); });
    });
  };

  // ============================================================
  // Pembuat field formulir
  // ============================================================
  function attrs(o) {
    var a = '';
    ['autocomplete', 'inputmode', 'maxlength', 'minlength', 'pattern', 'placeholder', 'name', 'min', 'max', 'step'].forEach(function (k) { if (o[k] !== undefined) a += ' ' + k + '="' + esc(o[k]) + '"'; });
    if (o.required) a += ' required'; if (o.readonly) a += ' readonly'; if (o.disabled) a += ' disabled'; if (o.autofocus) a += ' autofocus';
    if (o.hint) a += ' aria-describedby="' + o.id + '-hint"';
    return a;
  }
  UI.field = function (o) {
    return '<div class="' + (o.cls || '') + '"><label class="label" for="' + o.id + '">' + esc(o.label) + (o.required ? '<span class="req" aria-hidden="true">*</span>' : '') + '</label>' +
      '<input class="input" id="' + o.id + '" type="' + (o.type || 'text') + '" value="' + esc(o.value || '') + '"' + attrs(o) + '>' +
      (o.hint ? '<div class="hint" id="' + o.id + '-hint">' + esc(o.hint) + '</div>' : '') + '<div data-err-for="' + o.id + '"></div></div>';
  };
  UI.password = function (o) {
    return '<div class="' + (o.cls || '') + '"><label class="label" for="' + o.id + '">' + esc(o.label) + (o.required ? '<span class="req" aria-hidden="true">*</span>' : '') + '</label>' +
      '<div class="input-wrap"><input class="input" id="' + o.id + '" type="password" value=""' + attrs(o) + '>' +
      '<button type="button" class="toggle-eye" data-eye="' + o.id + '" aria-label="Tampilkan password" aria-pressed="false">' + Icons.svg('eye', 20) + '</button></div>' +
      (o.hint ? '<div class="hint" id="' + o.id + '-hint">' + esc(o.hint) + '</div>' : '') + '<div data-err-for="' + o.id + '"></div></div>';
  };
  UI.select = function (o) {
    var opts = (o.options || []).map(function (x) {
      var v = typeof x === 'object' ? x.value : x, l = typeof x === 'object' ? x.label : x;
      return '<option value="' + esc(v) + '"' + (String(v) === String(o.value) ? ' selected' : '') + '>' + esc(l) + '</option>';
    }).join('');
    return '<div class="' + (o.cls || '') + '"><label class="label" for="' + o.id + '">' + esc(o.label) + (o.required ? '<span class="req" aria-hidden="true">*</span>' : '') + '</label>' +
      '<select class="select" id="' + o.id + '"' + (o.required ? ' required' : '') + (o.disabled ? ' disabled' : '') + '>' + opts + '</select><div data-err-for="' + o.id + '"></div></div>';
  };
  UI.switchRow = function (o) {
    return '<label class="flex items-center justify-between gap-4 py-3 cursor-pointer" for="' + o.id + '"><span class="min-w-0"><span class="block text-sm font-semibold text-ink">' + esc(o.label) + '</span>' +
      (o.hint ? '<span class="block text-xs text-ink-2 mt-0.5">' + esc(o.hint) + '</span>' : '') + '</span>' +
      '<span class="switch"><input type="checkbox" id="' + o.id + '" role="switch"' + (o.checked ? ' checked' : '') + '><span class="track"></span><span class="thumb"></span></span></label>';
  };

  // tombol mata (tampil/sembunyi password) — delegasi global
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-eye]'); if (!b) return;
    var inp = document.getElementById(b.getAttribute('data-eye')); if (!inp) return;
    var show = inp.type === 'password'; inp.type = show ? 'text' : 'password';
    b.setAttribute('aria-pressed', show ? 'true' : 'false'); b.setAttribute('aria-label', show ? 'Sembunyikan password' : 'Tampilkan password');
    b.innerHTML = Icons.svg(show ? 'eyeOff' : 'eye', 20);
  });

  UI.formError = function (form, msg) {
    var box = $('[data-form-error]', form);
    if (!box) return;
    if (!msg) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="form-error" role="alert">' + Icons.svg('alert', 18, 'shrink-0 mt-0.5') + '<span>' + esc(msg) + '</span></div>';
  };
  UI.fieldError = function (form, id, msg) {
    var inp = $('#' + id, form), box = $('[data-err-for="' + id + '"]', form);
    if (inp) { if (msg) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid'); }
    if (box) box.innerHTML = msg ? '<div class="err-text" role="alert">' + Icons.svg('alert', 14, 'shrink-0 mt-0.5') + '<span>' + esc(msg) + '</span></div>' : '';
  };
  UI.clearErrors = function (form) {
    UI.formError(form, '');
    $$('[data-err-for]', form).forEach(function (b) { b.innerHTML = ''; });
    $$('[aria-invalid]', form).forEach(function (i) { i.removeAttribute('aria-invalid'); });
  };

  // ============================================================
  // Komponen kecil & format
  // ============================================================
  UI.chip = function (text, kind, icon) {
    return '<span class="chip chip-' + (kind || 'neutral') + '">' + (icon ? Icons.svg(icon, 12) : '') + esc(text) + '</span>';
  };
  UI.statusChip = function (status) {
    return status === 'Active' ? UI.chip('Aktif', 'ok', 'check') : UI.chip('Nonaktif', 'neutral', 'power');
  };
  UI.empty = function (o) {
    return '<div class="flex flex-col items-center text-center gap-3 py-12 px-4"><div class="w-14 h-14 rounded-full bg-tint text-primary grid place-items-center">' + Icons.svg(o.icon || 'sparkles', 26) + '</div>' +
      '<div class="font-heading text-lg font-semibold text-ink">' + esc(o.title) + '</div>' + (o.text ? '<p class="text-sm text-ink-2 max-w-sm">' + esc(o.text) + '</p>' : '') + (o.html || '') + '</div>';
  };

  var TZ = 'Asia/Jakarta';
  UI.fmtDate = function (iso, withTime) {
    if (!iso) return '—'; var d = new Date(iso); if (isNaN(d)) return '—';
    var o = { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric' };
    if (withTime) { o.hour = '2-digit'; o.minute = '2-digit'; o.hour12 = false; }
    return d.toLocaleString('id-ID', o);
  };
  UI.ago = function (iso) {
    if (!iso) return 'Belum pernah'; var s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (isNaN(s)) return '—'; if (s < 60) return 'baru saja'; if (s < 3600) return Math.floor(s / 60) + ' menit lalu';
    if (s < 86400) return Math.floor(s / 3600) + ' jam lalu'; if (s < 86400 * 30) return Math.floor(s / 86400) + ' hari lalu';
    return UI.fmtDate(iso);
  };
  UI.num = function (n) { return Number(n || 0).toLocaleString('id-ID'); };
  UI.rp = function (n) { return 'Rp\u00A0' + Number(n || 0).toLocaleString('id-ID'); };

  UI.copy = async function (text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      try {
        var t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
        document.body.appendChild(t); t.select(); var ok = document.execCommand('copy'); document.body.removeChild(t); return ok;
      } catch (e2) { return false; }
    }
  };

  /** Monogram huruf pertama merek — dipakai bila logo belum diunggah / gagal dimuat. */
  UI.monogram = function (size, cls) {
    var s = App.state.settings || {}, name = s.brand_name || s.app_name || 'E';
    return '<span class="inline-grid place-items-center rounded-md bg-primary text-on-primary font-heading font-bold shrink-0 ' + (cls || '') + '" style="width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * 0.5) + 'px" aria-hidden="true">' + esc(String(name).charAt(0).toUpperCase()) + '</span>';
  };
  /** Logo merek: gambar bila ada (selalu tampil, tidak terpengaruh Global Image Toggle), jika tidak monogram. */
  UI.logo = function (size, cls) {
    var s = App.state.settings || {};
    if (!s.logo_url) return UI.monogram(size, cls);
    return '<img data-logo="' + size + '|' + esc(cls || '') + '" src="' + esc(s.logo_url) + '" alt="' + esc(s.brand_name || s.app_name || '') + '" width="' + size + '" height="' + size + '" class="object-contain shrink-0 ' + esc(cls || '') + '" style="width:' + size + 'px;height:' + size + 'px" referrerpolicy="no-referrer">';
  };
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG' && t.hasAttribute('data-logo')) {
      var p = t.getAttribute('data-logo').split('|');
      t.outerHTML = UI.monogram(Number(p[0]) || 32, p[1] || '');
    }
  }, true);
})();

// Gambar konten yang gagal dimuat (URL Drive mati/diblokir) → ganti dengan ikon, jangan tampilkan ikon rusak.
(function () {
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'IMG' || !t.classList.contains('content-img') || t.dataset.failed) return;
    t.dataset.failed = '1';
    var ph = document.createElement('div');
    ph.className = 'w-full h-full grid place-items-center text-primary/40'; ph.setAttribute('aria-hidden', 'true');
    ph.innerHTML = window.UI.icon('coffee', 28);
    t.replaceWith(ph);
  }, true);
})();
