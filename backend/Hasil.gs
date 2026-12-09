/* Hasil.gs — Hasil peserta untuk admin: daftar ber-filter (hanya percobaan terakhir tiap peserta per sesi),
 * detail + pembahasan + riwayat percobaan, reset jatah (membuka kunci lulus), kirim ulang email. */

function aksiHasil_() {
  return {
    'hasil.list': { peran: SEMUA_ADMIN, fn: hasilList_ },
    'hasil.detail': { peran: SEMUA_ADMIN, fn: hasilDetail_ },
    'peserta.resetJatah': { peran: SEMUA_ADMIN, tulis: true, fn: pesertaResetJatah_ },
    'hasil.kirimUlang': { peran: SEMUA_ADMIN, tulis: true, fn: hasilKirimUlang_ },
    'hasil.ubahPeserta': { peran: SEMUA_ADMIN, tulis: true, fn: hasilUbahPeserta_ },
    'hasil.hapus': { peran: SEMUA_ADMIN, tulis: true, fn: hasilHapus_ },
    'hasil.pulihkan': { peran: ['superadmin'], tulis: true, fn: hasilPulihkan_ }
  };
}

/* Hasil yang dihapus admin tetap ada di Sheets (kolom "dihapus" terisi) agar bisa dipulihkan superadmin,
 * dan agar baris tidak bergeser saat peserta lain sedang mengirim jawaban. Semua laporan memakai hasilAktif_(). */
function hasilAktif_() { return DB.all('Hasil').filter(function (h) { return !h.dihapus; }); }

/* Rentang tanggal default: 30 hari terakhir */
function rentang_(p) {
  var sampai = /^\d{4}-\d{2}-\d{2}$/.test(p.sampai || '') ? p.sampai : fmt_(new Date(), 'yyyy-MM-dd');
  var dari = /^\d{4}-\d{2}-\d{2}$/.test(p.dari || '') ? p.dari : fmt_(new Date(Date.now() - 29 * 864e5), 'yyyy-MM-dd');
  return { dari: dari, sampai: sampai };
}

/* Waktu mulai percobaan (ms) untuk menentukan percobaan terakhir */
function waktuHasil_(h) {
  var m = angka_(h.mulai_ms, 0);
  if (m) return m;
  var t = Date.parse(String(h.tanggal_mengerjakan) + 'T' + (String(h.jam_mulai || '') || '00:00:00'));
  return isFinite(t) ? t : 0;
}
/* Percobaan 'Berlangsung' yang batas waktunya sudah lewat dianggap kedaluwarsa untuk laporan */
function statusEfektif_(h) {
  if (h.status !== 'Berlangsung') return h.status;
  var b = angka_(h.batas_ms, 0);
  return b && Date.now() > b + BATAS.toleransiKirimMs ? 'Kedaluwarsa' : 'Berlangsung';
}
/* Hitung per peserta per sesi sejak reset terakhir: jatah terpakai dan apakah sudah lulus (terkunci) */
function statusJatah_(rows) {
  var reset = {}, m = {};
  DB.all('Jatah').forEach(function (j) { reset[j.id] = resetMs_(j); });
  rows.forEach(function (h) {
    var k = h.id_peserta + '_' + h.id_sesi;
    if (waktuHasil_(h) < (reset[k] || 0)) return;
    var x = m[k] = m[k] || { terpakai: 0, lulus: false };
    x.terpakai++;
    if (h.status === 'Selesai' && bool_(h.lulus)) x.lulus = true;
  });
  return m;
}
/* Identitas peserta: dari baris Hasil (v1.2) atau tab Peserta (data lama) */
function identitas_(h) {
  var ps = h.email ? {} : (DB.get('Peserta', h.id_peserta) || {});
  return {
    nama: h.nama || ps.nama || '', email: h.email || ps.email || '', posisi: h.posisi || ps.posisi || '', nik: h.nik || ps.nik || '',
    tempat_lahir: h.tempat_lahir || ps.tempat_lahir || '', tanggal_lahir: h.tanggal_lahir || ps.tanggal_lahir || ''
  };
}

/* Satu baris per peserta per sesi: percobaan Selesai terakhir; bila belum pernah selesai, percobaan terakhir apa pun.
 * Kembalikan [{ h, total, mengulang }] — mengulang = ada percobaan baru yang sedang berlangsung. */
function hasilTerakhir_(rows) {
  var peta = {}, urut = [];
  rows.forEach(function (h) {
    var k = h.id_peserta + '_' + h.id_sesi, x = peta[k];
    if (!x) { x = peta[k] = { akhir: null, lain: null, total: 0, berlangsung: false }; urut.push(k); }
    x.total++;
    var st = statusEfektif_(h), w = waktuHasil_(h);
    if (st === 'Berlangsung') x.berlangsung = true;
    if (st === 'Selesai') { if (!x.akhir || w > waktuHasil_(x.akhir)) x.akhir = h; }
    else if (!x.lain || w > waktuHasil_(x.lain)) x.lain = h;
  });
  return urut.map(function (k) {
    var x = peta[k], h = x.akhir || x.lain;
    return { h: h, total: x.total, mengulang: x.berlangsung && statusEfektif_(h) !== 'Berlangsung' };
  });
}

function hasilList_(ctx, p) {
  var r = rentang_(p), idSesi = teks_(p.id_sesi, 20);
  var sesiNama = {}, jatah = {};
  DB.all('SesiKuis').forEach(function (s) { sesiNama[s.id] = s.nama_sesi; });
  var lihatTerhapus = bool_(p.terhapus) && ctx.user.r === 'superadmin';
  var semua = DB.all('Hasil').filter(function (h) { return (!idSesi || h.id_sesi === idSesi) && (lihatTerhapus ? !!h.dihapus : !h.dihapus); });
  jatah = statusJatah_(semua);
  var kelompok = lihatTerhapus ? semua.map(function (h) { return { h: h, total: 1, mengulang: false }; }) : hasilTerakhir_(semua);
  var rows = kelompok.filter(function (x) {
    var t = String(x.h.tanggal_mengerjakan);
    return t >= r.dari && t <= r.sampai;
  }).map(function (x) {
    var h = x.h, ps = identitas_(h), jt = jatah[h.id_peserta + '_' + h.id_sesi];
    return {
      id: h.id, id_peserta: h.id_peserta, id_sesi: h.id_sesi, nama_sesi: sesiNama[h.id_sesi] || '(sesi dihapus)',
      nama: ps.nama, email: ps.email, posisi: ps.posisi, nik: nikUntuk_(ctx, ps.nik),
      tempat_lahir: ps.tempat_lahir || '', tanggal_lahir: ps.tanggal_lahir || '',
      tanggal: h.tanggal_mengerjakan, jam_mulai: h.jam_mulai, jam_selesai: h.jam_selesai,
      durasi_detik: angka_(h.durasi_detik, 0), percobaan_ke: angka_(h.percobaan_ke, 1), status: statusEfektif_(h),
      jumlah_soal: angka_(h.jumlah_soal, 0), benar: h.benar === '' ? null : angka_(h.benar, 0),
      skor: h.skor === '' ? null : angka_(h.skor, 0), lulus: bool_(h.lulus), status_email: h.status_email,
      terpakai: jt ? jt.terpakai : 0, total_percobaan: x.total, mengulang: x.mengulang,
      terkunci_lulus: !!(jt && jt.lulus), dihapus: h.dihapus ? infoHapus_(h.dihapus) : null
    };
  }).sort(function (a, b) { return (b.tanggal + b.jam_mulai).localeCompare(a.tanggal + a.jam_mulai); });
  return { dari: r.dari, sampai: r.sampai, baris: rows, maks_percobaan: angka_(konfig_().maks_percobaan, 3) };
}

function hasilDetail_(ctx, p) {
  var h = LT.ambil('Hasil', teks_(p.id, 40));
  if (!h || (h.dihapus && ctx.user.r !== 'superadmin')) throw galat_('NOT_FOUND', 'Hasil tidak ditemukan atau sudah dihapus.');
  var ps = identitas_(h), sesi = DB.get('SesiKuis', h.id_sesi) || {};
  var det = LT.ambil('HasilDetail', h.id) || {}, snap = JSON.parse(det.soal_json || '[]'), jawab = JSON.parse(det.jawaban_json || '{}');
  var punya = hasilAktif_().filter(function (x) { return x.id_peserta === h.id_peserta && x.id_sesi === h.id_sesi; });
  var jt = statusJatah_(punya)[h.id_peserta + '_' + h.id_sesi] || { terpakai: 0, lulus: false };
  var terbaik = punya.reduce(function (m, x) { return x.status === 'Selesai' ? Math.max(m, angka_(x.skor, 0)) : m; }, 0);
  var riwayat = punya.sort(function (a, b) { return waktuHasil_(b) - waktuHasil_(a); })
    .map(function (x) {
      return { id: x.id, tanggal: x.tanggal_mengerjakan, jam_mulai: x.jam_mulai, percobaan_ke: angka_(x.percobaan_ke, 1), status: statusEfektif_(x), skor: x.skor === '' ? null : angka_(x.skor, 0), lulus: bool_(x.lulus) };
    });
  return {
    hasil: {
      id: h.id, status: statusEfektif_(h), tanggal: h.tanggal_mengerjakan, jam_mulai: h.jam_mulai, jam_selesai: h.jam_selesai,
      durasi_detik: angka_(h.durasi_detik, 0), percobaan_ke: angka_(h.percobaan_ke, 1), jumlah_soal: angka_(h.jumlah_soal, 0),
      benar: angka_(h.benar, 0), skor: angka_(h.skor, 0), nilai_lulus: angka_(h.nilai_lulus, 80), lulus: bool_(h.lulus),
      status_email: h.status_email, nama_sesi: sesi.nama_sesi || '', id_sesi: h.id_sesi,
      dihapus: h.dihapus ? infoHapus_(h.dihapus) : null
    },
    peserta: {
      id: h.id_peserta, nama: ps.nama, email: ps.email, posisi: ps.posisi, nik: nikUntuk_(ctx, ps.nik),
      tempat_lahir: ps.tempat_lahir, tanggal_lahir: ps.tanggal_lahir, skor_terbaik: terbaik,
      terpakai: jt.terpakai, terkunci_lulus: jt.lulus
    },
    riwayat: riwayat,
    pembahasan: h.status === 'Selesai' ? pembahasan_(snap, jawab) : []
  };
}

/* Reset jatah: percobaan sebelum waktu reset tidak dihitung lagi dan kunci "sudah lulus" dibuka */
function pesertaResetJatah_(ctx, p) {
  var pid = teks_(p.id_peserta, 30), idSesi = teks_(p.id_sesi, 20), jid = pid + '_' + idSesi;
  var punya = hasilAktif_().filter(function (x) { return x.id_peserta === pid && x.id_sesi === idSesi; });
  if (!punya.length) throw galat_('NOT_FOUND', 'Peserta belum pernah mengerjakan sesi ini.');
  var st = statusJatah_(punya)[jid] || { lulus: false }, waktu = sekarangIso_();
  var data = { terpakai: 0, hasil_aktif: '', direset_pada: waktu, direset_ms: Date.now(), direset_oleh: ctx.user.e, lulus_pada: '', id_hasil_lulus: '' };
  if (DB.get('Jatah', jid)) DB.update('Jatah', jid, data);
  else { data.id = jid; data.id_peserta = pid; data.id_sesi = idSesi; DB.insert('Jatah', [data]); }
  catatLog_(ctx, 'reset_jatah', jid, st.lulus ? 'kunci lulus dibuka' : '');
  return { id: jid, buka_kunci: st.lulus };
}

function hasilKirimUlang_(ctx, p) {
  var h = LT.ambil('Hasil', teks_(p.id, 40));
  if (!h || h.status !== 'Selesai') throw galat_('VALIDATION', 'Hanya hasil yang sudah selesai yang bisa dikirim.');
  var ps = identitas_(h);
  if (!validEmail_(ps.email)) throw galat_('VALIDATION', 'Email peserta tidak valid.');
  LT.tambah('AntreanEmail', { id: 'E' + uuid_(), id_hasil: h.id, email: ps.email, status: 'Antri', percobaan_kirim: 0, error: '', dibuat_pada: sekarangIso_(), diproses_pada: '' });
  h.status_email = 'Antri';
  LT.ubah('Hasil', h);
  catatLog_(ctx, 'kirim_ulang_email', h.id, ps.email);
  _NQ++;
  return { id: h.id };
}

/* ---------- Ubah data peserta, hapus & pulihkan hasil ---------- */
function infoHapus_(v) { var a = String(v).split('|'); return { waktu: a[0] || '', oleh: a[1] || '' }; }

/* Tulis beberapa sel di satu baris Hasil (bukan satu baris penuh) agar tidak menimpa tulisan peserta yang sedang berjalan */
function tulisSelHasil_(baris, data) {
  var sh = sheet_('Hasil'), head = headTab_('Hasil');
  Object.keys(data).forEach(function (k) {
    var c = head.indexOf(k);
    if (c < 0) throw galat_('SERVER', 'Kolom "' + k + '" belum ada di tab Hasil. Jalankan setupAppEnvironment sekali.');
    var r = sh.getRange(baris, c + 1);
    if (TAB.Hasil.teks.indexOf(k) >= 0) r.setNumberFormat('@');
    r.setValue(sel_(data[k]));
  });
}

/* Ubah identitas peserta pada SEMUA hasilnya (semua sesi & percobaan) */
function hasilUbahPeserta_(ctx, p) {
  var h = LT.ambil('Hasil', teks_(p.id, 40));
  if (!h || h.dihapus) throw galat_('NOT_FOUND', 'Hasil tidak ditemukan.');
  var lama = identitas_(h), d = p.data || {};
  /* Admin biasa melihat NIK tersamar: bila NIK tidak diubah (masih tersamar/kosong), NIK lama dipakai */
  var nik = String(d.nik || '');
  if (!nik || /[^\d\s.-]/.test(nik)) d.nik = lama.nik;
  d.setuju = true;
  var o;
  try { o = normalIdentitas_(d); }
  catch (e) { if (e.code === 'VALIDATION') e.message = 'Periksa kembali data peserta.'; throw e; }
  var baris = LT.cari('Hasil', 'id_peserta', h.id_peserta, 500);
  if (!baris.some(function (x) { return x.__baris === h.__baris; })) baris.push(h);
  var data = { nama: o.nama, email: o.email, posisi: o.posisi, nik: o.nik, tempat_lahir: o.tempat_lahir, tanggal_lahir: o.tanggal_lahir };
  baris.forEach(function (x) { tulisSelHasil_(x.__baris, data); });
  if (DB.get('Peserta', h.id_peserta)) DB.update('Peserta', h.id_peserta, Object.assign({ diubah_pada: sekarangIso_() }, data));
  tandaiBerubah_(['Hasil']);
  var beda = Object.keys(data).filter(function (k) { return String(data[k]) !== String(lama[k] || ''); });
  catatLog_(ctx, 'ubah_data_peserta', lama.nama + ' (' + h.id_peserta + ')', beda.length ? 'diubah: ' + beda.join(', ') : 'tanpa perubahan');
  return { id_peserta: h.id_peserta, baris: baris.length, diubah: beda };
}

/* Hapus hasil. semua_percobaan: semua percobaan peserta itu di sesi yang sama ikut dihapus.
 * Percobaan yang dihapus tidak lagi dihitung sebagai jatah, dan kunci "sudah lulus" ikut terbuka. */
function hasilHapus_(ctx, p) {
  var ids = (Array.isArray(p.ids) ? p.ids : [p.id]).map(function (x) { return teks_(x, 40); }).filter(String).slice(0, 500);
  if (!ids.length) throw galat_('VALIDATION', 'Pilih hasil yang akan dihapus.');
  var target = {};
  ids.forEach(function (id) {
    var h = LT.ambil('Hasil', id);
    if (!h || h.dihapus) return;
    target[h.id] = h;
    if (bool_(p.semua_percobaan)) {
      LT.cari('Hasil', 'id_peserta', h.id_peserta, 500).forEach(function (x) { if (x.id_sesi === h.id_sesi && !x.dihapus) target[x.id] = x; });
    }
  });
  var daftar = Object.keys(target).map(function (k) { return target[k]; });
  if (!daftar.length) throw galat_('NOT_FOUND', 'Hasil tidak ditemukan atau sudah dihapus.');
  var tanda = sekarangIso_() + '|' + (ctx.user.u || ctx.user.e);
  daftar.forEach(function (x) { tulisSelHasil_(x.__baris, { dihapus: tanda }); });
  tandaiBerubah_(['Hasil']);
  catatLog_(ctx, 'hapus_hasil', daftar.length + ' hasil', daftar.slice(0, 20).map(function (x) { return (x.nama || '') + ' · ' + x.id; }).join('; '));
  return { dihapus: daftar.length };
}

function hasilPulihkan_(ctx, p) {
  var ids = (Array.isArray(p.ids) ? p.ids : [p.id]).map(function (x) { return teks_(x, 40); }).filter(String).slice(0, 500), n = 0;
  ids.forEach(function (id) { var h = LT.ambil('Hasil', id); if (h && h.dihapus) { tulisSelHasil_(h.__baris, { dihapus: '' }); n++; } });
  if (!n) throw galat_('NOT_FOUND', 'Tidak ada hasil terhapus yang dipulihkan.');
  tandaiBerubah_(['Hasil']);
  catatLog_(ctx, 'pulihkan_hasil', n + ' hasil', ids.slice(0, 20).join(', '));
  return { dipulihkan: n };
}
