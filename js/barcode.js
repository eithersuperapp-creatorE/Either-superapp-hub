/**
 * barcode.js — Pembuat barcode Code 128 (subset B) sebagai SVG. Tanpa pustaka luar.
 * Tabel pola 0–106 diverifikasi terhadap reportlab (pustaka referensi) saat pembuatan.
 * Dipakai untuk kartu Member: isi barcode = Member ID (mis. MBR-2026-0001).
 */
(function () {
  'use strict';
  var PAT = ["212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213", "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313", "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111", "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111", "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141", "114131", "311141", "411131", "211412", "211214", "211232", "2331112"];

  /** Kembalikan array lebar modul bergantian bar/spasi (mulai dari bar) untuk teks ASCII 32–126. */
  function encode(text) {
    text = String(text);
    var codes = [104], sum = 104;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      if (c < 32 || c > 126) throw new Error('Karakter tidak didukung Code128-B: ' + text.charAt(i));
      var v = c - 32;
      codes.push(v);
      sum += v * (i + 1);
    }
    codes.push(sum % 103, 106);
    var widths = [];
    codes.forEach(function (cd) { PAT[cd].split('').forEach(function (d) { widths.push(+d); }); });
    return { codes: codes, widths: widths };
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); }

  /** SVG responsif: lebar mengikuti wadah, tinggi = h (satuan viewBox). Zona hening 10 modul di kiri/kanan. */
  function svg(text, opt) {
    opt = opt || {};
    var e = encode(text), quiet = 10, h = opt.height || 60, x = quiet, bars = '';
    e.widths.forEach(function (w, i) {
      if (i % 2 === 0) bars += '<rect x="' + x + '" y="0" width="' + w + '" height="' + h + '"/>';
      x += w;
    });
    var total = x + quiet;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + h + '" preserveAspectRatio="none" role="img" aria-label="Barcode ' + esc(text) + '" shape-rendering="crispEdges" fill="' + (opt.color || '#000') + '" style="display:block;width:100%;height:' + (opt.cssHeight || '48px') + '">' + bars + '</svg>';
  }

  window.Barcode = { encode: encode, svg: svg, _PAT: PAT };
})();
