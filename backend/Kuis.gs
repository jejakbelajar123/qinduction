/* Kuis.gs — Alur peserta (publik): info sesi, mulai (catat waktu server + ambil soal tanpa kunci),
 * kirim jawaban (dinilai di server), pembahasan & koreksi, antrean email hasil. */

function aksiKuis_() {
  return {
    'kuis.info': { publik: true, fn: kuisInfo_ },
    'kuis.mulai': { publik: true, tulis: true, fn: kuisMulai_ },
    'kuis.kirim': { publik: true, tulis: true, fn: kuisKirim_ }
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

/* Peserta (email ATAU NIK yang sama) yang sudah lulus di sesi ini tidak boleh mengerjakan lagi.
 * Kunci dibuka bila admin me-reset jatah peserta tersebut. */
function cekSudahLulus_(sesi, d) {
  var ketemu = null;
  DB.all('Jatah').some(function (j) {
    if (j.id_sesi !== sesi.id || !j.lulus_pada) return false;
    var ps = DB.get('Peserta', j.id_peserta);
    if (ps && (String(ps.email).toLowerCase() === d.email || String(ps.nik) === d.nik)) { ketemu = j; return true; }
    return false;
  });
  if (!ketemu) return;
  var h = ketemu.id_hasil_lulus ? LT.ambil('Hasil', ketemu.id_hasil_lulus) : null;
  var tgl = h ? h.tanggal_mengerjakan : String(ketemu.lulus_pada).slice(0, 10);
  throw galat_('SUDAH_LULUS', 'Kamu sudah lulus kuis ini pada ' + tanggalIndo_(tgl) + (h ? ' dengan skor ' + h.skor : '') + '. Tidak perlu mengerjakan lagi.', { tanggal: tgl, skor: h ? angka_(h.skor, 0) : null });
}

function kuisMulai_(ctx, p) {
  var sesi = sesiDariToken_(p.sesi), k = konfig_();
  if (sesi.status !== 'Aktif') throw galat_('SESI_NONAKTIF', 'Sesi kuis ini sudah tidak aktif.');
  var d = normalIdentitas_(p.identitas), now = new Date(), nowIso = sekarangIso_();
  var pid = 'P' + hashPendek_(d.nik + '|' + d.email).replace(/[-_]/g, 'x').slice(0, 12);
  cekSudahLulus_(sesi, d);
  var ps = DB.get('Peserta', pid);
  var dataPeserta = {
    nama: d.nama, email: d.email, posisi: d.posisi, nik: d.nik, tempat_lahir: d.tempat_lahir,
    tanggal_lahir: d.tanggal_lahir, persetujuan_data: nowIso, diubah_pada: nowIso
  };
  if (ps) DB.update('Peserta', pid, dataPeserta);
  else {
    dataPeserta.id = pid; dataPeserta.jumlah_percobaan = 0; dataPeserta.skor_terbaik = '';
    dataPeserta.status_terakhir = ''; dataPeserta.dibuat_pada = nowIso;
    DB.insert('Peserta', [dataPeserta]);
    ps = dataPeserta;
  }
  var jid = pid + '_' + sesi.id, jt = DB.get('Jatah', jid), maks = angka_(k.maks_percobaan, 3);

  /* Lanjutkan percobaan yang masih berlangsung (mis. HP tertutup / pindah perangkat) */
  if (jt && jt.hasil_aktif) {
    var lama = LT.ambil('Hasil', jt.hasil_aktif);
    var batasLama = lama ? angka_(lama.batas_ms, 0) : 0;
    if (lama && lama.status === 'Berlangsung' && (!batasLama || Date.now() < batasLama)) {
      var det = LT.ambil('HasilDetail', lama.id), snapLama = det ? JSON.parse(det.soal_json || '[]') : [];
      return {
        id_hasil: lama.id, kunci: kunciPercobaan_(lama.id), dilanjutkan: true, soal: soalUntukPeserta_(snapLama),
        batas_ms: batasLama, server_ms: Date.now(), percobaan_ke: angka_(lama.percobaan_ke, 1), maks_percobaan: maks,
        nama: d.nama, nama_sesi: sesi.nama_sesi
      };
    }
    if (lama && lama.status === 'Berlangsung') {
      lama.status = 'Kedaluwarsa';
      LT.ubah('Hasil', lama);
    }
  }
  var terpakai = jt ? angka_(jt.terpakai, 0) : 0;
  if (terpakai >= maks) {
    throw galat_('JATAH_HABIS', 'Jatah percobaan Anda untuk sesi ini sudah habis (' + maks + 'x). Hubungi admin bila perlu mengulang.');
  }
  var snap = buatSnapshot_(sesi, k);
  if (!snap.length) throw galat_('VALIDATION', 'Belum ada soal aktif untuk sesi ini. Hubungi admin.');
  var idHasil = 'H' + uuid_().toUpperCase(), menit = angka_(sesi.batas_waktu_menit, 0);
  var batas = menit > 0 ? now.getTime() + menit * 60000 : 0;
  LT.tambah('Hasil', {
    id: idHasil, id_peserta: pid, id_sesi: sesi.id, percobaan_ke: terpakai + 1, status: 'Berlangsung',
    tanggal_mengerjakan: fmt_(now, 'yyyy-MM-dd'), jam_mulai: fmt_(now, 'HH:mm:ss'), jam_selesai: '', durasi_detik: '',
    jumlah_soal: snap.length, benar: '', skor: '', nilai_lulus: angka_(k.nilai_lulus, 80), lulus: '',
    nama: d.nama, posisi: d.posisi, status_email: '', mulai_ms: String(now.getTime()), batas_ms: batas ? String(batas) : ''
  });
  LT.tambah('HasilDetail', { id: idHasil, soal_json: JSON.stringify(snap), jawaban_json: '' });
  if (jt) DB.update('Jatah', jid, { terpakai: terpakai + 1, hasil_aktif: idHasil });
  else DB.insert('Jatah', [{ id: jid, id_peserta: pid, id_sesi: sesi.id, terpakai: 1, hasil_aktif: idHasil, direset_pada: '', direset_oleh: '' }]);
  DB.update('Peserta', pid, { jumlah_percobaan: angka_(ps.jumlah_percobaan, 0) + 1 });
  return {
    id_hasil: idHasil, kunci: kunciPercobaan_(idHasil), dilanjutkan: false, soal: soalUntukPeserta_(snap),
    batas_ms: batas, server_ms: Date.now(), percobaan_ke: terpakai + 1, maks_percobaan: maks,
    nama: d.nama, nama_sesi: sesi.nama_sesi
  };
}

/* Susun pembahasan: untuk setiap soal, jawaban peserta, jawaban benar, dan penjelasan */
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

function ringkasHasil_(h, peserta, sesi, k, snap, jawab, maks, jt) {
  var res = {
    id_hasil: h.id, status: h.status, nama: h.nama, nama_sesi: sesi ? sesi.nama_sesi : '',
    tanggal_mengerjakan: h.tanggal_mengerjakan, jam_mulai: h.jam_mulai, jam_selesai: h.jam_selesai,
    durasi_detik: angka_(h.durasi_detik, 0), jumlah_soal: angka_(h.jumlah_soal, 0), benar: angka_(h.benar, 0),
    skor: angka_(h.skor, 0), nilai_lulus: angka_(h.nilai_lulus, 80), lulus: bool_(h.lulus),
    percobaan_ke: angka_(h.percobaan_ke, 1), maks_percobaan: maks,
    sisa_percobaan: bool_(h.lulus) ? 0 : Math.max(0, maks - (jt ? angka_(jt.terpakai, 0) : 0)), terkunci_lulus: bool_(h.lulus),
    pesan: bool_(h.lulus) ? k.pesan_lulus : k.pesan_gagal,
    email: peserta ? peserta.email : '', email_aktif: bool_(k.email_aktif)
  };
  if (bool_(k.tampilkan_pembahasan) && snap) res.pembahasan = pembahasan_(snap, jawab || {});
  return res;
}

function kuisKirim_(ctx, p) {
  var id = teks_(p.id_hasil, 40);
  if (!id || !samaAman_(kunciPercobaan_(id), String(p.kunci || ''))) throw galat_('FORBIDDEN', 'Percobaan kuis tidak valid.');
  var h = LT.ambil('Hasil', id);
  if (!h) throw galat_('NOT_FOUND', 'Percobaan kuis tidak ditemukan.');
  var k = konfig_(), sesi = DB.get('SesiKuis', h.id_sesi), peserta = DB.get('Peserta', h.id_peserta);
  var maks = angka_(k.maks_percobaan, 3), jid = h.id_peserta + '_' + h.id_sesi, jt = DB.get('Jatah', jid);
  var det = LT.ambil('HasilDetail', id);
  if (!det) throw galat_('NOT_FOUND', 'Rincian soal percobaan ini tidak ditemukan.');
  var snap = JSON.parse(det.soal_json || '[]');

  /* Idempoten: kirim ulang setelah koneksi putus → kembalikan hasil yang sama */
  if (h.status === 'Selesai') return ringkasHasil_(h, peserta, sesi, k, snap, det && det.jawaban_json ? JSON.parse(det.jawaban_json) : {}, maks, jt);
  if (h.status !== 'Berlangsung') throw galat_('VALIDATION', 'Percobaan ini sudah ditutup (' + h.status + ').');
  if (!sesi || sesi.status !== 'Aktif') throw galat_('SESI_NONAKTIF', 'Sesi kuis sudah dinonaktifkan admin. Jawaban tidak dapat dikirim.');

  var now = Date.now(), batas = angka_(h.batas_ms, 0), mulai = angka_(h.mulai_ms, now);
  if (batas && now > batas + BATAS.toleransiKirimMs) {
    h.status = 'Kedaluwarsa'; h.jam_selesai = fmt_(new Date(now), 'HH:mm:ss');
    LT.ubah('Hasil', h);
    if (jt && jt.hasil_aktif === id) DB.update('Jatah', jid, { hasil_aktif: '' });
    return { id_hasil: id, status: 'Kedaluwarsa', pesan: 'Waktu pengerjaan sudah habis sehingga jawaban tidak dapat dinilai.', sisa_percobaan: Math.max(0, maks - (jt ? angka_(jt.terpakai, 0) : 0)) };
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
  var kirimEmail = bool_(k.email_aktif) && peserta && validEmail_(peserta.email);
  h.status_email = kirimEmail ? 'Antri' : 'Tidak dikirim';
  LT.ubah('Hasil', h);
  det.jawaban_json = JSON.stringify(jawab);
  LT.ubah('HasilDetail', det);
  if (jt) {
    var patch = {};
    if (jt.hasil_aktif === id) patch.hasil_aktif = '';
    if (lulus && !jt.lulus_pada) { patch.lulus_pada = sekarangIso_(); patch.id_hasil_lulus = id; }
    if (Object.keys(patch).length) DB.update('Jatah', jid, patch);
  }
  if (peserta) {
    var terbaik = Math.max(angka_(peserta.skor_terbaik, 0), skor);
    DB.update('Peserta', peserta.id, { skor_terbaik: terbaik, status_terakhir: lulus ? 'Lulus' : 'Belum Lulus' });
  }
  /* Statistik soal kini dihitung dari kolom soal_ids & salah_ids hasil akhir (Laporan.gs); tab StatSoal tidak lagi ditulis */
  if (kirimEmail) {
    LT.tambah('AntreanEmail', { id: 'E' + uuid_(), id_hasil: id, email: peserta.email, status: 'Antri', percobaan_kirim: 0, error: '', dibuat_pada: sekarangIso_(), diproses_pada: '' });
    _NQ++;
  }
  return ringkasHasil_(h, peserta, sesi, k, snap, jawab, maks, jt);
}
