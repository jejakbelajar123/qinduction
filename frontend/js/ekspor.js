/* ekspor.js — Unduh Excel (.xlsx ditulis sendiri, tanpa pustaka), CSV (UTF-8 + BOM agar rapi di Excel),
 * PDF (jsPDF + autoTable dimuat hanya saat diminta), serta pembaca CSV untuk impor bank soal. */
(function (w) {
  'use strict';
  function unduh(blob, nama) {
    var a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = nama; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  /* ---------- CSV ---------- */
  function selCsv(v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@]/.test(s) && !/^-?\d/.test(s)) s = "'" + s;           // cegah formula injection saat dibuka di Excel
    return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csv(kepala, baris, nama) {
    var isi = [kepala].concat(baris).map(function (r) { return r.map(selCsv).join(','); }).join('\r\n');
    unduh(new Blob(['﻿' + isi], { type: 'text/csv;charset=utf-8' }), nama);
  }
  /* Pembaca CSV (RFC 4180: kutip ganda, koma/titik koma, baris baru di dalam kutip) → array objek per header */
  function bacaCsv(teks) {
    teks = String(teks || '').replace(/^﻿/, '');
    var pemisah = (teks.split('\n')[0].match(/;/g) || []).length > (teks.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    var baris = [], sel = '', r = [], kutip = false;
    for (var i = 0; i < teks.length; i++) {
      var c = teks[i];
      if (kutip) {
        if (c === '"' && teks[i + 1] === '"') { sel += '"'; i++; }
        else if (c === '"') kutip = false;
        else sel += c;
      } else if (c === '"') kutip = true;
      else if (c === pemisah) { r.push(sel); sel = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && teks[i + 1] === '\n') i++; r.push(sel); baris.push(r); r = []; sel = ''; }
      else sel += c;
    }
    if (sel !== '' || r.length) { r.push(sel); baris.push(r); }
    baris = baris.filter(function (x) { return x.some(function (v) { return String(v).trim() !== ''; }); });
    if (!baris.length) return { kepala: [], data: [] };
    var kepala = baris[0].map(function (h) { return String(h).trim().toLowerCase().replace(/\s+/g, '_'); });
    return {
      kepala: kepala,
      data: baris.slice(1).map(function (b) { var o = {}; kepala.forEach(function (h, j) { o[h] = (b[j] === undefined ? '' : String(b[j])).replace(/^'(?=[=+\-@])/, '').trim(); }); return o; })
    };
  }

  /* ---------- XLSX minimal (OOXML, zip tanpa kompresi) ---------- */
  var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(berkas) {
    var enc = new TextEncoder(), bagian = [], pusat = [], offset = 0;
    var tulis16 = function (a, v) { a.push(v & 0xFF, (v >>> 8) & 0xFF); };
    var tulis32 = function (a, v) { a.push(v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF); };
    berkas.forEach(function (f) {
      var nama = enc.encode(f.nama), isi = enc.encode(f.isi), c = crc32(isi), h = [];
      tulis32(h, 0x04034b50); tulis16(h, 20); tulis16(h, 0x0800); tulis16(h, 0); tulis16(h, 0); tulis16(h, 0x21);
      tulis32(h, c); tulis32(h, isi.length); tulis32(h, isi.length); tulis16(h, nama.length); tulis16(h, 0);
      bagian.push(new Uint8Array(h), nama, isi);
      var p = [];
      tulis32(p, 0x02014b50); tulis16(p, 20); tulis16(p, 20); tulis16(p, 0x0800); tulis16(p, 0); tulis16(p, 0); tulis16(p, 0x21);
      tulis32(p, c); tulis32(p, isi.length); tulis32(p, isi.length); tulis16(p, nama.length); tulis16(p, 0); tulis16(p, 0); tulis16(p, 0); tulis16(p, 0);
      tulis32(p, 0); tulis32(p, offset);
      pusat.push(new Uint8Array(p), nama);
      offset += h.length + nama.length + isi.length;
    });
    var ukPusat = pusat.reduce(function (s, x) { return s + x.length; }, 0), e = [];
    tulis32(e, 0x06054b50); tulis16(e, 0); tulis16(e, 0); tulis16(e, berkas.length); tulis16(e, berkas.length); tulis32(e, ukPusat); tulis32(e, offset); tulis16(e, 0);
    return new Blob(bagian.concat(pusat, [new Uint8Array(e)]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  function xmlEsc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }
  function kolomHuruf(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  /* xlsx(namaSheet, kepala, baris, namaBerkas, {judul}) — angka tetap angka, teks (NIK, tanggal) tetap teks */
  function xlsx(namaSheet, kepala, baris, namaBerkas, opsi) {
    opsi = opsi || {};
    var semua = [kepala].concat(baris), r0 = opsi.judul ? 3 : 1, xml = [];
    var lebar = kepala.map(function (h, j) { return Math.min(60, Math.max(8, semua.reduce(function (m, r) { return Math.max(m, String(r[j] === undefined || r[j] === null ? '' : r[j]).length); }, 0) + 2)); });
    xml.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">');
    xml.push('<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + r0 + '" topLeftCell="A' + (r0 + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>');
    xml.push('<cols>' + lebar.map(function (l, j) { return '<col min="' + (j + 1) + '" max="' + (j + 1) + '" width="' + l + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>');
    if (opsi.judul) xml.push('<row r="1"><c r="A1" t="inlineStr" s="2"><is><t>' + xmlEsc(opsi.judul) + '</t></is></c></row>');
    semua.forEach(function (r, i) {
      var nr = r0 + i;
      xml.push('<row r="' + nr + '">' + r.map(function (v, j) {
        var ref = kolomHuruf(j) + nr, s = i === 0 ? ' s="1"' : '';
        if (typeof v === 'number' && isFinite(v) && i > 0) return '<c r="' + ref + '"' + s + '><v>' + v + '</v></c>';
        return '<c r="' + ref + '" t="inlineStr"' + s + '><is><t xml:space="preserve">' + xmlEsc(v === null || v === undefined ? '' : v) + '</t></is></c>';
      }).join('') + '</row>');
    });
    xml.push('</sheetData>' + (baris.length ? '<autoFilter ref="A' + r0 + ':' + kolomHuruf(kepala.length - 1) + (r0 + baris.length) + '"/>' : '') + '</worksheet>');
    var nama = xmlEsc(String(namaSheet).replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31));
    var blob = zip([
      { nama: '[Content_Types].xml', isi: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
      { nama: '_rels/.rels', isi: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { nama: 'xl/workbook.xml', isi: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + nama + '" sheetId="1" r:id="rId1"/></sheets>' + (baris.length ? '<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">\'' + nama + '\'!$A$' + r0 + ':$' + kolomHuruf(kepala.length - 1) + '$' + (r0 + baris.length) + '</definedName></definedNames>' : '') + '</workbook>' },
      { nama: 'xl/_rels/workbook.xml.rels', isi: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { nama: 'xl/styles.xml', isi: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF46A302"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
      { nama: 'xl/worksheets/sheet1.xml', isi: xml.join('') }
    ]);
    unduh(blob, namaBerkas);
  }

  /* ---------- PDF (jsPDF dimuat saat diminta) ---------- */
  var _pdf = null;
  function muatSkrip(src) { return new Promise(function (ok, gagal) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { gagal(new Error('Gagal memuat ' + src)); }; document.head.appendChild(s); }); }
  function siapPdf() {
    if (!_pdf) _pdf = muatSkrip('js/vendor/jspdf.umd.min.js?v=4.2.1').then(function () { return muatSkrip('js/vendor/jspdf.plugin.autotable.min.js?v=5.0.9'); });
    return _pdf;
  }
  /* pdf({judul, sub, kepala, baris, nama, lebarKolom}) — A4 lanskap, kepala hijau, nomor halaman */
  function pdf(o) {
    return siapPdf().then(function () {
      var J = w.jspdf.jsPDF, doc = new J({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(o.judul, 14, 15);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(110); doc.text(o.sub || '', 14, 21);
      doc.autoTable({
        head: [o.kepala], body: o.baris, startY: 26, theme: 'grid', margin: { left: 10, right: 10 },
        styles: { fontSize: 8, cellPadding: 1.6, lineColor: [229, 229, 229], lineWidth: .1, textColor: [60, 60, 60], overflow: 'linebreak' },
        headStyles: { fillColor: [70, 163, 2], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [247, 247, 247] },
        columnStyles: o.gayaKolom || {},
        didDrawPage: function () {
          var hal = doc.internal.getNumberOfPages(), t = doc.internal.pageSize;
          doc.setFontSize(8); doc.setTextColor(150);
          doc.text('QInduction · dicetak ' + new Date().toLocaleString('id-ID'), 10, t.getHeight() - 6);
          doc.text('Halaman ' + hal, t.getWidth() - 10, t.getHeight() - 6, { align: 'right' });
        }
      });
      doc.save(o.nama);
    });
  }

  w.Ekspor = { csv: csv, bacaCsv: bacaCsv, xlsx: xlsx, pdf: pdf, unduh: unduh };
})(window);
