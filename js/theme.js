/**
 * theme.js — Menerapkan token tema (Settings → Merek & Tampilan) ke variabel CSS.
 * Dimuat sinkron di <head> supaya tema tersimpan langsung dipakai sebelum halaman digambar
 * (tanpa kedipan warna). Berdiri sendiri: tidak bergantung berkas lain selain config.js.
 */
(function () {
  'use strict';
  var CFG = window.EITHER_CONFIG || { LS_PREFIX: 'either:v1:' };

  var DEF = { primary: '#550000', base: '#F7F3EE', accent: '#F4A261', font_heading: 'Fraunces', font_ui: 'Plus Jakarta Sans', radius: 14, glass: 60 };
  var FONTS = ['Fraunces', 'Plus Jakarta Sans', 'Inter', 'Poppins', 'DM Sans', 'Lora', 'Playfair Display', 'Nunito'];
  var SERIF = { 'Fraunces': 1, 'Lora': 1, 'Playfair Display': 1 };
  var loadedFonts = { 'Fraunces': 1, 'Plus Jakarta Sans': 1 };

  // ---------- warna ----------
  function hex2rgb(h) { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
  function rgb2hex(c) { return '#' + c.map(function (v) { return ('0' + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2); }).join('').toUpperCase(); }
  function mix(a, b, t) { var x = hex2rgb(a), y = hex2rgb(b); return rgb2hex([0, 1, 2].map(function (i) { return x[i] * (1 - t) + y[i] * t; })); }
  function lin(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function lum(h) { var c = hex2rgb(h); return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); }
  function contrast(a, b) { var l1 = lum(a), l2 = lum(b); if (l1 < l2) { var t = l1; l1 = l2; l2 = t; } return (l1 + 0.05) / (l2 + 0.05); }
  function isDef(t) { return t.primary === DEF.primary && t.base === DEF.base && t.accent === DEF.accent; }

  function norm(t) {
    t = t || {};
    var o = {};
    for (var k in DEF) o[k] = (t[k] === undefined || t[k] === null || t[k] === '') ? DEF[k] : t[k];
    o.radius = Math.max(0, Math.min(40, Number(o.radius))); o.glass = Math.max(0, Math.min(100, Number(o.glass)));
    return o;
  }

  /** Turunkan seluruh variabel dari 3 warna + font + sudut + glass. Tema bawaan memakai nilai desain asli. */
  function derive(raw) {
    var t = norm(raw), v = {};
    var r = t.radius, g = t.glass;
    v['--primary'] = t.primary; v['--primary-rgb'] = hex2rgb(t.primary).join(' ');
    v['--base'] = t.base; v['--accent'] = t.accent;
    if (isDef(t)) {
      v['--primary-dark'] = '#3B0000'; v['--tint'] = '#F3E4E2'; v['--surface'] = '#FFFDFA'; v['--surface-rgb'] = '255 253 250';
      v['--ink'] = '#2A1212'; v['--ink-2'] = '#6B5352'; v['--accent-soft'] = '#FBD9B8'; v['--blush'] = '#F6D6CF';
    } else {
      var dark = mix(t.primary, '#000000', 0.3);
      var baseLight = lum(t.base) > 0.4;
      var surface = baseLight ? mix(t.base, '#FFFFFF', 0.65) : mix(t.base, '#FFFFFF', 0.08);
      v['--primary-dark'] = dark; v['--tint'] = mix(t.primary, baseLight ? '#FFFFFF' : t.base, baseLight ? 0.9 : 0.8);
      v['--surface'] = surface; v['--surface-rgb'] = hex2rgb(surface).join(' ');
      v['--ink'] = baseLight ? mix(dark, '#000000', 0.45) : '#F5EFEA';
      v['--ink-2'] = mix(v['--ink'], t.base, 0.38);
      v['--accent-soft'] = mix(t.accent, '#FFFFFF', 0.55); v['--blush'] = mix(t.accent, '#FFFFFF', 0.72);
    }
    v['--coral'] = '#E8765A'; v['--butter'] = '#F6C453';
    // Teks di atas warna utama: putih bila cukup kontras, bila tidak pakai gelap
    v['--on-primary'] = contrast('#FFFFFF', t.primary) >= contrast(v['--primary-dark'], t.primary) ? '#FFFFFF' : v['--primary-dark'];
    v['--font-heading-v'] = '"' + t.font_heading + '"'; v['--font-ui-v'] = '"' + t.font_ui + '"';
    v['--r-sm'] = Math.round(r * 0.55) + 'px'; v['--r-md'] = Math.round(r * 0.85) + 'px'; v['--r-lg'] = r + 'px';
    v['--r-xl'] = Math.round(r * 1.45) + 'px'; v['--r-2xl'] = Math.round(r * 2) + 'px';
    v['--r-btn'] = r >= 12 ? '9999px' : Math.round(r * 1.4) + 'px';
    // Glass: 0 = permukaan solid tanpa blur. Makin tinggi makin transparan & buram.
    v['--glass-a'] = g === 0 ? '1' : String(Math.round((0.95 - g * 0.0055) * 100) / 100);
    v['--glass-blur'] = g === 0 ? '0px' : Math.round(g * 0.3) + 'px';
    return v;
  }

  function ensureFont(name) {
    if (loadedFonts[name] || FONTS.indexOf(name) < 0) return;
    loadedFonts[name] = 1;
    var l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(name).replace(/%20/g, '+') + ':wght@400;500;600;700&display=swap';
    document.head.appendChild(l);
  }

  function apply(tokens, el) {
    var t = norm(tokens), v = derive(t), root = el || document.documentElement;
    for (var k in v) root.style.setProperty(k, v[k]);
    ensureFont(t.font_heading); ensureFont(t.font_ui);
    if (!el) { var m = document.getElementById('meta-theme'); if (m) m.setAttribute('content', t.primary); }
    return t;
  }

  /** Peringatan kontras untuk editor tema. */
  function checks(raw) {
    var t = norm(raw), v = derive(t), w = [];
    var onP = v['--on-primary'];
    if (contrast(onP, t.primary) < 4.5) w.push('Teks tombol di atas warna utama kurang kontras (rasio ' + contrast(onP, t.primary).toFixed(1) + ', minimal 4.5).');
    if (contrast(v['--ink'], t.base) < 4.5) w.push('Teks biasa di atas warna dasar kurang terbaca (rasio ' + contrast(v['--ink'], t.base).toFixed(1) + ', minimal 4.5).');
    if (contrast(v['--primary-dark'], t.accent) < 4.5) w.push('Teks gelap di atas warna aksen kurang terbaca (rasio ' + contrast(v['--primary-dark'], t.accent).toFixed(1) + ', minimal 4.5).');
    if (contrast(t.primary, t.base) < 3) w.push('Warna utama hampir sama dengan warna dasar sehingga tombol dan tautan sulit dibedakan.');
    return w;
  }

  function applyBrand(s) {
    if (!s) return;
    if (s.app_name) document.title = s.app_name;
    var f = document.getElementById('favicon');
    if (f && s.favicon_url) f.setAttribute('href', s.favicon_url);
    document.documentElement.setAttribute('data-images', s.global_image_toggle === false ? 'off' : 'on');
  }

  function readPub() {
    try { var r = localStorage.getItem(CFG.LS_PREFIX + 'pub'); return r ? JSON.parse(r) : null; } catch (e) { return null; }
  }

  function applyCached() {
    var p = readPub();
    if (p && p.settings) { apply(p.settings.theme_tokens); applyBrand(p.settings); return p.settings; }
    apply(DEF);
    return null;
  }

  window.Theme = { DEF: DEF, FONTS: FONTS, SERIF: SERIF, norm: norm, derive: derive, apply: apply, applyBrand: applyBrand, applyCached: applyCached, checks: checks, contrast: contrast, readPub: readPub };
  applyCached();
})();
