/* Kuis.gs — Alur peserta (publik): info sesi, mulai (catat waktu server + ambil soal tanpa kunci),
 * kirim jawaban (dinilai di server), pembahasan & koreksi, antrean email hasil. */

function aksiKuis_() {
  return {
    'kuis.info': { publik: true, fn: kuisInfo_ },
    /* Jalur cepat: tanpa lock skrip (lihat Db.gs → tambahLangsung_), aman untuk ratusan peserta bersamaan */
    'kuis.mulai': { publik: true, tulis: true, kunciSendiri: true, fn: kuisMulai_ },
    'kuis.kirim': { publik: true, tulis: true, kunciSendiri: true, fn: kuisKirim_ }
  };
}

function sesiDariToken_(token) {
  token = teks_(token, 40);
  if (!token) throw galat_('NOT_FOUND', 'Kode sesi kuis belum diisi.');
  var s = null;
  DB.all('SesiKuis').some(function (x) { if (x.token_url === token) { s = x; return true; } return false; });
  if (!s) throw galat_('NOT_FOUND', 'Sesi kuis tidak ditemukan. Periksa kembali tautan atau kode QR.');
  return s;
}

function kuisInfo_(ctx, p) {
  var s = sesiDariToken_(p.sesi), k = konfig_();
  var info = {
    nama_sesi: s.nama_sesi, judul: k.judul_kuis, perusahaan: k.nama_perusahaan, aktif: s.status === 'Aktif',
    status: s.status
  };
  if (!info.aktif) {
    info.pesan = s.status === 'Draft' ? 'Sesi kuis ini belum dibuka oleh admin.' : 'Sesi kuis ini sudah tidak aktif.';
    return info;
  }
  var pool = poolSoal_(s);
  info.jumlah_soal = Math.min(angka_(s.jumlah_soal, 0), pool.length);
  info.batas_waktu_menit = angka_(s.batas_waktu_menit, 0);
  info.nilai_lulus = angka_(k.nilai_lulus, 80);
  info.maks_percobaan = angka_(k.maks_percobaan, 3);
  info.pemberitahuan_data = k.pemberitahuan_data;
  info.kategori = daftarKategori_(s.kategori_soal);
  return info;
}

/* ---------- Validasi identitas peserta ---------- */
function normalIdentitas_(d) {
  d = d || {};
  var o = {
    nama: teks_(d.nama, 80), email: teks_(d.email, 120).toLowerCase(), posisi: teks_(d.posisi, 60),
    nik: String(d.nik || '').replace(/\D/g, ''), tempat_lahir: teks_(d.tempat_lahir, 60), tanggal_lahir: teks_(d.tanggal_lahir, 10)
  }, g = {};
  if (o.nama.length < 3) g.nama = 'Nama minimal 3 huruf';
  if (!validEmail_(o.email)) g.email = 'Format email tidak valid';
  if (o.posisi.length < 2) g.posisi = 'Posisi wajib diisi';
  if (o.nik.length !== 16) g.nik = 'NIK harus 16 digit angka';
  if (o.tempat_lahir.length < 2) g.tempat_lahir = 'Tempat lahir wajib diisi';
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(o.tanggal_lahir);
  if (!m) g.tanggal_lahir = 'Tanggal lahir wajib diisi';
  else {
    var umur = (Date.now() - new Date(+m[1], +m[2] - 1, +m[3]).getTime()) / (365.25 * 864e5);
    if (!(umur >= 15 && umur <= 80)) g.tanggal_lahir = 'Tanggal lahir tidak wajar';
  }
  if (!bool_(d.setuju)) g.setuju = 'Centang persetujuan pemrosesan data pribadi';
  if (Object.keys(g).length) throw galat_('VALIDATION', 'Periksa kembali data diri Anda.', g);
  return o;
}

function acakArray_(a) {
  for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}

/* Snapshot soal yang diberikan ke peserta (urutan pilihan sudah final). Disimpan di HasilDetail. */
function buatSnapshot_(sesi, k) {
  var pool = poolSoal_(sesi), n = Math.min(angka_(sesi.jumlah_soal, 0), pool.length);
  var pilih = sesi.mode_soal === 'urut' ? pool.sort(urutSoal_).slice(0, n) : acakArray_(pool).slice(0, n);
  var acakOpsi = bool_(k.acak_opsi);
  return pilih.map(function (s) {
    var asli = [['A', s.opsi_a], ['B', s.opsi_b], ['C', s.opsi_c], ['D', s.opsi_d]];
    var tampil = acakOpsi ? acakArray_(asli.slice()) : asli;
    var kunci = 'ABCD'[tampil.map(function (x) { return x[0]; }).indexOf(String(s.kunci).toUpperCase())];
    var o = { id: s.id, kat: s.kategori, q: s.pertanyaan, o: tampil.map(function (x) { return x[1]; }), k: kunci, e: s.penjelasan };
    if (s.gambar) o.g = String(s.gambar);
    return o;
  });
}
function soalUntukPeserta_(snap) {
  return snap.map(function (s, i) {
    var o = { id: s.id, no: i + 1, kategori: s.kat, pertanyaan: s.q, opsi: s.o };
    if (s.g) o.gambar = urlGambar_(s.g);
    return o;
  });
}

/* Waktu reset jatah (ms) per peserta per sesi; percobaan sebelum reset tidak dihitung */
function waktuReset_(pid, idSesi) {
  var j = DB.get('Jatah', pid + '_' + idSesi);
  return resetMs_(j);
}
/* Waktu reset jatah (ms). direset_ms dipakai agar percobaan di detik yang sama dengan reset tidak ikut terhitung. */
function resetMs_(j) { return !j ? 0 : angka_(j.direset_ms, 0) || (j.direset_pada ? msDariIso_(j.direset_pada) + 999 : 0); }
/* Semua percobaan di sesi ini milik orang yang sama (email ATAU NIK sama), yang dihitung sejak reset terakhir */
function riwayatOrang_(sesi, d) {
  var lihat = {}, hasil = [];
  hasil.pidDikenal = '';
  LT.cari('Hasil', 'email', d.email, 40).concat(LT.cari('Hasil', 'nik', d.nik, 40)).forEach(function (h) {
    /* id peserta yang sudah ada (mis. setelah admin memperbaiki data peserta) dipakai lagi agar riwayatnya tetap satu */
    if (!hasil.pidDikenal && h.email === d.email && String(h.nik) === d.nik) hasil.pidDikenal = h.id_peserta;
    if (h.id_sesi !== sesi.id || h.dihapus || lihat[h.id + '@' + h.__baris]) return;
    lihat[h.id + '@' + h.__baris] = 1;
    if (angka_(h.mulai_ms, 0) >= waktuReset_(h.id_peserta, sesi.id)) hasil.push(h);
  });
  return hasil.sort(function (a, b) { return angka_(b.mulai_ms, 0) - angka_(a.mulai_ms, 0); });
}

function lanjutkan_(h, d, sesi, maks) {
  var det = LT.ambil('HasilDetail', h.id), snap = det ? JSON.parse(det.soal_json || '[]') : [];
  return {
    id_hasil: h.id, kunci: kunciPercobaan_(h.id), dilanjutkan: true, soal: soalUntukPeserta_(snap),
    batas_ms: angka_(h.batas_ms, 0), server_ms: Date.now(), percobaan_ke: angka_(h.percobaan_ke, 1), maks_percobaan: maks,
    nama: d.nama, nama_sesi: sesi.nama_sesi
  };
}

/* Mulai kuis — TANPA lock: membaca riwayat lewat TextFinder, lalu menambah 2 baris (appendRow).
 * Idempoten: klien mengirim id_klien yang sama saat mengulang karena server ramai, sehingga tidak ada percobaan ganda. */
function kuisMulai_(ctx, p) {
  var sesi = sesiDariToken_(p.sesi), k = konfig_();
  if (sesi.status !== 'Aktif') throw galat_('SESI_NONAKTIF', 'Sesi kuis ini sudah tidak aktif.');
  var d = normalIdentitas_(p.identitas), now = new Date(), maks = angka_(k.maks_percobaan, 3);
  var pid = 'P' + hashPendek_(d.nik + '|' + d.email).replace(/[-_]/g, 'x').slice(0, 12);
  var idKlien = teks_(p.id_klien, 64);
  var idHasil = idKlien ? 'H' + hashPendek_(idKlien + '|' + pid).replace(/[-_]/g, 'X').toUpperCase().slice(0, 16) : 'H' + uuid_().toUpperCase();

  var c = CacheService.getScriptCache();
  if (idKlien && c.get('mulai_' + idHasil)) Utilities.sleep(1500); // permintaan kembar sedang ditulis: tunggu lalu baca ulang
  var riwayat = riwayatOrang_(sesi, d);
  if (riwayat.pidDikenal && riwayat.pidDikenal !== pid) {
    pid = riwayat.pidDikenal;
    if (idKlien) idHasil = 'H' + hashPendek_(idKlien + '|' + pid).replace(/[-_]/g, 'X').toUpperCase().slice(0, 16);
  }

  /* Sudah lulus (email atau NIK yang sama) → tidak boleh mengerjakan lagi */
  var lulus = riwayat.filter(function (h) { return h.status === 'Selesai' && bool_(h.lulus); })[0];
  if (lulus) {
    throw galat_('SUDAH_LULUS', 'Kamu sudah lulus kuis ini pada ' + tanggalIndo_(lulus.tanggal_mengerjakan) + ' dengan skor ' + lulus.skor + '. Tidak perlu mengerjakan lagi.', { tanggal: lulus.tanggal_mengerjakan, skor: angka_(lulus.skor, 0) });
  }
  var milik = riwayat.filter(function (h) { return h.id_peserta === pid; });
  /* Permintaan ulang dari klien yang sama, atau percobaan yang masih berjalan → lanjutkan */
  var sama = milik.filter(function (h) { return h.id === idHasil && h.status === 'Berlangsung'; })[0];
  if (sama) return lanjutkan_(sama, d, sesi, maks);
  var jalan = null;
  milik.forEach(function (h) {
    if (h.status !== 'Berlangsung') return;
    var b = angka_(h.batas_ms, 0);
    if (!b || Date.now() < b) { if (!jalan) jalan = h; }
    else { h.status = 'Kedaluwarsa'; ubahLangsung_('Hasil', h); }
  });
  if (jalan) return lanjutkan_(jalan, d, sesi, maks);
  if (milik.some(function (h) { return h.id === idHasil; })) idHasil = 'H' + uuid_().toUpperCase();

  var terpakai = milik.length;
  if (terpakai >= maks) throw galat_('JATAH_HABIS', 'Jatah percobaan Anda untuk sesi ini sudah habis (' + maks + 'x). Hubungi admin bila perlu mengulang.');
  var snap = buatSnapshot_(sesi, k);
  if (!snap.length) throw galat_('VALIDATION', 'Belum ada soal aktif untuk sesi ini. Hubungi admin.');
  var menit = angka_(sesi.batas_waktu_menit, 0), batas = menit > 0 ? now.getTime() + menit * 60000 : 0;
  c.put('mulai_' + idHasil, '1', 30);
  tambahLangsung_('HasilDetail', { id: idHasil, soal_json: JSON.stringify(snap), jawaban_json: '' });
  tambahLangsung_('Hasil', {
    id: idHasil, id_peserta: pid, id_sesi: sesi.id, percobaan_ke: terpakai + 1, status: 'Berlangsung',
    tanggal_mengerjakan: fmt_(now, 'yyyy-MM-dd'), jam_mulai: fmt_(now, 'HH:mm:ss'), jam_selesai: '', durasi_detik: '',
    jumlah_soal: snap.length, benar: '', skor: '', nilai_lulus: angka_(k.nilai_lulus, 80), lulus: '',
    nama: d.nama, posisi: d.posisi, status_email: '', mulai_ms: String(now.getTime()), batas_ms: batas ? String(batas) : '',
    email: d.email, nik: d.nik, tempat_lahir: d.tempat_lahir, tanggal_lahir: d.tanggal_lahir
  });
  tandaiBerubah_(['Hasil']);
  return {
    id_hasil: idHasil, kunci: kunciPercobaan_(idHasil), dilanjutkan: false, soal: soalUntukPeserta_(snap),
    batas_ms: batas, server_ms: Date.now(), percobaan_ke: terpakai + 1, maks_percobaan: maks,
    nama: d.nama, nama_sesi: sesi.nama_sesi
  };
}

function pembahasan_(snap, jawab) {
  return snap.map(function (s, i) {
    var j = String(jawab[s.id] || '').toUpperCase();
    var o = {
      no: i + 1, id: s.id, kategori: s.kat, pertanyaan: s.q, opsi: s.o, jawab: j || null,
      kunci: s.k, benar: j === s.k, penjelasan: s.e || ''
    };
    if (s.g) o.gambar = urlGambar_(s.g);
    return o;
  });
}

function ringkasHasil_(h, sesi, k, snap, jawab, maks) {
  var res = {
    id_hasil: h.id, status: h.status, nama: h.nama, nama_sesi: sesi ? sesi.nama_sesi : '',
    tanggal_mengerjakan: h.tanggal_mengerjakan, jam_mulai: h.jam_mulai, jam_selesai: h.jam_selesai,
    durasi_detik: angka_(h.durasi_detik, 0), jumlah_soal: angka_(h.jumlah_soal, 0), benar: angka_(h.benar, 0),
    skor: angka_(h.skor, 0), nilai_lulus: angka_(h.nilai_lulus, 80), lulus: bool_(h.lulus),
    percobaan_ke: angka_(h.percobaan_ke, 1), maks_percobaan: maks,
    sisa_percobaan: bool_(h.lulus) ? 0 : Math.max(0, maks - angka_(h.percobaan_ke, 1)), terkunci_lulus: bool_(h.lulus),
    pesan: bool_(h.lulus) ? k.pesan_lulus : k.pesan_gagal,
    email: h.email || '', email_aktif: bool_(k.email_aktif)
  };
  if (bool_(k.tampilkan_pembahasan) && snap) res.pembahasan = pembahasan_(snap, jawab || {});
  return res;
}

/* Kirim jawaban — TANPA lock: hanya mengubah baris percobaan milik peserta ini + menambah antrean email. Idempoten. */
function kuisKirim_(ctx, p) {
  var id = teks_(p.id_hasil, 40);
  if (!id || !samaAman_(kunciPercobaan_(id), String(p.kunci || ''))) throw galat_('FORBIDDEN', 'Percobaan kuis tidak valid.');
  var h = LT.ambil('Hasil', id);
  if (!h) throw galat_('NOT_FOUND', 'Percobaan kuis tidak ditemukan.');
  if (h.dihapus) throw galat_('NOT_FOUND', 'Percobaan ini sudah dihapus oleh admin. Silakan mulai kuis lagi.');
  var k = konfig_(), sesi = DB.get('SesiKuis', h.id_sesi), maks = angka_(k.maks_percobaan, 3);
  if (!h.email) { var ps = DB.get('Peserta', h.id_peserta); if (ps) h.email = ps.email; } // percobaan versi lama
  var det = LT.ambil('HasilDetail', id);
  if (!det) throw galat_('NOT_FOUND', 'Rincian soal percobaan ini tidak ditemukan.');
  var snap = JSON.parse(det.soal_json || '[]');

  /* Idempoten: kirim ulang setelah koneksi putus → kembalikan hasil yang sama */
  if (h.status === 'Selesai') return ringkasHasil_(h, sesi, k, snap, det.jawaban_json ? JSON.parse(det.jawaban_json) : {}, maks);
  if (h.status !== 'Berlangsung') throw galat_('VALIDATION', 'Percobaan ini sudah ditutup (' + h.status + ').');
  if (!sesi || sesi.status !== 'Aktif') throw galat_('SESI_NONAKTIF', 'Sesi kuis sudah dinonaktifkan admin. Jawaban tidak dapat dikirim.');

  var now = Date.now(), batas = angka_(h.batas_ms, 0), mulai = angka_(h.mulai_ms, now);
  if (batas && now > batas + BATAS.toleransiKirimMs) {
    h.status = 'Kedaluwarsa'; h.jam_selesai = fmt_(new Date(now), 'HH:mm:ss');
    ubahLangsung_('Hasil', h);
    tandaiBerubah_(['Hasil']);
    return { id_hasil: id, status: 'Kedaluwarsa', pesan: 'Waktu pengerjaan sudah habis sehingga jawaban tidak dapat dinilai.', sisa_percobaan: Math.max(0, maks - angka_(h.percobaan_ke, 1)) };
  }
  var jawabMasuk = p.jawaban || {}, jawab = {};
  snap.forEach(function (s) { var j = String(jawabMasuk[s.id] || '').toUpperCase(); if (/^[ABCD]$/.test(j)) jawab[s.id] = j; });
  var benar = snap.filter(function (s) { return jawab[s.id] === s.k; }).length;
  h.soal_ids = snap.map(function (s) { return s.id; }).join(',');
  h.salah_ids = snap.filter(function (s) { return jawab[s.id] !== s.k; }).map(function (s) { return s.id; }).join(',');
  var skor = snap.length ? Math.round(benar / snap.length * 100) : 0, nilaiLulus = angka_(h.nilai_lulus, angka_(k.nilai_lulus, 80));
  var lulus = skor >= nilaiLulus, akhir = batas ? Math.min(now, batas) : now;
  h.status = 'Selesai'; h.jam_selesai = fmt_(new Date(now), 'HH:mm:ss');
  h.durasi_detik = Math.max(1, Math.round((akhir - mulai) / 1000)); h.benar = benar; h.skor = skor; h.lulus = lulus;
  var kirimEmail = bool_(k.email_aktif) && validEmail_(h.email);
  h.status_email = kirimEmail ? 'Antri' : 'Tidak dikirim';
  det.jawaban_json = JSON.stringify(jawab);
  ubahLangsung_('HasilDetail', det);
  ubahLangsung_('Hasil', h);
  if (kirimEmail) {
    tambahLangsung_('AntreanEmail', { id: 'E' + uuid_(), id_hasil: id, email: h.email, status: 'Antri', percobaan_kirim: 0, error: '', dibuat_pada: sekarangIso_(), diproses_pada: '' });
    _NQ++;
  }
  tandaiBerubah_(['Hasil']);
  return ringkasHasil_(h, sesi, k, snap, jawab, maks);
}
