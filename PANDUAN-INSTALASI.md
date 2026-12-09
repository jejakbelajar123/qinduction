# Panduan Instalasi QInduction v1.5.0

QInduction adalah aplikasi kuis induction K3. Peserta mengerjakan kuis dari HP lewat tautan atau kode QR, admin mengelola bank soal, sesi, dan hasil dari portal admin. Backend berjalan di Google Apps Script dengan Google Sheets sebagai database, dan frontend berupa situs statis di GitHub Pages.

Versi interaktif panduan ini (dengan tombol salin nama & isi tiap berkas backend) tersedia sebagai halaman Artifact terpisah.

## Isi paket

```text
qinduction/
├── backend/            18 berkas untuk Google Apps Script (jangan diunggah ke GitHub)
├── frontend/           situs statis untuk GitHub Pages
│   ├── index.html      laman peserta (kuis)
│   ├── admin.html      portal admin
│   ├── css/  js/  fonts/  img/
│   ├── manifest.webmanifest
│   └── sw.js           service worker (cache aset statis saja)
├── data/bank_soal_k3.csv   200 soal K3 awal (cadangan; sudah otomatis masuk saat setup)
├── alat-uji/           simulator GAS + uji otomatis (untuk pengembang)
├── PANDUAN-INSTALASI.md
└── README.md
```

## A. Backend (Google Apps Script)

1. Masuk ke akun Google yang akan menjadi pemilik aplikasi, lalu buka <https://script.google.com/home/projects/create>. Ganti nama proyek menjadi **QInduction Backend**.
2. **Setelan proyek** (ikon roda gigi) → centang **Tampilkan file manifes "appsscript.json" di editor**.
3. Tempel berkas dari folder `backend/` dengan urutan berikut. `appsscript.json` sudah ada (ganti isinya), dan `Kode.gs` bawaan diganti namanya menjadi `Config.gs`.

   | No | Berkas | Isi |
   |---|---|---|
   | 1 | appsscript.json | Zona waktu WIB, izin akses, setelan Web App |
   | 2 | Config.gs | Struktur tabel, peran, menu, pengaturan bawaan |
   | 3 | Core.gs | Pintu masuk API, hak akses, batch |
   | 4 | Db.gs | Mesin data Sheets + cache |
   | 5 | Keamanan.gs | Hash sandi, token login, penyamaran NIK |
   | 6 | Auth.gs | Login admin, penguncian, ganti sandi |
   | 7 | Pengaturan.gs | Menu Pengaturan |
   | 8 | Soal.gs | Bank soal |
   | 9 | Sesi.gs | Sesi kuis & publikasi |
   | 10 | Kuis.gs | Alur peserta & penilaian |
   | 11 | Hasil.gs | Hasil peserta |
   | 12 | Laporan.gs | Data dashboard |
   | 13 | Admin.gs | Kelola admin & log |
   | 14 | Email.gs | Antrean email hasil |
   | 15 | Migrasi.gs | Pembaruan skema & migrasi data |
   | 16 | Setup.gs | Setup, reset sandi, pemicu |
   | 17 | SeedSoal.gs | 200 soal K3 awal |
   | 18 | Ai.gs | Asisten pilihan jawaban salah (Gemini) |

4. Pilih fungsi **setupAppEnvironment** (berkas `Setup.gs`) → **Jalankan** → izinkan akses (Sheets, kirim email, pemicu, Google Drive untuk gambar soal, dan akses internet untuk Gemini). Fungsi ini membuat spreadsheet `Database QInduction` (11 tab), memasukkan 200 soal, membuat akun superadmin, menyimpan rahasia di Script Properties, dan memasang pemicu email tiap 5 menit.
5. **Catat username dan sandi superadmin** dari Log eksekusi (username awal: `superadmin`). Sandi hanya tampil sekali.
6. **Deploy → Deployment baru → Aplikasi web**: Jalankan sebagai **Saya**, akses **Siapa saja**. Salin URL yang berakhiran `/exec`.
7. Buka URL itu di browser. Berhasil bila tampil teks yang diawali `{"ok":true`.

## B. Frontend (GitHub Pages)

1. Buka `frontend/js/config.js` dengan Notepad, ganti `XXXX` dengan URL `/exec` lengkap:

   ```js
   window.CONFIG = { GAS_API_URL: 'https://script.google.com/macros/s/AKfycb…/exec' };
   ```

2. Buat repository **Public** di <https://github.com/new> (tanpa README).
3. Buka terminal di folder `frontend/`, lalu jalankan satu per satu:

   ```bash
   git init
   git add .
   git commit -m "QInduction v1.0.0"
   git branch -M main
   git remote add origin https://github.com/USERNAME/qinduction.git
   git push -u origin main
   ```

   Bila diminta password, pakai Personal Access Token (centang **repo**) dari <https://github.com/settings/tokens>, bukan password akun.
4. Di repository: **Settings → Pages → Deploy from a branch → main / (root) → Save**. Tunggu 1–2 menit.
5. Alamat situs: `https://USERNAME.github.io/qinduction/` (peserta) dan `https://USERNAME.github.io/qinduction/admin.html` (admin).

Jangan unggah lewat tombol "Upload files" di web GitHub, karena struktur folder `css/` dan `js/` bisa hilang.

## C. Setelan awal (portal admin)

1. Masuk ke `…/admin.html` dengan username & sandi superadmin, lalu ganti sandi lewat tombol **Akun**.
2. **Pengaturan**: isi nama perusahaan, judul kuis, nilai lulus, maksimal percobaan, opsi email.
3. **Bank Soal**: tinjau 200 soal awal. Matikan saklar soal yang tidak dipakai, atau satu kategori sekaligus di **Aktif per kategori**. Soal awal disusun dari pengetahuan umum K3 dan sebaiknya divalidasi ahli K3 perusahaan.
4. **Sesi Kuis → Sesi baru**: nama, kategori, jumlah soal, urutan (acak/urut), batas waktu → **Simpan & publikasikan** → **Unduh QR (PNG)**.
5. Uji sebagai peserta: pindai QR, isi data diri, kerjakan, cek email dan menu **Hasil Peserta**.
6. (Opsional) **Kelola Admin → Tambah admin**.
7. (Opsional, disarankan) **Pengaturan → Asisten AI**: buat kunci API gratis di <https://aistudio.google.com/apikey>, tempel, lalu **Simpan & uji kunci**. Tanpa kunci, pilihan salah diambil dari bank soal.

Buka portal admin dari alamat GitHub Pages, bukan dari berkas di laptop. Tautan & QR sesi dibuat dari alamat situs yang sedang dibuka.

## Cara kerja fitur utama

| Fitur | Cara kerja |
|---|---|
| Sesi kuis | Setiap sesi punya tautan `…/?sesi=KODE` dan QR sendiri. Berlaku sampai admin menonaktifkan sesi; bisa diaktifkan lagi dengan tautan yang sama. Beberapa sesi boleh aktif bersamaan. |
| Batas waktu | Diatur per sesi (0 = tanpa batas). Hitung mundur dimulai saat peserta menekan **Mulai kuis**; waktu mulai dicatat server. Saat habis, jawaban dikirim otomatis (toleransi jaringan 2 menit). |
| Penilaian | Dilakukan di server. Kunci jawaban tidak pernah dikirim ke HP peserta sebelum kuis selesai. Urutan pilihan bisa diacak per peserta. |
| Koreksi | Setelah selesai, soal yang salah menampilkan jawaban peserta (merah), jawaban benar (hijau), dan penjelasan. Koreksi yang sama ikut di email hasil. |
| Percobaan | Dihitung per peserta (NIK atau email yang sama) per sesi, dari baris `Hasil` sejak reset jatah terakhir. Kuis yang terputus bisa dilanjutkan selama waktu masih ada. |
| Sudah lulus | Peserta yang lulus (email **atau** NIK yang sama) tidak bisa mengerjakan sesi itu lagi. Admin bisa membuka kuncinya lewat **Reset jatah** di detail hasil. |
| Hasil terakhir | Tabel hasil, dashboard, Excel, dan PDF memakai percobaan terakhir tiap peserta per sesi. Percobaan sebelumnya tetap tersimpan dan terlihat di **Riwayat** pada detail hasil. |
| Tambah soal | Admin mengisi pertanyaan, kategori, tingkat kesulitan, dan jawaban benar. Tiga pilihan salah dibuat otomatis oleh Gemini (bisa diubah). Posisi jawaban benar diacak. |
| Gambar soal | Diunggah dari form soal, dikecilkan otomatis, disimpan di folder Google Drive `QInduction - Gambar Soal` (bisa dilihat siapa saja yang punya tautan), tampil di kuis, koreksi, dan email hasil. |
| Patokan soal (akun demo) | Superadmin: **Bank Soal → Patokan soal**. Patokan = salinan cadangan bank soal + daftar kategori. Tampil ringkasan perbedaan (soal diubah/dihapus/baru). **Kembalikan ke patokan** membatalkan semua perubahan admin kapan saja; **Jadikan patokan** menyimpan bank soal saat ini sebagai patokan baru. Cocok untuk membagikan akun admin demo. Hasil peserta dan sesi tidak ikut berubah. |
| Login & username | Admin masuk dengan **username + sandi** (bukan email). Username dibuat superadmin saat menambah admin. Ganti username lewat **Akun** (sendiri) atau **Kelola Admin → Ganti username** (superadmin): tautan konfirmasi dikirim ke email admin tersebut, dan username baru berlaku setelah tautan dibuka (24 jam). Sampai itu, username lama tetap berlaku. |
| Ganti email admin | Email dipakai untuk konfirmasi ganti username. Ganti email lewat **Akun** atau **Kelola Admin**; email baru berlaku setelah tautan konfirmasi di email baru dibuka. |
| Waktu pengerjaan | Tanggal (`yyyy-MM-dd`), jam mulai, jam selesai (WIB), dan durasi tersimpan di tab `Hasil`. Ekspor Excel/PDF menampilkan tanggal dalam format DD-MM-YYYY. |
| Laporan | Dashboard (tren, sebaran skor, kelulusan per posisi, soal paling sering salah, penguasaan per kategori), tabel hasil ber-filter, unduh Excel (.xlsx) dan PDF. |
| Peran | Superadmin: semua menu, NIK lengkap, kelola admin, log, migrasi. Admin: dashboard, sesi, soal, hasil (NIK tersamar), pengaturan. |

## Keamanan & data pribadi

- Rahasia (secret sesi, hash sandi admin, ID spreadsheet, kunci API Gemini) hanya disimpan di **Script Properties**, tidak di kode, tidak di Sheets, tidak di frontend. `js/config.js` hanya berisi URL `/exec`.
- Sandi admin di-hash (HMAC-SHA256 iteratif + salt). Login dikunci 15 menit setelah 5 kali gagal.
- Token login ditandatangani HMAC, berlaku 8 jam, diperbarui otomatis saat aktif, dan dicabut saat sandi diganti atau admin dinonaktifkan.
- Isian yang diawali `=`, `+`, `-`, `@` disimpan sebagai teks (anti formula injection).
- Form peserta memuat pemberitahuan dan persetujuan pemrosesan data pribadi (UU No. 27/2022). Tetapkan sendiri masa simpan data dan siapa yang boleh menghapusnya.

## Batas kuota Google & cara menyikapinya

| Batas | Nilai | Dampak di QInduction |
|---|---|---|
| Email MailApp | ±100/hari (Gmail), ±1.500/hari (Workspace) | Email di atas kuota tetap di antrean dan dikirim esok hari. Status terlihat di menu Hasil. |
| Waktu pemicu | ±90 menit/hari (Gmail) | Pemicu berjalan tiap 5 menit dan biasanya selesai dalam 1–3 detik. |
| Cache per nilai | 100 KB (dipecah otomatis hingga ±2,7 MB per tab) | Tab `Hasil` nyaman sampai ±10.000 percobaan. Di atas itu, arsipkan baris lama ke spreadsheet lain. |
| Eksekusi bersamaan | ±30 permintaan sekaligus per skrip | Permintaan ke-31 dst. ditolak Google sesaat; HP peserta mengulang otomatis dengan jeda acak, sehingga 200 peserta tetap terlayani dalam beberapa detik. |
| Edit langsung di Sheets | Terlihat ≤ 1 jam | Jalankan `bersihkanCache` agar langsung terlihat. Sebaiknya ubah data lewat portal admin. |

## Fungsi yang bisa dijalankan dari editor Apps Script

| Fungsi | Kegunaan |
|---|---|
| `setupAppEnvironment` | Setup awal; aman diulang (tidak menimpa data, sandi, atau rahasia). |
| `resetSandiSuperadmin` | Membuat sandi baru superadmin (tampil di log) dan membuka kunci login. |
| `bersihkanCache` | Menampilkan perubahan yang diketik langsung di Google Sheets. |
| `migrasiSkema` | Setelah memperbarui kode: menambah tab/kolom baru tanpa menghapus data. |
| `pasangPemicu` | Memasang ulang pemicu email tiap 5 menit. |
| `rotasiSecretSesi` | Mengeluarkan semua admin dari semua perangkat (darurat). |

## Memperbarui ke versi baru

1. Tempel ulang berkas backend yang berubah, jalankan `setupAppEnvironment` (aman diulang: menambah kolom baru dan merapikan data lama), lalu **Deploy → Kelola deployment → ikon pensil → Versi baru → Deploy** (URL `/exec` tetap sama).
2. Frontend: ganti berkas, naikkan angka `?v=` di `index.html`/`admin.html` dan `VERSI` di `sw.js`, lalu `git add .` → `git commit -m "…"` → `git push`.
3. Memindahkan data dari spreadsheet QInduction lama: **Pengaturan → Migrasi data** (superadmin). Pindai dulu (tidak menulis apa pun), lalu Jalankan. Spreadsheet lama hanya dibaca dan migrasi aman diulang.

## Catatan rilis v1.5.0

- **Hasil Peserta** kini bisa dikelola:
  - **Ubah data peserta** (detail hasil → Ubah data peserta): perbaiki nama, email, posisi, NIK, tempat/tanggal lahir. Berlaku untuk semua hasil peserta itu. Admin biasa melihat NIK tersamar; kosongkan kolom NIK bila tidak diubah.
  - **Hapus hasil**: dari detail, atau centang beberapa baris di daftar lalu **Hapus hasil**. Pilih hapus semua percobaan peserta di sesi itu atau hanya percobaan tersebut. Percobaan yang dihapus tidak lagi dihitung sebagai jatah (peserta bisa mengerjakan lagi).
  - **Pulihkan** (khusus superadmin): filter status **Terhapus**, centang, lalu **Pulihkan**. Hasil yang dihapus tetap tersimpan di Sheets (kolom `dihapus` terisi) sehingga tidak ada data yang hilang permanen.
- Jalankan `setupAppEnvironment` sekali setelah memperbarui (menambah kolom `dihapus` di tab Hasil).

## Catatan rilis v1.4.1 (hanya frontend)

- Setiap lembar/form (tambah soal, sesi, kategori, akun, dll.) punya tombol **X** di pojok kanan atas. Di HP, tombol **kembali** juga menutup form, bukan keluar dari halaman.
- Simpan soal dan simpan sesi terasa instan: form langsung tertutup dan penyimpanan berjalan di latar. Bila server menolak, form muncul lagi lengkap dengan pesan galatnya.
- Data portal admin disimpan di perangkat (dihapus saat keluar), sehingga membuka ulang portal langsung tampil tanpa menunggu server.
- Tulisan "Apps Script" dihapus dari halaman masuk.

## Catatan rilis v1.4.0

- Fitur **Patokan soal** (khusus superadmin) di Bank Soal: kembalikan bank soal dan daftar kategori ke patokan kapan saja, misalnya setelah akun admin demo mengubah-ubah soal.
- Patokan pertama dibuat otomatis saat `setupAppEnvironment` dari bank soal yang ada. Salinannya disimpan di tab tersembunyi `SoalPatokan`.
- Patokan kosong (0 soal) tidak bisa dipulihkan, agar bank soal tidak terhapus.

## Catatan rilis v1.3.0

- Login portal admin memakai **username + sandi**. Email tidak lagi dipakai untuk masuk.
- Email admin dipakai untuk konfirmasi ganti username (tautan berlaku 24 jam).
- Setelah memperbarui, jalankan `setupAppEnvironment`: admin lama otomatis diberi username (superadmin pertama → `superadmin`, lainnya → bagian depan emailnya) dan daftar username tampil di Log eksekusi.
- `resetSandiSuperadmin` kini menampilkan username beserta sandi baru.

## Catatan rilis v1.2.0

- **Kunci API Gemini**: kunci format baru dari Google AI Studio (diawali `AQ.`) kini diterima (sebelumnya selalu ditolak). Spasi, tanda kutip, atau baris baru yang ikut tersalin dibersihkan otomatis.
- **Catatan bila gagal**: saat **Simpan & uji kunci** gagal, muncul catatan berisi penyebab, langkah perbaikan, dan detail teknis dari Google (mis. kunci salah, Generative Language API belum aktif beserta tautannya, kunci dibatasi situs/IP, wilayah belum didukung, kuota habis). Catatan percobaan terakhir tetap terlihat setelah halaman dimuat ulang.
- **Kelola kategori** (Bank Soal → Kelola kategori): tambah kategori (boleh masih kosong), ganti nama (soal dan sesi ikut berganti), dan hapus. Kategori yang berisi soal hanya bisa dihapus setelah memilih: pindahkan soal ke kategori lain, atau hapus soalnya juga. Kategori yang menjadi satu-satunya kategori sebuah sesi aktif tidak bisa dihapus tanpa memindahkan soalnya.
- **Tahan 200 peserta bersamaan**: mulai dan kirim kuis tidak lagi antre di satu kunci server. Setiap percobaan ditulis sebagai baris baru (atomik), jatah dan status lulus dihitung dari baris `Hasil`, dan email dikirim lewat antrean dengan jeda acak. Bila server Google sedang penuh, HP peserta mengulang otomatis (hingga 7–8 kali dengan jeda acak) tanpa membuat percobaan ganda; jawaban tetap aman di HP.
- Identitas peserta kini juga tersimpan di setiap baris `Hasil`; tab `Peserta` diringkas ulang otomatis oleh pemicu berkala.
- Jalankan `setupAppEnvironment` sekali setelah memperbarui (menambah kolom baru dan menyalin identitas ke hasil lama). Lakukan saat tidak ada kuis yang sedang berjalan.

## Catatan rilis v1.1.0

- Hasil peserta, dashboard, Excel, dan PDF hanya memakai percobaan terakhir; riwayat percobaan ada di detail hasil.
- Peserta yang sudah lulus terkunci dari sesi yang sama (reset jatah oleh admin membuka kunci).
- Ganti email admin dengan tautan konfirmasi ke email baru.
- Form soal baru: cukup pertanyaan, kategori, kesulitan, dan jawaban benar; pilihan salah dibuat Gemini.
- Gambar soal (Google Drive).
- Izin baru saat setup: Google Drive dan akses internet (Gemini).
- Perbaikan: klik apa pun di halaman Pengaturan tidak lagi menggambar ulang halaman (isian yang belum disimpan tidak hilang).

## Hasil uji sebelum rilis

Diuji dengan simulator Google Apps Script (latensi buatan 800 ms per panggilan) dan browser Chrome otomatis di layar HP 390 px dan laptop 1366 px:

| Momen | Hasil |
|---|---|
| Login admin → dashboard | 1 panggilan server (±1,3 dtk) |
| Kembali ke menu yang pernah dibuka | 0 panggilan, 60–90 ms |
| Simpan data → layar terbarui | 1 panggilan |
| Peserta: buka sesi / mulai / kirim jawaban | masing-masing 1 panggilan |
| Preflight CORS (OPTIONS) | 0 |
| Uji fungsi backend | 48/48 lulus (termasuk 30 peserta mulai & kirim tanpa satu pun kunci server, dan id_klien anti percobaan ganda) |

## Pustaka pihak ketiga (disertakan, tanpa CDN)

- GSAP 3.15.1 — animasi laman peserta (lisensi Standard "no charge" GSAP)
- qrcode-generator 2.0.4 — kode QR sesi (MIT)
- jsPDF 4.2.1 + jspdf-autotable 5.0.9 — unduh PDF, dimuat hanya saat diminta (MIT)
- Font Nunito (SIL Open Font License 1.1, lihat `frontend/fonts/OFL-Nunito.txt`)
