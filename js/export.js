/**
 * export.js — Ekspor tabel/laporan ke XLSX dan PDF, seluruhnya di browser (tanpa pustaka luar, tanpa CDN).
 *
 * Mengapa di klien: data yang diekspor SUDAH melewati pemeriksaan peran di server saat dimuat; tidak ada batas waktu skrip 6 menit,
 * tidak memakai kuota Apps Script, dan unduhan langsung jadi. Untuk tabel yang dibatasi tampilannya, halaman memuat ulang data penuh
 * (parameter full) sebelum mengekspor.
 *
 * Bentuk spesifikasi:
 *   { title, subtitle, filename, landscape?, kpi: [[label, nilai], …], sections: [{ name, heading?, columns, rows, total?, note? }] }
 *   kolom: { key | get(row), label, type: 'text' | 'int' | 'rp' | 'pct', w? (bobot lebar) }
 *   total: { label, values: { <key>: angka } }   → baris jumlah di bawah tabel
 *
 * XLSX : ZIP tanpa kompresi (store) + SpreadsheetML (teks sebagai inlineStr, angka asli, format Rp, header beku, filter otomatis).
 * PDF  : PDF 1.4 dengan font Helvetica bawaan (WinAnsi), tabel berhalaman, header berulang, nomor halaman.
 */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var App = root.App = root.App || {};
  var X = App.Export = App.Export || {};

  // ============================================================
  // Util
  // ============================================================
  function val(row, col) { var v = col.get ? col.get(row) : row[col.key]; return v === undefined || v === null ? '' : v; }
  function isNum(c) { return c.type === 'int' || c.type === 'rp' || c.type === 'pct'; }
  function nf(n) { return Number(n || 0).toLocaleString('id-ID'); }
  function fmtCell(v, c) {
    if (v === '' || v === null || v === undefined) return '';
    if (c.type === 'rp') return (Number(v) < 0 ? '-' : '') + 'Rp ' + nf(Math.abs(Number(v)));
    if (c.type === 'int') return nf(v);
    if (c.type === 'pct') return String(Number(v)).replace('.', ',') + '%';
    return String(v);
  }
  function wibDate(d) {
    return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(d || new Date()).replace(/\./g, ':');
  }
  function stamp() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).replace(/-/g, ''); }
  function slug(s) { return String(s || 'laporan').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'laporan'; }
  function brand() { var s = App.state && App.state.settings; return (s && (s.app_name || s.brand_name)) || 'Either Superapp'; }
  function utf8(s) { return new TextEncoder().encode(s); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function cleanXml(s) { return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }

  // ============================================================
  // ZIP (store) — CRC32
  // ============================================================
  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function u16(n) { return [n & 255, (n >>> 8) & 255]; }
  function u32(n) { return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; }
  function zip(files) {
    var parts = [], central = [], offset = 0, dosTime = 0, dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
    files.forEach(function (f) {
      var name = utf8(f.name), data = f.data, crc = crc32(data);
      var head = [0x50, 0x4b, 3, 4].concat(u16(20), u16(0x0800), u16(0), u16(dosTime), u16(dosDate), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
      parts.push(new Uint8Array(head), name, data);
      central.push({ name: name, crc: crc, size: data.length, offset: offset });
      offset += head.length + name.length + data.length;
    });
    var cdStart = offset, cdSize = 0;
    central.forEach(function (c) {
      var h = [0x50, 0x4b, 1, 2].concat(u16(20), u16(20), u16(0x0800), u16(0), u16(dosTime), u16(dosDate), u32(c.crc), u32(c.size), u32(c.size), u16(c.name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(c.offset));
      parts.push(new Uint8Array(h), c.name); cdSize += h.length + c.name.length;
    });
    parts.push(new Uint8Array([0x50, 0x4b, 5, 6].concat(u16(0), u16(0), u16(files.length), u16(files.length), u32(cdSize), u32(cdStart), u16(0))));
    return concat(parts);
  }
  function concat(parts) {
    var n = 0, i; for (i = 0; i < parts.length; i++) n += parts[i].length;
    var out = new Uint8Array(n), p = 0; for (i = 0; i < parts.length; i++) { out.set(parts[i], p); p += parts[i].length; }
    return out;
  }

  // ============================================================
  // XLSX
  // ============================================================
  var XS = { DEF: 0, HEAD: 1, RP: 2, INT: 3, TITLE: 4, TOT: 5, TOTRP: 6, TOTINT: 7, NOTE: 8, PCT: 9, WRAP: 10 };
  var STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="3"><numFmt numFmtId="164" formatCode="&quot;Rp&quot;\\ #,##0;[Red]\\-&quot;Rp&quot;\\ #,##0"/><numFmt numFmtId="165" formatCode="#,##0"/><numFmt numFmtId="166" formatCode="0.##&quot;%&quot;"/></numFmts>' +
    '<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF550000"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/></font></fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF550000"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3ECE9"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF999999"/></top><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="11">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="164" fontId="3" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="165" fontId="3" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function sheetName(n, used) {
    var base = String(n || 'Data').replace(/[\[\]:*?\/\\]/g, ' ').trim().slice(0, 31) || 'Data', name = base, i = 2;
    while (used[name.toLowerCase()]) { var suf = ' (' + i++ + ')'; name = base.slice(0, 31 - suf.length) + suf; }
    used[name.toLowerCase()] = 1; return name;
  }
  function strCell(ref, text, style) {
    return '<c r="' + ref + '"' + (style ? ' s="' + style + '"' : '') + ' t="inlineStr"><is><t xml:space="preserve">' + esc(cleanXml(text)) + '</t></is></c>';
  }
  function numCell(ref, n, style) { return '<c r="' + ref + '" s="' + style + '"><v>' + Number(n) + '</v></c>'; }

  function sheetXml(spec, sec) {
    var cols = sec.columns, rows = [], r = 1, widths = cols.map(function (c) { return Math.max(8, String(c.label).length + 2); });
    function row(cells, ht) { rows.push('<row r="' + r + '"' + (ht ? ' ht="' + ht + '" customHeight="1"' : '') + '>' + cells.join('') + '</row>'); r++; }
    row([strCell('A' + r, sec.heading || spec.title, XS.TITLE)], 22);
    var sub = [spec.subtitle, 'Dicetak ' + wibDate()].filter(Boolean).join(' · ');
    row([strCell('A' + r, sub, XS.NOTE)]);
    if (spec.kpi && spec.kpi.length && sec.first) spec.kpi.forEach(function (k) { row([strCell('A' + r, k[0], XS.TOT), strCell('B' + r, String(k[1]), XS.DEF)]); });
    r++;                                                    // baris kosong
    var headRow = r;
    row(cols.map(function (c, i) { return strCell(colName(i) + r, c.label, XS.HEAD); }), 20);
    var firstData = r;
    sec.rows.forEach(function (rw) {
      row(cols.map(function (c, i) {
        var v = val(rw, c), ref = colName(i) + r;
        if (isNum(c) && v !== '' && isFinite(Number(v))) { widths[i] = Math.max(widths[i], 14); return numCell(ref, v, c.type === 'rp' ? XS.RP : c.type === 'pct' ? XS.PCT : XS.INT); }
        var t = String(v); widths[i] = Math.max(widths[i], Math.min(46, t.length + 2));
        return t === '' ? '<c r="' + ref + '"/>' : strCell(ref, t, 0);
      }));
    });
    var lastData = r - 1;
    if (sec.total) {
      row(cols.map(function (c, i) {
        var ref = colName(i) + r;
        if (i === 0) return strCell(ref, sec.total.label || 'Jumlah', XS.TOT);
        var v = sec.total.values && sec.total.values[c.key];
        if (v !== undefined && isNum(c)) return numCell(ref, v, c.type === 'rp' ? XS.TOTRP : XS.TOTINT);
        return strCell(ref, '', XS.TOT);
      }));
    }
    if (sec.note) { r++; row([strCell('A' + r, sec.note, XS.NOTE)]); }
    var last = colName(cols.length - 1);
    var colsXml = '<cols>' + widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + Math.min(48, w) + '" customWidth="1"/>'; }).join('') + '</cols>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0" showGridLines="1"><pane ySplit="' + headRow + '" topLeftCell="A' + (headRow + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="15"/>' + colsXml + '<sheetData>' + rows.join('') + '</sheetData>' +
      (sec.rows.length ? '<autoFilter ref="A' + headRow + ':' + last + lastData + '"/>' : '') + '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToHeight="0"/></worksheet>';
  }

  X.buildXlsx = function (spec) {
    var secs = spec.sections.map(function (s, i) { return Object.assign({}, s, { first: i === 0 }); }), used = {}, names = secs.map(function (s) { return sheetName(s.name || s.heading, used); });
    var files = [
      { name: '[Content_Types].xml', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + secs.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>') },
      { name: '_rels/.rels', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
      { name: 'xl/workbook.xml', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + names.map(function (n, i) { return '<sheet name="' + esc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>') },
      { name: 'xl/_rels/workbook.xml.rels', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + secs.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (secs.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>') },
      { name: 'xl/styles.xml', data: utf8(STYLES) }
    ];
    secs.forEach(function (s, i) { files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: utf8(sheetXml(spec, s)) }); });
    return zip(files);
  };

  // ============================================================
  // PDF — Helvetica bawaan (lebar glif per 1000 em, kode 32…126)
  // ============================================================
  var HW = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  var WIN = { 0x2014: 0x97, 0x2013: 0x96, 0x2022: 0x95, 0x2019: 0x92, 0x2018: 0x91, 0x201C: 0x93, 0x201D: 0x94, 0x2026: 0x85, 0x2212: 0x2D, 0x2192: 0x3E, 0x00A0: 0x20, 0x2009: 0x20, 0x202F: 0x20 };
  function code(ch) {
    var c = ch.charCodeAt(0);
    if (WIN[c] !== undefined) return WIN[c];
    if (c >= 32 && c <= 126) return c;
    if (c >= 0xA1 && c <= 0xFF) return c;
    return 63;
  }
  function cw(c, bold) { return (c >= 32 && c <= 126 ? HW[c - 32] : 556) * (bold ? 1.07 : 1); }
  function tw(s, size, bold) { var w = 0; for (var i = 0; i < s.length; i++) w += cw(code(s[i]), bold); return w * size / 1000; }
  function hex(s) { var o = ''; for (var i = 0; i < s.length; i++) { var h = code(s[i]).toString(16); o += h.length < 2 ? '0' + h : h; } return '<' + o + '>'; }

  /** Pecah teks menjadi baris selebar maxW (potong kata panjang bila perlu). */
  function wrap(text, maxW, size, bold) {
    var out = [], paras = String(text).split(/\r?\n/);
    paras.forEach(function (p) {
      var words = p.split(/\s+/).filter(Boolean), line = '';
      if (!words.length) { out.push(''); return; }
      words.forEach(function (w) {
        var try1 = line ? line + ' ' + w : w;
        if (tw(try1, size, bold) <= maxW) { line = try1; return; }
        if (line) { out.push(line); line = ''; }
        while (tw(w, size, bold) > maxW) {                       // kata lebih panjang dari kolom
          var cut = w.length; while (cut > 1 && tw(w.slice(0, cut), size, bold) > maxW) cut--;
          out.push(w.slice(0, cut)); w = w.slice(cut);
        }
        line = w;
      });
      out.push(line);
    });
    return out;
  }
  /** Potong teks satu baris agar muat selebar maxW (tambah …). */
  function clip(s, maxW, size) { s = String(s); if (tw(s, size, true) <= maxW) return s; while (s.length > 1 && tw(s + '…', size, true) > maxW) s = s.slice(0, -1); return s + '…'; }
  function f2(n) { return (Math.round(n * 100) / 100).toString(); }

  X.buildPdf = function (spec) {
    var secs = spec.sections;
    var wide = spec.landscape !== undefined ? spec.landscape : secs.some(function (s) { return s.columns.length > 5; });
    var PW = wide ? 841.89 : 595.28, PH = wide ? 595.28 : 841.89, M = 34, CW = PW - 2 * M, FS = wide ? 8 : 8.5, LH = FS * 1.3, PADX = 4, PADY = 3;
    var pages = [], cur = null, y = 0;
    var MAROON = '0.333 0 0', INK = '0.12 0.09 0.09', MUTED = '0.4 0.36 0.36';

    function newPage() {
      cur = { ops: [] }; pages.push(cur); y = PH - M;
      text(M, y - 8, brand(), 9, true, MAROON);
      var right = spec.title; text(PW - M - tw(right, 8, false), y - 8, right, 8, false, MUTED);
      line(M, y - 13, PW - M, y - 13, '0.85 0.8 0.8'); y -= 26;
    }
    function text(x, yy, s, size, bold, color) { cur.ops.push('BT /' + (bold ? 'F2' : 'F1') + ' ' + f2(size) + ' Tf ' + color + ' rg ' + f2(x) + ' ' + f2(yy) + ' Td ' + hex(s) + ' Tj ET'); }
    function rect(x, yy, w, h, color) { cur.ops.push(color + ' rg ' + f2(x) + ' ' + f2(yy) + ' ' + f2(w) + ' ' + f2(h) + ' re f'); }
    function line(x1, y1, x2, y2, color) { cur.ops.push(color + ' RG 0.5 w ' + f2(x1) + ' ' + f2(y1) + ' m ' + f2(x2) + ' ' + f2(y2) + ' l S'); }
    function need(h) { if (!cur || y - h < M + 18) newPage(); }

    newPage();
    // judul
    text(M, y - 14, spec.title, 15, true, INK); y -= 22;
    var sub = [spec.subtitle, 'Dicetak ' + wibDate()].filter(Boolean).join('  ·  ');
    wrap(sub, CW, 8.5, false).forEach(function (l) { text(M, y - 8, l, 8.5, false, MUTED); y -= 11; });
    y -= 6;
    if (spec.kpi && spec.kpi.length) {                            // ringkasan: dua kolom label/nilai
      var half = Math.ceil(spec.kpi.length / 2), colW = CW / 2;
      need(half * 14 + 10);
      for (var ki = 0; ki < half; ki++) {
        [0, 1].forEach(function (side) {
          var it = spec.kpi[ki + side * half]; if (!it) return;
          var x = M + side * colW;
          text(x, y - 9, it[0], 9, false, MUTED); var v = String(it[1]); text(x + colW - 14 - tw(v, 9.5, true), y - 9, v, 9.5, true, INK);
        });
        y -= 14;
      }
      y -= 8;
    }

    secs.forEach(function (sec) {
      var cols = sec.columns, wsum = cols.reduce(function (n, c) { return n + (c.w || (isNum(c) ? 1 : 2)); }, 0);
      var cwid = cols.map(function (c) { return CW * (c.w || (isNum(c) ? 1 : 2)) / wsum; });
      function head() {
        var lines = cols.map(function (c, i) { return wrap(c.label, cwid[i] - 2 * PADX, FS, true); });
        var h = Math.max.apply(null, lines.map(function (l) { return l.length; })) * LH + 2 * PADY;
        need(h + LH * 2);
        rect(M, y - h, CW, h, MAROON);
        var x = M;
        cols.forEach(function (c, i) {
          lines[i].forEach(function (l, li) {
            var tx = isNum(c) ? x + cwid[i] - PADX - tw(l, FS, true) : x + PADX;
            text(tx, y - PADY - FS - li * LH + 1, l, FS, true, '1 1 1');
          });
          x += cwid[i];
        });
        y -= h;
      }
      if (sec.heading && (secs.length > 1 || sec.heading !== spec.title)) { need(34); text(M, y - 12, sec.heading, 11, true, MAROON); y -= 20; }
      head();
      if (!sec.rows.length) { need(LH * 2); text(M + PADX, y - FS - PADY, 'Tidak ada data.', FS, false, MUTED); y -= LH * 2; }
      sec.rows.forEach(function (rw, ri) {
        var cells = cols.map(function (c, i) { return wrap(fmtCell(val(rw, c), c), cwid[i] - 2 * PADX, FS, false); });
        var h = Math.max.apply(null, cells.map(function (l) { return l.length; })) * LH + 2 * PADY;
        if (y - h < M + 18) { newPage(); head(); }
        if (ri % 2) rect(M, y - h, CW, h, '0.965 0.945 0.94');
        var x = M;
        cols.forEach(function (c, i) {
          cells[i].forEach(function (l, li) {
            var tx = isNum(c) ? x + cwid[i] - PADX - tw(l, FS, false) : x + PADX;
            if (l) text(tx, y - PADY - FS - li * LH + 1, l, FS, false, INK);
          });
          x += cwid[i];
        });
        y -= h;
      });
      if (sec.total) {
        var th = LH + 2 * PADY; if (y - th < M + 18) { newPage(); head(); }
        rect(M, y - th, CW, th, '0.93 0.89 0.88'); line(M, y, PW - M, y, '0.5 0.4 0.4');
        var tx0 = M;
        cols.forEach(function (c, i) {
          var s = i === 0 ? clip(sec.total.label || 'Jumlah', cwid[0] - 2 * PADX, FS) : (sec.total.values && sec.total.values[c.key] !== undefined && isNum(c) ? fmtCell(sec.total.values[c.key], c) : '');
          if (s) text(isNum(c) ? tx0 + cwid[i] - PADX - tw(s, FS, true) : tx0 + PADX, y - PADY - FS + 1, s, FS, true, INK);
          tx0 += cwid[i];
        });
        y -= th;
      }
      if (sec.note) { y -= 4; wrap(sec.note, CW, 7.5, false).forEach(function (l) { need(10); text(M, y - 8, l, 7.5, false, MUTED); y -= 10; }); }
      y -= 14;
    });

    // nomor halaman
    var total = pages.length;
    pages.forEach(function (p, i) {
      cur = p;
      var s = 'Halaman ' + (i + 1) + ' dari ' + total; text(PW - M - tw(s, 7.5, false), M - 8, s, 7.5, false, MUTED);
      text(M, M - 8, 'Dokumen dibuat otomatis oleh ' + brand(), 7.5, false, MUTED);
    });

    // ---- rangkai berkas PDF (semua ASCII → panjang string = byte)
    var objs = [];                                                   // 1-based: objs[i-1] = isi objek i
    objs.push('<< /Type /Catalog /Pages 2 0 R >>');
    var kids = pages.map(function (p, i) { return (5 + i * 2) + ' 0 R'; }).join(' ');
    objs.push('<< /Type /Pages /Kids [' + kids + '] /Count ' + total + ' >>');
    objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    pages.forEach(function (p, i) {
      var stream = p.ops.join('\n');
      objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + f2(PW) + ' ' + f2(PH) + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (6 + i * 2) + ' 0 R >>');
      objs.push('<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
    });
    var infoNo = objs.length + 1;
    objs.push('<< /Title ' + hex(spec.title) + ' /Producer ' + hex('Either Superapp') + ' >>');
    var out = '%PDF-1.4\n', offs = [];
    objs.forEach(function (o, i) { offs.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var xref = out.length;
    out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map(function (o) { return ('0000000000' + o).slice(-10) + ' 00000 n \n'; }).join('');
    out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R /Info ' + infoNo + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
    var b = new Uint8Array(out.length); for (var i = 0; i < out.length; i++) b[i] = out.charCodeAt(i) & 255;
    return b;
  };

  // ============================================================
  // Unduh + tombol
  // ============================================================
  X.download = function (bytes, name, mime) {
    var url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    var a = document.createElement('a'); a.href = url; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
  };
  X.run = function (kind, spec) {
    var name = (spec.filename || slug(spec.title)) + '-' + stamp();
    if (kind === 'xlsx') X.download(X.buildXlsx(spec), name + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    else X.download(X.buildPdf(spec), name + '.pdf', 'application/pdf');
  };

  /** HTML dua tombol (Excel & PDF). Pasangkan dengan X.bind(). */
  X.bar = function (cls) {
    var U = root.UI;
    return '<span class="inline-flex items-center gap-1.5 ' + (cls || '') + '" data-export-bar>' +
      '<button type="button" class="btn btn-outline btn-sm" data-export="xlsx" title="Unduh Excel (.xlsx)">' + U.icon('download', 15) + 'Excel</button>' +
      '<button type="button" class="btn btn-outline btn-sm" data-export="pdf" title="Unduh PDF">' + U.icon('download', 15) + 'PDF</button></span>';
  };

  /** getSpec() boleh async (memuat data penuh dulu); mengembalikan spesifikasi atau null untuk membatalkan. */
  X.bind = function (el, getSpec) {
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-export]'); if (!b || !el.contains(b) || b.disabled) return;
      var kind = b.getAttribute('data-export'), U = root.UI;
      U.busyBtn(b, true, 'Menyiapkan…');
      Promise.resolve().then(getSpec).then(function (spec) {
        if (!spec) return;
        X.run(kind, spec);
        U.toast((kind === 'xlsx' ? 'Excel' : 'PDF') + ' diunduh.', 'ok', 2200);
      }).catch(function (err) { U.toast((err && err.message) || 'Gagal membuat berkas.', 'err'); })
        .then(function () { U.busyBtn(b, false); });
    });
  };
})();
