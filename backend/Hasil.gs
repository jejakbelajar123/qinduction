/* Hasil.gs — Hasil peserta untuk admin: daftar ber-filter, detail + pembahasan, reset jatah, kirim ulang email. */

function aksiHasil_() {
  return {
    'hasil.list': { peran: SEMUA_ADMIN, fn: hasilList_ },
    'hasil.detail': { peran: SEMUA_ADMIN, fn: hasilDetail_ },
    'peserta.resetJatah': { peran: SEMUA_ADMIN, tulis: true, fn: pesertaResetJatah_ },
    'hasil.kirimUlang': { peran: SEMUA_ADMIN, tulis: true, fn: hasilKirimUlang_ }
  };
}

/* Rentang tanggal default: 30 hari terakhir */
function rentang_(p) {
  var sampai = /^\d{4}-\d{2}-\d{2}$/.test(p.sampai || '') ? p.sampai : fmt_(new Date(), 'yyyy-MM-dd');
  var dari = /^\d{4}-\d{2}-\d{2}$/.test(p.dari || '') ? p.dari : fmt_(new Date(Date.now() - 29 * 864e5), 'yyyy-MM-dd');
  return { dari: dari, sampai: sampai };
}

function hasilList_(ctx, p) {
  var r = rentang_(p), idSesi = teks_(p.id_sesi, 20);
  var sesiNama = {}, jatah = {};
  DB.all('SesiKuis').forEach(function (s) { sesiNama[s.id] = s.nama_sesi; });
  DB.all('Jatah').forEach(function (j) { jatah[j.id] = j; });
  var rows = DB.all('Hasil').filter(function (h) {
    var t = String(h.tanggal_mengerjakan);
    return t >= r.dari && t <= r.sampai && (!idSesi || h.id_sesi === idSesi);
  }).map(function (h) {
    var ps = DB.get('Peserta', h.id_peserta) || {}, jt = jatah[h.id_peserta + '_' + h.id_sesi];
    return {
      id: h.id, id_peserta: h.id_peserta, id_sesi: h.id_sesi, nama_sesi: sesiNama[h.id_sesi] || '(sesi dihapus)',
      nama: ps.nama || h.nama, email: ps.email || '', posisi: ps.posisi || h.posisi, nik: nikUntuk_(ctx, ps.nik),
      tempat_lahir: ps.tempat_lahir || '', tanggal_lahir: ps.tanggal_lahir || '',
      tanggal: h.tanggal_mengerjakan, jam_mulai: h.jam_mulai, jam_selesai: h.jam_selesai,
      durasi_detik: angka_(h.durasi_detik, 0), percobaan_ke: angka_(h.percobaan_ke, 1), status: h.status,
      jumlah_soal: angka_(h.jumlah_soal, 0), benar: h.benar === '' ? null : angka_(h.benar, 0),
      skor: h.skor === '' ? null : angka_(h.skor, 0), lulus: bool_(h.lulus), status_email: h.status_email,
      terpakai: jt ? angka_(jt.terpakai, 0) : 0
    };
  }).sort(function (a, b) { return (b.tanggal + b.jam_mulai).localeCompare(a.tanggal + a.jam_mulai); });
  return { dari: r.dari, sampai: r.sampai, baris: rows, maks_percobaan: angka_(konfig_().maks_percobaan, 3) };
}

function hasilDetail_(ctx, p) {
  var h = LT.ambil('Hasil', teks_(p.id, 40));
  if (!h) throw galat_('NOT_FOUND', 'Hasil tidak ditemukan.');
  var ps = DB.get('Peserta', h.id_peserta) || {}, sesi = DB.get('SesiKuis', h.id_sesi) || {};
  var det = LT.ambil('HasilDetail', h.id) || {}, snap = JSON.parse(det.soal_json || '[]'), jawab = JSON.parse(det.jawaban_json || '{}');
  var jt = DB.get('Jatah', h.id_peserta + '_' + h.id_sesi);
  return {
    hasil: {
      id: h.id, status: h.status, tanggal: h.tanggal_mengerjakan, jam_mulai: h.jam_mulai, jam_selesai: h.jam_selesai,
      durasi_detik: angka_(h.durasi_detik, 0), percobaan_ke: angka_(h.percobaan_ke, 1), jumlah_soal: angka_(h.jumlah_soal, 0),
      benar: angka_(h.benar, 0), skor: angka_(h.skor, 0), nilai_lulus: angka_(h.nilai_lulus, 80), lulus: bool_(h.lulus),
      status_email: h.status_email, nama_sesi: sesi.nama_sesi || '', id_sesi: h.id_sesi
    },
    peserta: {
      id: ps.id, nama: ps.nama, email: ps.email, posisi: ps.posisi, nik: nikUntuk_(ctx, ps.nik),
      tempat_lahir: ps.tempat_lahir, tanggal_lahir: ps.tanggal_lahir, skor_terbaik: ps.skor_terbaik,
      terpakai: jt ? angka_(jt.terpakai, 0) : 0
    },
    pembahasan: h.status === 'Selesai' ? pembahasan_(snap, jawab) : []
  };
}

function pesertaResetJatah_(ctx, p) {
  var jid = teks_(p.id_peserta, 30) + '_' + teks_(p.id_sesi, 20), jt = DB.get('Jatah', jid);
  if (!jt) throw galat_('NOT_FOUND', 'Peserta belum pernah mengerjakan sesi ini.');
  DB.update('Jatah', jid, { terpakai: 0, hasil_aktif: '', direset_pada: sekarangIso_(), direset_oleh: ctx.user.e });
  catatLog_(ctx, 'reset_jatah', jid, '');
  return { id: jid };
}

function hasilKirimUlang_(ctx, p) {
  var h = LT.ambil('Hasil', teks_(p.id, 40));
  if (!h || h.status !== 'Selesai') throw galat_('VALIDATION', 'Hanya hasil yang sudah selesai yang bisa dikirim.');
  var ps = DB.get('Peserta', h.id_peserta);
  if (!ps || !validEmail_(ps.email)) throw galat_('VALIDATION', 'Email peserta tidak valid.');
  LT.tambah('AntreanEmail', { id: 'E' + uuid_(), id_hasil: h.id, email: ps.email, status: 'Antri', percobaan_kirim: 0, error: '', dibuat_pada: sekarangIso_(), diproses_pada: '' });
  h.status_email = 'Antri';
  LT.ubah('Hasil', h);
  catatLog_(ctx, 'kirim_ulang_email', h.id, ps.email);
  _NQ++;
  return { id: h.id };
}
