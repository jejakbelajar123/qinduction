# QInduction v1.4.0 — Kuis Induction K3

Aplikasi kuis induction K3 bergaya kartu ceria untuk HP. Peserta masuk lewat tautan atau kode QR sesi, mengisi data diri, mengerjakan soal dengan hitung mundur, lalu melihat skor beserta koreksi jawaban yang salah. Admin mengelola bank soal (200 soal K3 awal, gambar soal, pilihan salah otomatis dengan Gemini, kelola kategori), sesi kuis, pengaturan, dan hasil peserta (percobaan terakhir) dari portal admin.

- **Backend**: Google Apps Script sebagai REST API JSON + Google Sheets (folder `backend/`)
- **Frontend**: HTML/CSS/JS murni tanpa CDN, di-host di Vercel (folder `frontend/`, root directory proyek Vercel)
- **Pemasangan**: baca `PANDUAN-INSTALASI.md`

## Alat uji (untuk pengembang)

Folder `alat-uji/` berisi simulator Google Apps Script di Node.js yang menjalankan berkas `.gs` apa adanya dan menghitung baca/tulis Sheets.

```bash
# uji fungsi backend (butuh Node 18+)
TZ=Asia/Jakarta node alat-uji/uji-backend.js

# uji browser (butuh Playwright + Chrome): jalankan server lalu skrip uji
TZ=Asia/Jakarta LATENSI=800 node alat-uji/server-sim.js &
node alat-uji/uji-peserta.js
node alat-uji/uji-admin.js 390
```

`server-sim.js` menyajikan frontend di `http://localhost:8098` dan API tiruan di `http://localhost:8099/exec`.
