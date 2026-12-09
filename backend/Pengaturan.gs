/* Pengaturan.gs — Membaca & menyimpan sheet Konfigurasi (nilai biasa, bukan rahasia). */

function aksiPengaturan_() {
  return {
    'konfig.get': { peran: SEMUA_ADMIN, fn: konfigGet_ },
    'konfig.simpan': { peran: SEMUA_ADMIN, tulis: true, fn: konfigSimpan_ }
  };
}

/* Peta kunci → nilai, dengan nilai bawaan untuk kunci yang belum ada */
function konfig_() {
  var m = {};
  KONFIG_DEFAULT.forEach(function (r) { m[r[0]] = r[1]; });
  DB.all('Konfigurasi').forEach(function (r) { if (r.kunci) m[r.kunci] = r.nilai === '' || r.nilai === null ? m[r.kunci] : String(r.nilai); });
  return m;
}

function konfigGet_() {
  var k = konfig_(), ket = {};
  KONFIG_DEFAULT.forEach(function (r) { ket[r[0]] = r[2]; });
  return KONFIG_DEFAULT.map(function (r) { return { kunci: r[0], nilai: k[r[0]], keterangan: ket[r[0]] }; });
}

var ATURAN_KONFIG = {
  nilai_lulus: function (v) { var n = Number(v); if (!isFinite(n) || n < 0 || n > 100) throw 'Nilai lulus harus 0–100'; return String(Math.round(n)); },
  maks_percobaan: function (v) { var n = Number(v); if (!isFinite(n) || n < 1 || n > 20) throw 'Maksimal percobaan 1–20'; return String(Math.round(n)); },
  default_jumlah_soal: function (v) { var n = Number(v); if (!isFinite(n) || n < 1 || n > BATAS.soalPerSesi) throw 'Jumlah soal 1–' + BATAS.soalPerSesi; return String(Math.round(n)); },
  default_batas_menit: function (v) { var n = Number(v); if (!isFinite(n) || n < 0 || n > BATAS.batasMenit) throw 'Batas waktu 0–' + BATAS.batasMenit + ' menit'; return String(Math.round(n)); },
  default_mode_soal: function (v) { if (v !== 'acak' && v !== 'urut') throw 'Pilih acak atau urut'; return v; },
  acak_opsi: function (v) { return bool_(v) ? 'TRUE' : 'FALSE'; },
  tampilkan_pembahasan: function (v) { return bool_(v) ? 'TRUE' : 'FALSE'; },
  email_aktif: function (v) { return bool_(v) ? 'TRUE' : 'FALSE'; }
};

function konfigSimpan_(ctx, p) {
  var nilai = p.nilai || {}, galat = {}, ubah = {};
  var dikenal = {};
  KONFIG_DEFAULT.forEach(function (r) { dikenal[r[0]] = r; });
  Object.keys(nilai).forEach(function (k) {
    if (!dikenal[k]) return;
    var v = teks_(nilai[k], 1500);
    try { v = ATURAN_KONFIG[k] ? ATURAN_KONFIG[k](v) : v; } catch (e) { galat[k] = String(e); return; }
    if (!v && !ATURAN_KONFIG[k]) { galat[k] = 'Wajib diisi'; return; }
    ubah[k] = v;
  });
  if (Object.keys(galat).length) throw galat_('VALIDATION', 'Periksa kembali isian yang ditandai.', galat);
  Object.keys(ubah).forEach(function (k) {
    if (DB.get('Konfigurasi', k)) DB.update('Konfigurasi', k, { nilai: ubah[k] });
    else DB.insert('Konfigurasi', [{ kunci: k, nilai: ubah[k], keterangan: dikenal[k][2] }]);
  });
  catatLog_(ctx, 'ubah_pengaturan', 'Konfigurasi', Object.keys(ubah).join(', '));
  return { tersimpan: Object.keys(ubah).length };
}
