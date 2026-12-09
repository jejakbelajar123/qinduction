/* Migrasi.gs — Skema idempoten (tab & kolom dibuat/ditambah tanpa menghapus data) dan
 * migrasi data dari spreadsheet QInduction lama: hanya-baca sumber, cocok berdasarkan nama header,
 * upsert idempoten, dry-run (pindai) sebelum menulis, aman diulang untuk delta-sync sebelum cutover. */

function aksiMigrasi_() {
  return {
    'migrasi.pindai': { peran: ['superadmin'], fn: function (ctx, p) { return migrasiDari_(ctx, p.sumber, true); } },
    'migrasi.jalankan': { peran: ['superadmin'], tulis: true, kunciSendiri: true, fn: function (ctx, p) { return migrasiDari_(ctx, p.sumber, false); } }
  };
}

/* Buat tab yang belum ada, tambah kolom yang belum ada (di kanan), format kolom teks. Aman diulang. */
function migrasiSkema_() {
  var ss = ss_(), laporan = [];
  Object.keys(TAB).forEach(function (t) {
    var def = TAB[t], sh = ss.getSheetByName(t), baru = false;
    if (!sh) { sh = ss.insertSheet(t); baru = true; }
    var lastCol = sh.getLastColumn(), head = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
    var kurang = def.kolom.filter(function (k) { return head.indexOf(k) < 0; });
    if (kurang.length) {
      if (sh.getMaxColumns() < head.length + kurang.length) sh.insertColumnsAfter(sh.getMaxColumns(), head.length + kurang.length - sh.getMaxColumns());
      sh.getRange(1, head.length + 1, 1, kurang.length).setValues([kurang]);
      head = head.concat(kurang);
    }
    sh.getRange(1, 1, 1, head.length).setFontWeight('bold').setBackground('#E5F6D3');
    sh.setFrozenRows(1);
    (def.teks || []).forEach(function (k) {
      var i = head.indexOf(k);
      if (i >= 0) sh.getRange(2, i + 1, Math.max(1, sh.getMaxRows() - 1), 1).setNumberFormat('@');
    });
    laporan.push(t + (baru ? ' (baru)' : '') + (kurang.length && !baru ? ' +' + kurang.join(',') : ''));
  });
  /* Tambah kunci konfigurasi yang belum ada tanpa menimpa nilai lama */
  var shK = ss.getSheetByName('Konfigurasi'), last = shK.getLastRow();
  var ada = last > 1 ? shK.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var tambah = KONFIG_DEFAULT.filter(function (r) { return ada.indexOf(r[0]) < 0; });
  if (tambah.length) shK.getRange(last + 1, 1, tambah.length, 3).setValues(tambah);
  return laporan;
}

/* Jalankan dari editor setelah memperbarui kode ke versi baru */
function migrasiSkema() {
  var l = LockService.getScriptLock();
  l.waitLock(30000);
  try { var lap = migrasiSkema_(); bersihkanCache(); Logger.log('✅ Skema diperbarui: ' + lap.join(' · ')); }
  finally { l.releaseLock(); }
}

/* ---------- Migrasi dari spreadsheet lama ---------- */
function bukaSumber_(idOrUrl) {
  var m = String(idOrUrl || '').match(/\/d\/([A-Za-z0-9_-]{20,})/), id = m ? m[1] : String(idOrUrl || '').trim();
  if (!id) throw galat_('VALIDATION', 'Isi ID atau URL spreadsheet lama.');
  if (id === prop_('SPREADSHEET_ID')) throw galat_('VALIDATION', 'Itu spreadsheet aplikasi ini. Masukkan ID spreadsheet LAMA.');
  try { return SpreadsheetApp.openById(id); }
  catch (e) { throw galat_('VALIDATION', 'Spreadsheet tidak dapat dibuka. Pastikan ID benar dan milik akun Google yang sama.'); }
}
function bacaSumber_(ss, nama) {
  var sh = ss.getSheetByName(nama);
  if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getDataRange().getValues(), h = v[0].map(String);
  return v.slice(1).filter(function (r) { return r.join('') !== ''; }).map(function (r) {
    var o = {};
    h.forEach(function (k, i) { if (k) o[k] = keString_(r[i]); });
    return o;
  });
}
/* Rencana per tabel: updatable = kolom yang boleh menimpa; maks = kolom yang diambil nilai terbesar */
var RENCANA_MIGRASI = [
  { tab: 'Soal', updatable: ['kategori', 'kesulitan', 'pertanyaan', 'opsi_a', 'opsi_b', 'opsi_c', 'opsi_d', 'kunci', 'penjelasan'] },
  { tab: 'SesiKuis', updatable: [] },
  { tab: 'Peserta', updatable: [], maks: ['jumlah_percobaan', 'skor_terbaik'] },
  { tab: 'Jatah', updatable: [], maks: ['terpakai'] },
  { tab: 'StatSoal', updatable: [] },
  { tab: 'Hasil', log: true },
  { tab: 'HasilDetail', log: true },
  { tab: 'Log', log: true }
];

function migrasiDari_(ctx, sumber, dry) {
  var src = bukaSumber_(sumber), data = {};
  RENCANA_MIGRASI.forEach(function (r) { data[r.tab] = bacaSumber_(src, r.tab); });
  var kerja = function () {
    var lap = {};
    RENCANA_MIGRASI.forEach(function (r) {
      var res = lap[r.tab] = { ditambah: 0, diperbarui: 0, dilewati: 0 };
      var head = TAB[r.tab].kolom, k0 = head[0];
      if (r.log) {
        var sh = sheet_(r.tab), last = sh.getLastRow(), ada = {};
        if (last > 1) sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (x) { ada[String(x[0])] = 1; });
        data[r.tab].forEach(function (row) {
          var id = String(row[k0] || '');
          if (!id || ada[id]) { res.dilewati++; return; }
          ada[id] = 1; res.ditambah++;
          if (!dry) { var o = {}; head.forEach(function (c) { o[c] = row[c] === undefined ? '' : row[c]; }); LT.tambah(r.tab, o); }
        });
        return;
      }
      var lihat = {};
      data[r.tab].forEach(function (row) {
        var id = String(row[k0] || '');
        if (!id || lihat[id]) { res.dilewati++; return; }
        lihat[id] = 1;
        var lama = DB.get(r.tab, id);
        if (!lama) {
          res.ditambah++;
          if (!dry) { var o = {}; head.forEach(function (c) { o[c] = row[c] === undefined ? '' : row[c]; }); DB.insert(r.tab, [o]); }
          return;
        }
        var patch = {};
        (r.updatable || []).forEach(function (c) { if (row[c] !== undefined && row[c] !== '' && String(row[c]) !== String(lama[c])) patch[c] = row[c]; });
        (r.maks || []).forEach(function (c) { var v = Math.max(angka_(lama[c], 0), angka_(row[c], 0)); if (v !== angka_(lama[c], 0)) patch[c] = v; });
        if (Object.keys(patch).length) { res.diperbarui++; if (!dry) DB.update(r.tab, id, patch); }
        else res.dilewati++;
      });
    });
    if (!dry) catatLog_(ctx, 'migrasi_data', src.getName(), lap);
    return { sumber: src.getName(), dryRun: dry, laporan: lap };
  };
  return dry ? kerja() : kunci_(kerja);
}
