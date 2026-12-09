/* Email.gs — Antrean email hasil kuis. Pengiriman MailApp selalu di luar lock dan di luar jalur respons,
 * dipicu oleh klien (email.kuras, diam) setelah kuis selesai dan oleh pemicu berkala (pemicuBerkala). */

function aksiEmail_() {
  return { 'email.kuras': { publik: true, tulis: true, kunciSendiri: true, fn: kurasDariKlien_ } };
}
/* Banyak peserta selesai bersamaan → cukup satu yang memproses antrean; sisanya langsung pulang (tidak antre lock) */
function kurasDariKlien_() {
  var c = CacheService.getScriptCache();
  if (c.get('kuras_jalan')) return { dikirim: 0, lewati: true };
  c.put('kuras_jalan', '1', 20);
  try { return prosesAntrean_(10, 1500); }
  catch (e) { if (e.code === 'SERVER_BUSY') return { dikirim: 0, lewati: true }; throw e; }
}

/* 1) klaim baris 'Antri' di dalam lock → 2) kirim di luar lock → 3) catat status di dalam lock */
function prosesAntrean_(maks, tungguMs) {
  var klaim = kunci_(function () {
    var baris = LT.cari('AntreanEmail', 'status', 'Antri', maks || 5), stempel = sekarangIso_();
    baris.forEach(function (b) { b.status = 'Diproses'; b.diproses_pada = stempel; LT.ubah('AntreanEmail', b); });
    return baris;
  }, tungguMs);
  if (!klaim.length) return { dikirim: 0 };
  var sisaKuota = MailApp.getRemainingDailyQuota(), hasil = [];
  klaim.forEach(function (b) {
    if (sisaKuota < 1) { hasil.push({ b: b, status: 'Antri', error: 'Kuota email harian habis, dicoba lagi besok' }); return; }
    try {
      var isi = susunEmail_(b.id_hasil);
      if (!isi) { hasil.push({ b: b, status: 'Gagal', error: 'Data hasil tidak ditemukan' }); return; }
      MailApp.sendEmail({ to: b.email, subject: isi.subjek, htmlBody: isi.html, body: isi.teks, name: isi.pengirim });
      sisaKuota--;
      hasil.push({ b: b, status: 'Terkirim', error: '' });
    } catch (e) {
      hasil.push({ b: b, status: angka_(b.percobaan_kirim, 0) >= 2 ? 'Gagal' : 'Antri', error: String(e.message || e).slice(0, 200) });
    }
  });
  kunci_(function () {
    hasil.forEach(function (x) {
      var b = x.b;
      b.status = x.status; b.error = x.error; b.percobaan_kirim = angka_(b.percobaan_kirim, 0) + 1; b.diproses_pada = sekarangIso_();
      LT.ubah('AntreanEmail', b);
      var h = LT.ambil('Hasil', b.id_hasil);
      if (h && h.status_email !== x.status) { h.status_email = x.status; LT.ubah('Hasil', h); }
    });
  });
  return { dikirim: hasil.filter(function (x) { return x.status === 'Terkirim'; }).length };
}

/* Kembalikan baris yang macet 'Diproses' > 10 menit ke antrean */
function pulihkanAntrean_() {
  kunci_(function () {
    var batas = fmt_(new Date(Date.now() - 600000), "yyyy-MM-dd'T'HH:mm:ss");
    LT.cari('AntreanEmail', 'status', 'Diproses', 50).forEach(function (b) {
      if (String(b.diproses_pada) < batas) { b.status = 'Antri'; LT.ubah('AntreanEmail', b); }
    });
  });
}

function tanggalIndo_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return String(iso || '');
  var bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  return (+m[3]) + ' ' + bulan[+m[2] - 1] + ' ' + m[1];
}
function durasiTeks_(det) {
  det = angka_(det, 0);
  var m = Math.floor(det / 60), s = det % 60;
  return (m ? m + ' menit ' : '') + s + ' detik';
}

function susunEmail_(idHasil) {
  var h = LT.ambil('Hasil', idHasil);
  if (!h || h.status !== 'Selesai' || h.dihapus) return null;
  var k = konfig_(), ps = identitas_(h), sesi = DB.get('SesiKuis', h.id_sesi) || {};
  var det = LT.ambil('HasilDetail', h.id) || {}, snap = JSON.parse(det.soal_json || '[]'), jawab = JSON.parse(det.jawaban_json || '{}');
  var bahas = pembahasan_(snap, jawab), salah = bahas.filter(function (x) { return !x.benar; }), lulus = bool_(h.lulus);
  var warna = lulus ? '#58CC02' : '#FF4B4B', e = escHtml_;
  var subjek = String(k.subjek_email || 'Hasil Kuis Induction K3').replace('{nama}', ps.nama || h.nama);
  var html = [];
  html.push('<div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;color:#3C3C3C">');
  html.push('<div style="background:#58CC02;color:#fff;padding:20px 24px;border-radius:16px 16px 0 0"><div style="font-size:13px;opacity:.9">' + e(k.nama_perusahaan) + '</div><div style="font-size:22px;font-weight:bold">' + e(k.judul_kuis) + '</div></div>');
  html.push('<div style="border:2px solid #E5E5E5;border-top:0;border-radius:0 0 16px 16px;padding:20px 24px">');
  html.push('<p>Halo <b>' + e(ps.nama || h.nama) + '</b>,</p><p>Berikut hasil kuis induction K3 Anda pada sesi <b>' + e(sesi.nama_sesi || '-') + '</b>.</p>');
  html.push('<table style="width:100%;border-collapse:collapse;margin:12px 0"><tr><td style="padding:12px;border:2px solid ' + warna + ';border-radius:12px;text-align:center"><div style="font-size:40px;font-weight:bold;color:' + warna + '">' + e(h.skor) + '</div><div style="font-weight:bold;color:' + warna + '">' + (lulus ? 'LULUS' : 'BELUM LULUS') + '</div><div style="font-size:13px;color:#777">Nilai lulus ' + e(h.nilai_lulus) + '</div></td></tr></table>');
  html.push('<table style="width:100%;font-size:14px;border-collapse:collapse">');
  [['Jawaban benar', h.benar + ' dari ' + h.jumlah_soal + ' soal'], ['Tanggal mengerjakan', tanggalIndo_(h.tanggal_mengerjakan)],
   ['Jam mulai – selesai', h.jam_mulai + ' – ' + h.jam_selesai + ' WIB'], ['Durasi', durasiTeks_(h.durasi_detik)], ['Percobaan ke', h.percobaan_ke]]
    .forEach(function (r) { html.push('<tr><td style="padding:6px 0;color:#777">' + e(r[0]) + '</td><td style="padding:6px 0;text-align:right;font-weight:bold">' + e(r[1]) + '</td></tr>'); });
  html.push('</table><p style="background:#F7F7F7;border-radius:12px;padding:12px">' + e(lulus ? k.pesan_lulus : k.pesan_gagal) + '</p>');
  if (bool_(k.tampilkan_pembahasan) && salah.length) {
    html.push('<h3 style="margin:20px 0 8px">Koreksi jawaban yang salah (' + salah.length + ' soal)</h3>');
    salah.forEach(function (x) {
      var jw = x.jawab ? x.jawab + '. ' + x.opsi['ABCD'.indexOf(x.jawab)] : 'Tidak dijawab';
      html.push('<div style="border:2px solid #E5E5E5;border-radius:12px;padding:12px 14px;margin:8px 0">');
      html.push('<div style="font-size:12px;color:#777">Soal ' + x.no + ' · ' + e(x.kategori) + '</div><div style="font-weight:bold;margin:4px 0 8px">' + e(x.pertanyaan) + '</div>');
      if (x.gambar) html.push('<img src="' + e(x.gambar) + '" alt="Gambar soal ' + x.no + '" style="display:block;max-width:100%;max-height:260px;border-radius:10px;margin:0 0 8px">');
      html.push('<div style="background:#FFDFE0;color:#C0282E;border-radius:8px;padding:6px 10px;margin:4px 0">✗ Jawaban Anda: ' + e(jw) + '</div>');
      html.push('<div style="background:#D7FFB8;color:#3A7D00;border-radius:8px;padding:6px 10px;margin:4px 0">✓ Jawaban benar: ' + e(x.kunci + '. ' + x.opsi['ABCD'.indexOf(x.kunci)]) + '</div>');
      if (x.penjelasan) html.push('<div style="font-size:13px;color:#555;margin-top:6px">' + e(x.penjelasan) + '</div>');
      html.push('</div>');
    });
  }
  html.push('<p style="font-size:12px;color:#999;margin-top:20px">Email ini dikirim otomatis oleh ' + e(APP_NAMA) + '. Jangan membalas email ini.</p></div></div>');
  var teks = 'Halo ' + (ps.nama || h.nama) + ',\nSkor Anda: ' + h.skor + ' (' + (lulus ? 'LULUS' : 'BELUM LULUS') + ')\nBenar ' + h.benar + ' dari ' + h.jumlah_soal +
    ' soal\nTanggal: ' + tanggalIndo_(h.tanggal_mengerjakan) + ', ' + h.jam_mulai + '–' + h.jam_selesai + ' WIB\n';
  return { subjek: subjek, html: html.join(''), teks: teks, pengirim: k.nama_pengirim || APP_NAMA };
}
