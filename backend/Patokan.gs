/* Patokan.gs — Patokan (salinan cadangan) bank soal. Superadmin bisa mengembalikan bank soal ke patokan
 * kapan saja, misalnya setelah akun demo/admin mengubah-ubah soal. Salinan disimpan di tab "SoalPatokan"
 * (soal) dan Konfigurasi.patokan_soal (waktu, pembuat, daftar kategori). Gambar di Drive tidak ikut dihapus
 * saat soal dihapus, jadi gambar soal yang dipulihkan tetap tampil. */

var TAB_PATOKAN = 'SoalPatokan';
var KOLOM_BANDING = ['kategori', 'kesulitan', 'pertanyaan', 'opsi_a', 'opsi_b', 'opsi_c', 'opsi_d', 'kunci', 'penjelasan', 'aktif', 'urutan', 'gambar'];

function aksiPatokan_() {
  return {
    'patokan.status': { peran: ['superadmin'], fn: patokanStatus_ },
    'patokan.simpan': { peran: ['superadmin'], tulis: true, kunciSendiri: true, fn: function (ctx) { return kunci_(function () { return simpanPatokan_(ctx); }); } },
    'patokan.pulihkan': { peran: ['superadmin'], tulis: true, kunciSendiri: true, fn: function (ctx) { return kunci_(function () { return pulihkanPatokan_(ctx); }); } }
  };
}

function metaPatokan_() {
  var r = DB.get('Konfigurasi', 'patokan_soal');
  try { return r && r.nilai ? JSON.parse(r.nilai) : null; } catch (e) { return null; }
}
function bacaPatokan_() {
  var sh = ss_().getSheetByName(TAB_PATOKAN);
  if (!sh || sh.getLastRow() < 1) return null;
  var v = sh.getRange(1, 1, sh.getLastRow(), Math.max(1, sh.getLastColumn())).getValues();
  var head = v[0].map(String);
  return v.slice(1).filter(function (r) { return String(r[0]); }).map(function (r) {
    var o = {}; head.forEach(function (h, i) { if (h) o[h] = keString_(r[i]); }); return o;
  });
}
function samaSoal_(a, b) {
  return KOLOM_BANDING.every(function (k) {
    var x = a[k], y = b[k];
    if (k === 'aktif') return bool_(x) === bool_(y);
    return String(x === undefined || x === null ? '' : x) === String(y === undefined || y === null ? '' : y);
  });
}

function patokanStatus_() {
  var meta = metaPatokan_(), pat = meta ? bacaPatokan_() : null;
  if (!meta || !pat) return { ada: false };
  var kini = DB.all('Soal'), mKini = {}, mPat = {}, beda = { ditambah: 0, diubah: 0, dihapus: 0 };
  kini.forEach(function (s) { mKini[s.id] = s; });
  pat.forEach(function (s) { mPat[s.id] = s; });
  kini.forEach(function (s) { if (!mPat[s.id]) beda.ditambah++; else if (!samaSoal_(s, mPat[s.id])) beda.diubah++; });
  pat.forEach(function (s) { if (!mKini[s.id]) beda.dihapus++; });
  var katKini = kategoriTersimpan_().slice().sort().join('|'), katPat = (meta.kategori || []).slice().sort().join('|');
  return { ada: true, waktu: meta.waktu, oleh: meta.oleh, jumlah: pat.length, beda: beda, kategori_beda: katKini !== katPat,
    sama: !beda.ditambah && !beda.diubah && !beda.dihapus && katKini === katPat };
}

function simpanPatokan_(ctx) {
  var src = sheet_('Soal'), n = src.getLastRow(), lebar = Math.max(1, src.getLastColumn());
  var v = src.getRange(1, 1, Math.max(1, n), lebar).getValues();
  var sh = ss_().getSheetByName(TAB_PATOKAN) || ss_().insertSheet(TAB_PATOKAN);
  sh.clearContents();
  if (sh.getMaxColumns() < lebar) sh.insertColumnsAfter(sh.getMaxColumns(), lebar - sh.getMaxColumns());
  if (sh.getMaxRows() < v.length) sh.insertRowsAfter(sh.getMaxRows(), v.length - sh.getMaxRows());
  sh.getRange(1, 1, v.length, lebar).setNumberFormat('@').setValues(v.map(function (r) { return r.map(function (x) { return x instanceof Date ? keString_(x) : x; }); }));
  try { sh.hideSheet(); } catch (e) { }
  var meta = { waktu: sekarangIso_(), oleh: (ctx.user && (ctx.user.u || ctx.user.e)) || 'setup', jumlah: Math.max(0, v.length - 1), kategori: kategoriTersimpan_() };
  var nilai = JSON.stringify(meta);
  if (DB.get('Konfigurasi', 'patokan_soal')) DB.update('Konfigurasi', 'patokan_soal', { nilai: nilai });
  else DB.insert('Konfigurasi', [{ kunci: 'patokan_soal', nilai: nilai, keterangan: 'Patokan bank soal (dipulihkan superadmin dari Bank Soal → Patokan soal)' }]);
  if (ctx.user) catatLog_(ctx, 'simpan_patokan_soal', meta.jumlah + ' soal', '');
  return { waktu: meta.waktu, jumlah: meta.jumlah };
}

function pulihkanPatokan_(ctx) {
  var meta = metaPatokan_(), pat = bacaPatokan_();
  if (!meta || !pat) throw galat_('NOT_FOUND', 'Belum ada patokan soal. Klik "Jadikan patokan" dulu.');
  if (!pat.length) throw galat_('VALIDATION', 'Patokan masih kosong (0 soal), jadi tidak dipulihkan agar bank soal tidak terhapus. Klik "Jadikan patokan" setelah bank soal terisi.');
  var sh = sheet_('Soal'), head = headTab_('Soal'), lama = Math.max(0, sh.getLastRow() - 1);
  var baris = pat.map(function (o) { return head.map(function (h) { return h ? sel_(o[h] === undefined ? '' : o[h]) : ''; }); });
  if (lama > 0) sh.getRange(2, 1, lama, head.length).clearContent();
  if (baris.length) {
    if (sh.getMaxRows() < baris.length + 1) sh.insertRowsAfter(sh.getMaxRows(), baris.length + 1 - sh.getMaxRows());
    sh.getRange(2, 1, baris.length, head.length).setValues(baris);
  }
  delete _DB.Soal;
  simpanKategoriTersimpan_(meta.kategori || []);
  tandaiBerubah_(['Soal']);
  catatLog_(ctx, 'pulihkan_patokan_soal', baris.length + ' soal', 'patokan ' + meta.waktu);
  return { jumlah: baris.length, waktu: meta.waktu };
}

/* Dipanggil setup: buat patokan pertama dari bank soal saat ini bila belum ada */
function pastikanPatokan_() {
  var m = metaPatokan_();
  if (m && m.jumlah > 0 && ss_().getSheetByName(TAB_PATOKAN)) return false;
  if (!DB.all('Soal').length) return false;   // bank soal masih kosong: patokan dibuat nanti
  simpanPatokan_({});
  return true;
}
