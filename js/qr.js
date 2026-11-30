/**
 * qr.js — Pembuat kode QR (mode byte, koreksi galat M, versi 1–10 ≈ hingga 213 byte). Tanpa pustaka luar.
 * Dipakai untuk kode Redeem Community: QR memuat tautan #/community?kode=… sehingga cukup dipindai dengan kamera HP.
 * Hasil diverifikasi dengan pemindai OpenCV (tests/qr_check.py) — jangan ubah tabel tanpa menjalankannya lagi.
 */
(function () {
  'use strict';
  var ECC_PER_BLOCK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];   // level M, versi 1..10
  var NUM_BLOCKS = [1, 1, 2, 2, 4, 4, 4, 5, 5, 5];
  var MAX_VER = 10;

  function rawModules(v) {
    var r = (16 * v + 128) * v + 64;
    if (v >= 2) { var a = Math.floor(v / 7) + 2; r -= (25 * a - 10) * a - 55; if (v >= 7) r -= 36; }
    return r;
  }
  function dataCodewords(v) { return Math.floor(rawModules(v) / 8) - ECC_PER_BLOCK[v - 1] * NUM_BLOCKS[v - 1]; }

  function utf8(s) {
    var o = [], b = unescape(encodeURIComponent(String(s)));
    for (var i = 0; i < b.length; i++) o.push(b.charCodeAt(i));
    return o;
  }
  function bit(x, i) { return ((x >>> i) & 1) !== 0; }

  // ---- Reed–Solomon di GF(256), polinomial 0x11D
  function gmul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; }
  function rsDivisor(d) {
    var r = [], i, j; for (i = 0; i < d - 1; i++) r.push(0); r.push(1);
    var root = 1;
    for (i = 0; i < d; i++) {
      for (j = 0; j < d; j++) { r[j] = gmul(r[j], root); if (j + 1 < d) r[j] ^= r[j + 1]; }
      root = gmul(root, 0x02);
    }
    return r;
  }
  function rsRemainder(data, div) {
    var r = div.map(function () { return 0; });
    data.forEach(function (b) {
      var f = b ^ r.shift(); r.push(0);
      div.forEach(function (c, i) { r[i] ^= gmul(c, f); });
    });
    return r;
  }

  function buildCodewords(bytes, ver) {
    var cap = dataCodewords(ver) * 8, bits = [];
    function put(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    put(4, 4); put(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach(function (b) { put(b, 8); });
    put(0, Math.min(4, cap - bits.length));
    put(0, (8 - bits.length % 8) % 8);
    for (var pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
    var cw = [];
    for (var i = 0; i < bits.length; i += 8) { var v = 0; for (var j = 0; j < 8; j++) v = (v << 1) | bits[i + j]; cw.push(v); }
    return cw;
  }

  function interleave(data, ver) {
    var nb = NUM_BLOCKS[ver - 1], el = ECC_PER_BLOCK[ver - 1], raw = Math.floor(rawModules(ver) / 8);
    var nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), blocks = [], div = rsDivisor(el), k = 0, i, j;
    for (i = 0; i < nb; i++) {
      var dat = data.slice(k, k + shortLen - el + (i < nShort ? 0 : 1)); k += dat.length;
      var ecc = rsRemainder(dat, div);
      if (i < nShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    var out = [];
    for (i = 0; i < blocks[0].length; i++) {
      for (j = 0; j < nb; j++) if (i !== shortLen - el || j >= nShort) out.push(blocks[j][i]);
    }
    return out;
  }

  function newGrid(n, v) { var g = []; for (var y = 0; y < n; y++) { g.push([]); for (var x = 0; x < n; x++) g[y].push(v); } return g; }

  function make(ver, codewords) {
    var n = ver * 4 + 17, mod = newGrid(n, false), fn = newGrid(n, false);
    function setFn(x, y, dark) { mod[y][x] = dark; fn[y][x] = true; }
    var i, j;
    for (i = 0; i < n; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
        if (x >= 0 && x < n && y >= 0 && y < n) setFn(x, y, d !== 2 && d !== 4);
      }
    }
    finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
    var pos = [];
    if (ver > 1) {
      var na = Math.floor(ver / 7) + 2, step = Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2;
      pos = [6]; for (var p = n - 7; pos.length < na; p -= step) pos.splice(1, 0, p);
    }
    pos.forEach(function (ax, a) {
      pos.forEach(function (ay, b) {
        if ((a === 0 && b === 0) || (a === 0 && b === pos.length - 1) || (a === pos.length - 1 && b === 0)) return;
        for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) setFn(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      });
    });
    function format(mask) {
      var d = (0 << 3) | mask, r = d;                       // level M = 00
      for (i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      var bits = ((d << 10) | r) ^ 0x5412;
      for (i = 0; i <= 5; i++) setFn(8, i, bit(bits, i));
      setFn(8, 7, bit(bits, 6)); setFn(8, 8, bit(bits, 7)); setFn(7, 8, bit(bits, 8));
      for (i = 9; i < 15; i++) setFn(14 - i, 8, bit(bits, i));
      for (i = 0; i < 8; i++) setFn(n - 1 - i, 8, bit(bits, i));
      for (i = 8; i < 15; i++) setFn(8, n - 15 + i, bit(bits, i));
      setFn(8, n - 8, true);
    }
    format(0);                                              // menandai area fungsi sebelum data diletakkan
    if (ver >= 7) {
      var r = ver; for (i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
      var vb = (ver << 12) | r;
      for (i = 0; i < 18; i++) { var c = bit(vb, i), a = n - 11 + i % 3, b = Math.floor(i / 3); setFn(a, b, c); setFn(b, a, c); }
    }
    // letakkan data (zig-zag)
    var k = 0;
    for (var right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < n; vert++) {
        for (j = 0; j < 2; j++) {
          var x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - vert : vert;
          if (!fn[y][x] && k < codewords.length * 8) { mod[y][x] = bit(codewords[k >>> 3], 7 - (k & 7)); k++; }
        }
      }
    }
    return { n: n, mod: mod, fn: fn, format: format };
  }

  function maskFn(m, x, y) {
    switch (m) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      case 5: return x * y % 2 + x * y % 3 === 0;
      case 6: return (x * y % 2 + x * y % 3) % 2 === 0;
      default: return ((x + y) % 2 + x * y % 3) % 2 === 0;
    }
  }
  function applyMask(q, m) {
    for (var y = 0; y < q.n; y++) for (var x = 0; x < q.n; x++) if (!q.fn[y][x] && maskFn(m, x, y)) q.mod[y][x] = !q.mod[y][x];
  }
  function penalty(q) {
    var n = q.n, g = q.mod, s = 0, x, y, dark = 0;
    function line(get) {
      var run = 1, prev = get(0), hist = [];
      for (var i = 1; i <= n; i++) {
        var cur = i < n ? get(i) : null;
        if (cur === prev) run++; else { if (run >= 5) s += 3 + run - 5; hist.push(prev ? 1 : 0, run); prev = cur; run = 1; }
      }
      var str = ''; for (var h = 0; h < hist.length; h += 2) str += (hist[h] ? '1' : '0').repeat(hist[h + 1]);
      var s2 = '0000' + str + '0000', re = /(?=(00001011101|10111010000))/g;   // pola mirip pencari 1:1:3:1:1 berzona terang
      while (re.exec(s2) !== null) { s += 40; re.lastIndex++; }
    }
    for (y = 0; y < n; y++) line(function (i) { return g[y][i]; });
    for (x = 0; x < n; x++) line(function (i) { return g[i][x]; });
    for (y = 0; y < n - 1; y++) for (x = 0; x < n - 1; x++) { var c = g[y][x]; if (c === g[y][x + 1] && c === g[y + 1][x] && c === g[y + 1][x + 1]) s += 3; }
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) if (g[y][x]) dark++;
    s += (Math.ceil(Math.abs(dark * 20 - n * n * 10) / (n * n)) - 1) * 10;
    return s;
  }

  /** Matriks QR (true = modul gelap). Lempar galat bila teks terlalu panjang. */
  function matrix(text) {
    var bytes = utf8(text), ver = 1;
    for (; ver <= MAX_VER; ver++) { if (4 + (ver <= 9 ? 8 : 16) + bytes.length * 8 <= dataCodewords(ver) * 8) break; }
    if (ver > MAX_VER) throw new Error('Teks terlalu panjang untuk QR (maks ±210 karakter).');
    var cw = interleave(buildCodewords(bytes, ver), ver), best = null, bestScore = Infinity;
    for (var m = 0; m < 8; m++) {
      var q = make(ver, cw); applyMask(q, m); q.format(m);
      var sc = penalty(q);
      if (sc < bestScore) { bestScore = sc; best = q; }
    }
    return best.mod;
  }

  /** SVG (satu path). Zona hening 4 modul. */
  function svg(text, opt) {
    opt = opt || {};
    var m = matrix(text), n = m.length, q = 4, d = '';
    for (var y = 0; y < n; y++) {
      for (var x = 0; x < n; x++) {
        if (!m[y][x]) continue;
        var x0 = x; while (x + 1 < n && m[y][x + 1]) x++;
        d += 'M' + (x0 + q) + ' ' + (y + q) + 'h' + (x - x0 + 1) + 'v1h-' + (x - x0 + 1) + 'z';
      }
    }
    var t = n + q * 2;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + t + ' ' + t + '" shape-rendering="crispEdges" role="img" aria-label="' + (opt.label || 'Kode QR') + '"' +
      (opt.size ? ' width="' + opt.size + '" height="' + opt.size + '"' : '') + '><rect width="' + t + '" height="' + t + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }

  window.QR = { matrix: matrix, svg: svg };
})();
