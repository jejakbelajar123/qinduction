/* Config.gs — Struktur tabel, peran, menu, dan pengaturan bawaan QInduction.
 * Semua nilai di sini bukan rahasia. Rahasia (secret sesi, hash sandi, ID spreadsheet)
 * hanya ada di Script Properties (lihat Keamanan.gs & Setup.gs). */

var APP_NAMA = 'QInduction';
var APP_VERSION = '1.5.0';

/* Mode tabel:
 *  - 'memori' : seluruh tab dimuat ke memori + cache berversi (cepat dibaca, untuk tabel kecil-sedang)
 *  - 'log'    : hanya ditambah/diubah per baris (TextFinder), tidak dimuat utuh saat peserta menulis
 * Kolom pertama selalu kunci unik baris.
 * 'teks' = kolom yang diformat teks (@) agar NIK, tanggal, jam, token tidak diubah Google Sheets. */
var TAB = {
  Konfigurasi: { mode: 'memori', kolom: ['kunci', 'nilai', 'keterangan'], teks: ['kunci', 'nilai'] },
  Soal: {
    mode: 'memori',
    kolom: ['id', 'kategori', 'kesulitan', 'pertanyaan', 'opsi_a', 'opsi_b', 'opsi_c', 'opsi_d', 'kunci', 'penjelasan', 'aktif', 'urutan', 'dibuat_oleh', 'diubah_pada', 'gambar'],
    teks: ['id', 'kunci', 'diubah_pada', 'gambar']
  },
  SesiKuis: {
    mode: 'memori',
    kolom: ['id', 'nama_sesi', 'token_url', 'kategori_soal', 'jumlah_soal', 'mode_soal', 'batas_waktu_menit', 'status', 'catatan', 'dibuat_oleh', 'dibuat_pada', 'dipublikasikan_pada', 'dinonaktifkan_pada'],
    teks: ['id', 'token_url', 'dibuat_pada', 'dipublikasikan_pada', 'dinonaktifkan_pada']
  },
  Peserta: {
    mode: 'memori',
    kolom: ['id', 'nama', 'email', 'posisi', 'nik', 'tempat_lahir', 'tanggal_lahir', 'jumlah_percobaan', 'skor_terbaik', 'status_terakhir', 'persetujuan_data', 'dibuat_pada', 'diubah_pada'],
    teks: ['id', 'nik', 'tanggal_lahir', 'persetujuan_data', 'dibuat_pada', 'diubah_pada']
  },
  Jatah: {
    mode: 'memori',
    kolom: ['id', 'id_peserta', 'id_sesi', 'terpakai', 'hasil_aktif', 'direset_pada', 'direset_oleh', 'lulus_pada', 'id_hasil_lulus', 'direset_ms'],
    teks: ['id', 'id_peserta', 'id_sesi', 'hasil_aktif', 'direset_pada', 'lulus_pada', 'id_hasil_lulus']
  },
  Hasil: {
    mode: 'log',
    kolom: ['id', 'id_peserta', 'id_sesi', 'percobaan_ke', 'status', 'tanggal_mengerjakan', 'jam_mulai', 'jam_selesai', 'durasi_detik', 'jumlah_soal', 'benar', 'skor', 'nilai_lulus', 'lulus', 'nama', 'posisi', 'status_email', 'mulai_ms', 'batas_ms', 'soal_ids', 'salah_ids', 'email', 'nik', 'tempat_lahir', 'tanggal_lahir', 'dihapus'],
    teks: ['id', 'id_peserta', 'id_sesi', 'tanggal_mengerjakan', 'jam_mulai', 'jam_selesai', 'mulai_ms', 'batas_ms', 'soal_ids', 'salah_ids', 'email', 'nik', 'tanggal_lahir', 'dihapus']
  },
  HasilDetail: { mode: 'log', kolom: ['id', 'soal_json', 'jawaban_json'], teks: ['id', 'soal_json', 'jawaban_json'] },
  StatSoal: { mode: 'memori', kolom: ['id', 'id_sesi', 'id_soal', 'dijawab', 'salah'], teks: ['id', 'id_sesi', 'id_soal'] },
  Admin: {
    mode: 'memori',
    kolom: ['id', 'email', 'nama', 'peran', 'aktif', 'dibuat_oleh', 'dibuat_pada', 'login_terakhir', 'username'],
    teks: ['id', 'dibuat_pada', 'login_terakhir', 'username']
  },
  AntreanEmail: {
    mode: 'log',
    kolom: ['id', 'id_hasil', 'email', 'status', 'percobaan_kirim', 'error', 'dibuat_pada', 'diproses_pada'],
    teks: ['id', 'id_hasil', 'dibuat_pada', 'diproses_pada']
  },
  Log: { mode: 'log', kolom: ['id', 'waktu', 'email_admin', 'aksi', 'objek', 'detail'], teks: ['id', 'waktu'] }
};

/* Pengaturan bawaan (sheet Konfigurasi). Kunci baru otomatis ditambahkan saat setup/migrasi. */
var KONFIG_DEFAULT = [
  ['judul_kuis', 'Kuis Induction K3', 'Judul yang tampil di laman peserta'],
  ['nama_perusahaan', 'Nama Perusahaan', 'Nama perusahaan di laman peserta dan email'],
  ['nilai_lulus', '80', 'Skor minimal lulus (0-100)'],
  ['maks_percobaan', '3', 'Maksimal percobaan per peserta di setiap sesi'],
  ['acak_opsi', 'TRUE', 'Acak urutan pilihan jawaban untuk setiap peserta (TRUE/FALSE)'],
  ['tampilkan_pembahasan', 'TRUE', 'Tampilkan pembahasan & koreksi setelah peserta selesai (TRUE/FALSE)'],
  ['email_aktif', 'TRUE', 'Kirim hasil kuis ke email peserta (TRUE/FALSE)'],
  ['subjek_email', 'Hasil Kuis Induction K3 - {nama}', 'Subjek email hasil. {nama} diganti nama peserta'],
  ['nama_pengirim', 'QInduction', 'Nama pengirim email'],
  ['pesan_lulus', 'Selamat, kamu lulus induction K3! Tetap utamakan keselamatan di area kerja.', 'Pesan di layar skor bila lulus'],
  ['pesan_gagal', 'Belum lulus. Pelajari koreksi jawaban di bawah, lalu coba lagi.', 'Pesan di layar skor bila belum lulus'],
  ['default_jumlah_soal', '20', 'Nilai awal jumlah soal saat membuat sesi baru'],
  ['default_batas_menit', '15', 'Nilai awal batas waktu (menit) saat membuat sesi baru, 0 = tanpa batas'],
  ['default_mode_soal', 'acak', 'Nilai awal mode soal saat membuat sesi baru (acak/urut)'],
  ['pemberitahuan_data', 'Data diri Anda (nama, email, posisi, NIK, tempat & tanggal lahir) dikumpulkan hanya untuk pencatatan induction K3, disimpan oleh admin perusahaan, dan tidak dibagikan ke pihak lain sesuai UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi.', 'Teks persetujuan di form identitas peserta']
];

/* Kunci konfigurasi yang boleh dibaca laman peserta (publik) */
var KONFIG_PUBLIK = ['judul_kuis', 'nama_perusahaan', 'nilai_lulus', 'maks_percobaan', 'pemberitahuan_data', 'tampilkan_pembahasan'];

var PERAN = { superadmin: 'Superadmin', admin: 'Admin' };
var SEMUA_ADMIN = ['superadmin', 'admin'];

var MENU = [
  { id: 'dashboard', judul: 'Dashboard', ikon: 'grafik', peran: SEMUA_ADMIN },
  { id: 'sesi', judul: 'Sesi Kuis', ikon: 'qr', peran: SEMUA_ADMIN },
  { id: 'soal', judul: 'Bank Soal', ikon: 'buku', peran: SEMUA_ADMIN },
  { id: 'hasil', judul: 'Hasil Peserta', ikon: 'tabel', peran: SEMUA_ADMIN },
  { id: 'pengaturan', judul: 'Pengaturan', ikon: 'gerigi', peran: SEMUA_ADMIN },
  { id: 'admin', judul: 'Kelola Admin', ikon: 'orang', peran: ['superadmin'] },
  { id: 'log', judul: 'Log Aktivitas', ikon: 'jam', peran: ['superadmin'] }
];

var KESULITAN = ['mudah', 'sedang', 'sulit'];

/* Gambar soal: disimpan di Google Drive (folder dibuat otomatis), dibaca peserta lewat URL thumbnail publik */
var GAMBAR = { tipe: ['image/jpeg', 'image/png', 'image/webp'], maksByte: 2500000, lebar: 1200 };

/* Asisten AI (Gemini) untuk pilihan jawaban salah. Kunci API hanya di Script Properties (GEMINI_API_KEY). */
var AI = {
  model: ['gemini-flash-lite-latest', 'gemini-flash-latest'], // dicoba berurutan; GEMINI_MODEL di Script Properties mendahului
  batasPerAdmin: 40,     // permintaan per admin per 10 menit
  batasWaktuMs: 25000
};
var BATAS = {
  soalPerSesi: 50,        // maksimal soal per sesi (batas ukuran sel Google Sheets untuk snapshot soal)
  batasMenit: 180,        // maksimal batas waktu kuis
  toleransiKirimMs: 120000, // toleransi jaringan setelah waktu habis (2 menit)
  sesiJam: 8,             // masa berlaku token admin
  gagalLogin: 5,          // percobaan login gagal sebelum dikunci
  kunciLoginDetik: 900    // lama penguncian (15 menit)
};
