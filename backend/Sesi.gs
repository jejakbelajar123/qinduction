/* Sesi.gs — Sesi kuis: buat/ubah, publikasikan (tautan unik + QR di frontend), nonaktifkan, hapus draft. */

function aksiSesi_() {
  return {
    'sesi.list': { peran: SEMUA_ADMIN, fn: sesiList_ },
    'sesi.simpan': { peran: SEMUA_ADMIN, tulis: true, fn: sesiSimpan_ },
    'sesi.publikasi': { peran: SEMUA_ADMIN, tulis: true, fn: sesiPublikasi_ },
    'sesi.nonaktif': { peran: SEMUA_ADMIN, tulis: true, fn: sesiNonaktif_ },
    'sesi.hapus': { peran: SEMUA_ADMIN, tulis: true, fn: sesiHapus_ }
  };
}

function daftarKategori_(s) {
  return String(s || '').split('|').map(function (x) { return x.trim(); }).filter(String);
}
/* Kumpulan soal aktif yang memenuhi filter kategori sesi */
function poolSoal_(sesi) {
  var kat = daftarKategori_(sesi.kategori_soal);
  return DB.all('Soal').filter(function (s) { return bool_(s.aktif) && (!kat.length || kat.indexOf(s.kategori) >= 0); });
}

function sesiList_() {
  var hitung = {}, orang = {};
  var hasil = DB.all('Hasil'), lulus = {};
  hasil.forEach(function (r) {
    var o = orang[r.id_sesi] = orang[r.id_sesi] || {};
    if (!o[r.id_peserta]) { o[r.id_peserta] = 1; (hitung[r.id_sesi] = hitung[r.id_sesi] || { peserta: 0, percobaan: 0 }).peserta++; }
  });
  hasil.forEach(function (r) {
    if (r.status !== 'Selesai') return;
    var h = hitung[r.id_sesi] = hitung[r.id_sesi] || { peserta: 0, percobaan: 0 };
    h.percobaan++;
    if (bool_(r.lulus)) (lulus[r.id_sesi] = lulus[r.id_sesi] || {})[r.id_peserta] = 1;
  });
  return DB.all('SesiKuis').map(function (s) {
    var h = hitung[s.id] || { peserta: 0, percobaan: 0 };
    return {
      id: s.id, nama_sesi: s.nama_sesi, token_url: s.token_url, kategori_soal: daftarKategori_(s.kategori_soal),
      jumlah_soal: angka_(s.jumlah_soal, 0), mode_soal: s.mode_soal, batas_waktu_menit: angka_(s.batas_waktu_menit, 0),
      status: s.status, catatan: s.catatan, dibuat_oleh: s.dibuat_oleh, dibuat_pada: s.dibuat_pada,
      dipublikasikan_pada: s.dipublikasikan_pada, dinonaktifkan_pada: s.dinonaktifkan_pada,
      pool: poolSoal_(s).length, peserta: h.peserta, percobaan: h.percobaan, lulus: Object.keys(lulus[s.id] || {}).length
    };
  }).sort(function (a, b) {
    var urut = { Aktif: 0, Draft: 1, Nonaktif: 2 };
    return (urut[a.status] - urut[b.status]) || String(b.dibuat_pada).localeCompare(String(a.dibuat_pada));
  });
}

function sesiSimpan_(ctx, p) {
  var s = p.sesi || {}, g = {};
  var o = {
    nama_sesi: teks_(s.nama_sesi, 80),
    kategori_soal: (Array.isArray(s.kategori_soal) ? s.kategori_soal : daftarKategori_(s.kategori_soal)).map(function (x) { return teks_(x, 60); }).filter(String).join('|'),
    jumlah_soal: Math.round(angka_(s.jumlah_soal, 0)),
    mode_soal: s.mode_soal === 'urut' ? 'urut' : 'acak',
    batas_waktu_menit: Math.round(angka_(s.batas_waktu_menit, 0)),
    catatan: teks_(s.catatan, 300)
  };
  if (o.nama_sesi.length < 3) g.nama_sesi = 'Nama sesi minimal 3 karakter';
  if (o.jumlah_soal < 1 || o.jumlah_soal > BATAS.soalPerSesi) g.jumlah_soal = 'Jumlah soal 1–' + BATAS.soalPerSesi;
  if (o.batas_waktu_menit < 0 || o.batas_waktu_menit > BATAS.batasMenit) g.batas_waktu_menit = 'Batas waktu 0–' + BATAS.batasMenit + ' menit (0 = tanpa batas)';
  var kat = kategoriSoal_().map(function (k) { return k.nama; });
  daftarKategori_(o.kategori_soal).forEach(function (k) { if (kat.indexOf(k) < 0) g.kategori_soal = 'Kategori "' + k + '" tidak ada di bank soal'; });
  if (Object.keys(g).length) throw galat_('VALIDATION', 'Periksa kembali isian sesi.', g);
  var pool = poolSoal_(o).length;
  if (s.id && DB.get('SesiKuis', s.id)) {
    DB.update('SesiKuis', s.id, o);
    catatLog_(ctx, 'ubah_sesi', s.id, o.nama_sesi);
    return { id: s.id, pool: pool };
  }
  o.id = 'S' + uuid_().slice(0, 10).toUpperCase();
  o.token_url = '';
  o.status = 'Draft';
  o.dibuat_oleh = ctx.user.e;
  o.dibuat_pada = sekarangIso_();
  o.dipublikasikan_pada = '';
  o.dinonaktifkan_pada = '';
  DB.insert('SesiKuis', [o]);
  catatLog_(ctx, 'buat_sesi', o.id, o.nama_sesi);
  if (p.publikasikan) return sesiPublikasi_(ctx, { id: o.id });
  return { id: o.id, pool: pool };
}

function sesiPublikasi_(ctx, p) {
  var s = DB.get('SesiKuis', p.id);
  if (!s) throw galat_('NOT_FOUND', 'Sesi tidak ditemukan.');
  var pool = poolSoal_(s).length;
  if (!pool) throw galat_('VALIDATION', 'Belum ada soal aktif untuk kategori sesi ini. Aktifkan soal di Bank Soal dulu.');
  var token = s.token_url;
  if (!token) {
    var ada = {};
    DB.all('SesiKuis').forEach(function (x) { if (x.token_url) ada[x.token_url] = 1; });
    do { token = acak_(10); } while (ada[token]);
  }
  DB.update('SesiKuis', s.id, { token_url: token, status: 'Aktif', dipublikasikan_pada: sekarangIso_(), dinonaktifkan_pada: '' });
  catatLog_(ctx, 'publikasi_sesi', s.id, s.nama_sesi);
  return { id: s.id, token_url: token, pool: pool };
}

function sesiNonaktif_(ctx, p) {
  var s = DB.get('SesiKuis', p.id);
  if (!s) throw galat_('NOT_FOUND', 'Sesi tidak ditemukan.');
  DB.update('SesiKuis', s.id, { status: 'Nonaktif', dinonaktifkan_pada: sekarangIso_() });
  catatLog_(ctx, 'nonaktifkan_sesi', s.id, s.nama_sesi);
  return { id: s.id };
}

function sesiHapus_(ctx, p) {
  var s = DB.get('SesiKuis', p.id);
  if (!s) throw galat_('NOT_FOUND', 'Sesi tidak ditemukan.');
  var dipakai = DB.all('Hasil').some(function (h) { return h.id_sesi === s.id; });
  if (dipakai) throw galat_('VALIDATION', 'Sesi sudah dikerjakan peserta sehingga tidak bisa dihapus. Nonaktifkan saja.');
  DB.remove('SesiKuis', [s.id]);
  catatLog_(ctx, 'hapus_sesi', s.id, s.nama_sesi);
  return { id: s.id };
}
