/* admin-halaman.js — Halaman portal admin: Dashboard, Sesi Kuis (tautan + QR), Bank Soal, Hasil Peserta,
 * Pengaturan (+ migrasi), Kelola Admin, Log. Setiap halaman mendeklarasikan muat(q) yang kuncinya
 * sama dengan yang dipakai render, sehingga prefetch, batch, dan _sesudah tepat sasaran. */
(function (w) {
  'use strict';
  var QI = w.QI, A = w.Admin, esc = QI.esc, $ = QI.$, $$ = QI.$$, Q = QI.Q, T = QI.T, Data = QI.Data;
  var Router = A.Router, ikon = A.ikon, tulis = A.tulis;

  /* ---------- Pembantu ---------- */
  function rentang(h) {
    if (h.rentang === 'kustom' && h.dari && h.sampai) return { dari: h.dari, sampai: h.sampai };
    var n = +(h.rentang || 30);
    return { dari: QI.tglMundur(n - 1), sampai: QI.hariIni() };
  }
  function segmenRentang(h, kustom) {
    var r = h.rentang || '30', opsi = [['7', '7 hari'], ['30', '30 hari'], ['90', '90 hari']].concat(kustom ? [['kustom', 'Pilih tanggal']] : []);
    return '<div class="segmen" role="group" aria-label="Rentang tanggal">' + opsi.map(function (o) { return '<button type="button" data-rentang="' + o[0] + '" aria-pressed="' + (String(r) === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      (kustom && r === 'kustom' ? '<input type="date" data-tgl="dari" value="' + esc(h.dari || QI.tglMundur(29)) + '" aria-label="Dari tanggal"><input type="date" data-tgl="sampai" value="' + esc(h.sampai || QI.hariIni()) + '" aria-label="Sampai tanggal">' : '');
  }
  function pasangRentang(ctx) {
    ctx.el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-rentang]');
      if (!b) return;
      ctx.hst.rentang = b.getAttribute('data-rentang');
      if (ctx.hst.rentang === 'kustom' && !ctx.hst.dari) { ctx.hst.dari = QI.tglMundur(29); ctx.hst.sampai = QI.hariIni(); }
      ctx.hst.tampil = 0;
      ctx.render();
    });
    ctx.el.addEventListener('change', function (e) {
      var t = e.target.getAttribute('data-tgl');
      if (!t || !e.target.value) return;
      ctx.hst[t] = e.target.value; ctx.hst.tampil = 0; ctx.render();
    });
  }
  /* Segarkan paksa: lewati cache klien & server, lalu simpan ke cache dengan kunci normal */
  function segarkan(aksi, p, ctx) {
    var b = $('[data-segarkan]', ctx.el);
    if (b) b.classList.add('memuat');
    return QI.API.panggil(aksi, Object.assign({}, p, { _fresh: true })).then(function (d) { Data.pasang(aksi, p, d); ctx.render(); QI.toast('Data diperbarui', 'sukses'); })
      .catch(function (er) { if (b) b.classList.remove('memuat'); QI.toast(er.message, 'galat'); });
  }
  function kepala(judul, sub, aksi) {
    return '<div class="hal-kepala"><div><h2>' + esc(judul) + '</h2>' + (sub ? '<p class="sub">' + sub + '</p>' : '') + '</div><div class="aksi">' + (aksi || '') + '</div></div>';
  }
  function tombolSegar() { return '<button class="tombol putih kecil" type="button" data-segarkan aria-label="Segarkan data">' + ikon('segar', 16) + '<span>Segarkan</span></button>'; }
  function opsiSelect(daftar, pilih, kosong) { return (kosong ? '<option value="">' + esc(kosong) + '</option>' : '') + daftar.map(function (o) { var v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(v) + '"' + (String(pilih) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join(''); }
  function kosong(ekspresi, judul, pesan, tombol) { return '<div class="panel kosong">' + Maskot.svg(ekspresi || 'mikir', 90) + '<h3>' + esc(judul) + '</h3>' + (pesan ? '<p>' + esc(pesan) + '</p>' : '') + (tombol || '') + '</div>'; }
  function persen(a, b) { return b ? Math.round(a / b * 100) : 0; }

  /* ================= DASHBOARD ================= */
  function pDash(h) { var r = rentang(h); return { dari: r.dari, sampai: r.sampai, id_sesi: h.id_sesi || '' }; }
  Router.daftar('dashboard', {
    kerangka: 'dashboard',
    muat: function (q, h) { return [['dash.data', pDash(h)]]; },
    render: function (ctx) {
      var h = ctx.hst, p = pDash(h);
      return Q('dash.data', p).then(function (d) {
        if (ctx.basi()) return;
        var k = d.kpi, sesiOpsi = d.sesi.map(function (s) { return [s.id, s.nama_sesi + (s.status !== 'Aktif' ? ' (' + s.status + ')' : '')]; });
        ctx.el.innerHTML = kepala('Dashboard', 'Ringkasan induction ' + QI.tglPanjang(d.dari) + ' – ' + QI.tglPanjang(d.sampai) + ' · dihitung dari percobaan terakhir tiap peserta', tombolSegar()) +
          '<div class="saring">' + segmenRentang(h, true) + '<select data-saring="id_sesi" aria-label="Sesi">' + opsiSelect(sesiOpsi, h.id_sesi || '', 'Semua sesi') + '</select>' +
          (k.berlangsung ? '<span class="chip biru">' + k.berlangsung + ' sedang mengerjakan</span>' : '') + '</div>' +
          '<div class="ubin-stat">' +
          '<div class="stat"><span class="lbl">Peserta</span><span class="nilai">' + QI.angkaID(k.peserta) + '</span><span class="tambah">' + QI.angkaID(k.peserta_lulus) + ' sudah lulus</span></div>' +
          '<div class="stat"><span class="lbl">Hasil akhir</span><span class="nilai">' + QI.angkaID(k.percobaan) + '</span><span class="tambah">' + QI.angkaID(k.percobaan_hari_ini) + ' hari ini</span></div>' +
          '<div class="stat"><span class="lbl">Rata-rata skor</span><span class="nilai">' + k.rata_skor + '</span><span class="tambah">nilai lulus ' + d.nilai_lulus + '</span></div>' +
          '<div class="stat"><span class="lbl">Tingkat kelulusan</span><span class="nilai">' + k.tingkat_lulus + '<small>%</small></span><span class="tambah">rata-rata durasi ' + QI.durasi(k.rata_durasi_detik) + '</span></div></div>' +
          '<section class="panel"><h3>Hasil akhir per hari</h3><p class="ket">Satu hasil per peserta per sesi (percobaan terakhir), dipisah lulus dan belum lulus.</p><div id="gTren"></div></section>' +
          '<div class="grid-2"><section class="panel"><h3>Sebaran skor</h3><p class="ket">Banyaknya peserta per rentang skor akhir. Garis = nilai lulus.</p><div id="gDist"></div></section>' +
          '<section class="panel"><h3>Kelulusan per posisi</h3><p class="ket">Persentase peserta yang lulus, dari yang terendah.</p><div id="gPosisi"></div></section></div>' +
          '<div class="grid-2"><section class="panel"><h3>Soal paling sering salah</h3><p class="ket">Persentase jawaban salah pada percobaan terakhir peserta (minimal 3 kali dijawab). Bahan materi ulang induction.</p><div id="gSoal"></div></section>' +
          '<section class="panel"><h3>Penguasaan per kategori</h3><p class="ket">Persentase jawaban benar per kategori materi K3, dari yang terlemah.</p><div id="gKat"></div></section></div>';
        pasangRentang(ctx);
        ctx.el.addEventListener('change', function (e) { if (e.target.getAttribute('data-saring') === 'id_sesi') { h.id_sesi = e.target.value; ctx.render(); } });
        $('[data-segarkan]', ctx.el).onclick = function () { segarkan('dash.data', p, ctx); };
        ctx.nanti(function () {
          var tren = d.tren.map(function (t) { return { lbl: t.tanggal.slice(8, 10) + '/' + t.tanggal.slice(5, 7), judul: QI.tglPanjang(t.tanggal), nilai: [t.lulus, t.percobaan - t.lulus] }; });
          Grafik.responsif($('#gTren'), function () {
            Grafik.kolom($('#gTren'), { data: tren, seri: [{ nama: 'Lulus', warna: 'var(--series-1)' }, { nama: 'Belum lulus', warna: 'var(--series-2)' }], tinggi: 230, label: 'Hasil akhir per hari', kepalaTabel: ['Tanggal', 'Lulus', 'Belum lulus'], kosong: 'Belum ada hasil pada rentang ini.' });
          });
          Grafik.responsif($('#gDist'), function () {
            Grafik.kolom($('#gDist'), { data: d.distribusi.map(function (x) { return { lbl: String(x.bawah), judul: 'Skor ' + x.label, nilai: [x.jumlah] }; }), seri: [{ nama: 'Peserta', warna: 'var(--series-1)' }], tinggi: 210, labelTiap: 1, ambang: { fraksi: d.nilai_lulus / 100, label: 'Lulus ' + d.nilai_lulus }, label: 'Sebaran skor', kepalaTabel: ['Rentang skor', 'Peserta'] });
          });
          var pos = d.per_posisi.map(function (x) { return { lbl: x.posisi, sub: x.percobaan + ' peserta', nilai: persen(x.lulus, x.percobaan), teksNilai: persen(x.lulus, x.percobaan) + '%', kolomTabel: [String(x.percobaan), String(x.lulus), persen(x.lulus, x.percobaan) + '%', String(x.rata_skor)] }; })
            .sort(function (a, b) { return a.nilai - b.nilai; });
          Grafik.batangH($('#gPosisi'), { data: pos, maks: 100, kepalaTabel: ['Posisi', 'Peserta', 'Lulus', '% lulus', 'Rata skor'], kosong: 'Belum ada data posisi.' });
          Grafik.batangH($('#gSoal'), {
            data: d.soal_sulit.map(function (x) { return { lbl: x.id + ' · ' + x.pertanyaan, sub: x.kategori, nilai: x.persen_salah, teksNilai: x.persen_salah + '%', tip: x.salah + ' salah dari ' + x.dijawab + ' jawaban', kolomTabel: [x.kategori, String(x.dijawab), String(x.salah), x.persen_salah + '%'] }; }),
            maks: 100, kepalaTabel: ['Soal', 'Kategori', 'Dijawab', 'Salah', '% salah'], kosong: 'Belum cukup jawaban (minimal 3 per soal).'
          });
          Grafik.batangH($('#gKat'), {
            data: d.per_kategori.map(function (x) { return { lbl: x.kategori, sub: QI.angkaID(x.dijawab) + ' jawaban', nilai: x.persen_benar, teksNilai: x.persen_benar + '%', kolomTabel: [String(x.dijawab), String(x.benar), x.persen_benar + '%'] }; }),
            maks: 100, kepalaTabel: ['Kategori', 'Dijawab', 'Benar', '% benar'], kosong: 'Belum ada jawaban.'
          });
        });
      });
    }
  });

  /* ================= SESI KUIS ================= */
  function linkSesi(token) { return new URL('./', location.href).href + '?sesi=' + encodeURIComponent(token); }
  function buatQr(teks) { var qr = w.qrcode(0, 'M'); qr.addData(teks); qr.make(); return qr; }
  function gambarQr(canvas, teks, ukuran) {
    var qr = buatQr(teks), n = qr.getModuleCount(), tepi = 2, sel = Math.max(1, Math.floor(ukuran / (n + tepi * 2))), s = sel * (n + tepi * 2), c = canvas.getContext('2d');
    canvas.width = canvas.height = s;
    c.fillStyle = '#fff'; c.fillRect(0, 0, s, s); c.fillStyle = '#111';
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (qr.isDark(r, k)) c.fillRect((k + tepi) * sel, (r + tepi) * sel, sel, sel);
  }
  /* Kartu QR siap cetak (PNG): judul, nama sesi, QR besar, tautan, kode sesi */
  function kartuQr(sesi) {
    var b = A.Sesi.boot.branding, url = linkSesi(sesi.token_url), W = 1000, H = 1320, cv = document.createElement('canvas'), c = cv.getContext('2d');
    cv.width = W; cv.height = H;
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#58CC02'; c.fillRect(0, 0, W, 200);
    c.fillStyle = '#fff'; c.textAlign = 'center';
    c.font = '800 34px Nunito, sans-serif'; c.fillText(String(b.perusahaan || '').slice(0, 48), W / 2, 72);
    c.font = '800 56px Nunito, sans-serif'; c.fillText(String(b.judul || 'Kuis Induction K3').slice(0, 30), W / 2, 150);
    c.fillStyle = '#3C3C3C'; c.font = '800 44px Nunito, sans-serif'; c.fillText(String(sesi.nama_sesi).slice(0, 36), W / 2, 280);
    c.fillStyle = '#777'; c.font = '700 30px Nunito, sans-serif'; c.fillText('Pindai dengan kamera HP untuk mulai kuis', W / 2, 330);
    var qc = document.createElement('canvas'); gambarQr(qc, url, 680);
    c.imageSmoothingEnabled = false; c.drawImage(qc, (W - qc.width) / 2, 370);
    c.fillStyle = '#3C3C3C'; c.font = '700 24px Nunito, sans-serif';
    var u = url.length > 70 ? url.slice(0, 67) + '…' : url; c.fillText(u, W / 2, 1110);
    c.font = '800 40px Nunito, sans-serif'; c.fillText('Kode sesi: ' + sesi.token_url, W / 2, 1180);
    c.fillStyle = '#AFAFAF'; c.font = '700 24px Nunito, sans-serif'; c.fillText('QInduction', W / 2, 1270);
    return cv;
  }
  function bukaQr(sesi) {
    var url = linkSesi(sesi.token_url);
    var l = QI.bukaLembar('<h3>' + esc(sesi.nama_sesi) + '</h3><div class="qr-besar"><canvas aria-label="Kode QR sesi"></canvas></div>' +
      '<div class="tautan-sesi" style="grid-template-columns:1fr"><div><div class="url">' + esc(url) + '</div><div class="kode">Kode sesi: <b>' + esc(sesi.token_url) + '</b></div></div></div>' +
      '<p class="ket" style="font-size:13.5px;color:var(--teks-lemah)">Tautan & QR bisa dipakai semua peserta selama sesi berstatus Aktif. Setelah dinonaktifkan, tautan otomatis tertutup.</p>' +
      '<div class="aksi"><a class="tombol putih kecil" href="' + esc(url) + '" target="_blank" rel="noopener">' + ikon('tautan', 16) + 'Buka</a><button class="tombol putih kecil" type="button" id="qrSalin">' + ikon('salin', 16) + 'Salin tautan</button><button class="tombol kecil" type="button" id="qrUnduh">' + ikon('unduh', 16) + 'Unduh QR (PNG)</button></div>', { label: 'Kode QR sesi' });
    gambarQr($('canvas', l.el), url, 640);
    $('#qrSalin', l.el).onclick = function () { A.salinTeks(url, 'Tautan'); };
    $('#qrUnduh', l.el).onclick = function () {
      var siap = document.fonts && document.fonts.load ? Promise.all(['800 40px Nunito', '700 24px Nunito'].map(function (f) { return document.fonts.load(f); })) : Promise.resolve();
      siap.then(function () { kartuQr(sesi).toBlob(function (blob) { Ekspor.unduh(blob, 'QR-' + String(sesi.nama_sesi).replace(/[^\w-]+/g, '-').slice(0, 40) + '.png'); }); });
    };
  }
  var KAT_TERSIMPAN = [];   // daftar kategori dari server (termasuk kategori yang belum berisi soal)
  function kategoriAktif(soal) {
    var m = {};
    KAT_TERSIMPAN.forEach(function (k) { m[k.nama] = { nama: k.nama, aktif: 0, total: 0 }; });
    soal.forEach(function (s) { m[s.kategori] = m[s.kategori] || { nama: s.kategori, aktif: 0, total: 0 }; m[s.kategori].total++; if (s.aktif) m[s.kategori].aktif++; });
    return Object.keys(m).sort().map(function (k) { return m[k]; });
  }
  Router.daftar('sesi', {
    muat: function () { return [['sesi.list', {}], ['soal.list', {}]]; },
    render: function (ctx) {
      var h = ctx.hst;
      return Promise.all([Q('sesi.list', {}), Q('soal.list', {})]).then(function (r) {
        if (ctx.basi()) return;
        var semua = r[0], soal = r[1], f = h.status || 'semua';
        var hit = { Aktif: 0, Draft: 0, Nonaktif: 0 };
        semua.forEach(function (s) { hit[s.status] = (hit[s.status] || 0) + 1; });
        var daftar = semua.filter(function (s) { return f === 'semua' || s.status === f; });
        ctx.el.innerHTML = kepala('Sesi Kuis', 'Publikasikan sesi untuk mendapatkan tautan & kode QR peserta.', '<button class="tombol kecil" type="button" data-aksi="baru">' + ikon('plus', 16) + 'Sesi baru</button>') +
          '<div class="saring"><div class="segmen" role="group" aria-label="Status sesi">' + [['semua', 'Semua (' + semua.length + ')'], ['Aktif', 'Aktif (' + hit.Aktif + ')'], ['Draft', 'Draft (' + hit.Draft + ')'], ['Nonaktif', 'Nonaktif (' + hit.Nonaktif + ')']].map(function (o) {
            return '<button type="button" data-status="' + o[0] + '" aria-pressed="' + (f === o[0]) + '">' + o[1] + '</button>';
          }).join('') + '</div></div>' +
          (daftar.length ? '<div class="daftar-kartu dua">' + daftar.map(kartuSesi).join('') + '</div>' :
            kosong('mikir', semua.length ? 'Tidak ada sesi dengan status ini' : 'Belum ada sesi kuis', semua.length ? '' : 'Buat sesi pertama, lalu publikasikan untuk mendapatkan tautan & QR.', semua.length ? '' : '<button class="tombol kecil" type="button" data-aksi="baru">' + ikon('plus', 16) + 'Sesi baru</button>'));
        ctx.nanti(function () { $$('[data-qr-mini]', ctx.el).forEach(function (cv) { gambarQr(cv, linkSesi(cv.getAttribute('data-qr-mini')), 152); }); });
        ctx.el.addEventListener('click', function (e) {
          var st = e.target.closest('[data-status]');
          if (st) { h.status = st.getAttribute('data-status'); return ctx.render(); }
          var b = e.target.closest('[data-aksi]');
          if (!b) return;
          var aksi = b.getAttribute('data-aksi'), s = semua.filter(function (x) { return x.id === b.getAttribute('data-id'); })[0];
          if (aksi === 'baru') return bukaFormSesi(null, soal);
          if (aksi === 'ubah') return bukaFormSesi(s, soal);
          if (aksi === 'qr') return bukaQr(s);
          if (aksi === 'salin') return A.salinTeks(linkSesi(s.token_url), 'Tautan');
          if (aksi === 'publikasi') {
            A.tombolMuat(b, true);
            return tulis('sesi.publikasi', { id: s.id }).then(function (x) { QI.toast('Sesi dipublikasikan. Tautan & QR aktif.', 'sukses'); bukaQr({ nama_sesi: s.nama_sesi, token_url: x.token_url }); })
              .catch(function (er) { A.tombolMuat(b, false); QI.toast(er.message, 'galat', 4000); });
          }
          if (aksi === 'nonaktif') {
            return QI.konfirmasi({ judul: 'Nonaktifkan sesi?', pesan: 'Tautan & QR "' + s.nama_sesi + '" langsung ditutup. Peserta yang sedang mengerjakan tidak bisa mengirim jawaban. Sesi bisa diaktifkan lagi kapan saja.', ya: 'Nonaktifkan', bahaya: true })
              .then(function (ya) { if (ya) tulis('sesi.nonaktif', { id: s.id }).then(function () { QI.toast('Sesi dinonaktifkan', 'sukses'); }).catch(function (er) { QI.toast(er.message, 'galat'); }); });
          }
          if (aksi === 'hapus') {
            return QI.konfirmasi({ judul: 'Hapus sesi draft?', pesan: '"' + s.nama_sesi + '" akan dihapus permanen.', ya: 'Hapus', bahaya: true })
              .then(function (ya) { if (ya) tulis('sesi.hapus', { id: s.id }).then(function () { QI.toast('Sesi dihapus', 'sukses'); }).catch(function (er) { QI.toast(er.message, 'galat', 4000); }); });
          }
        });
      });
    }
  });
  function kartuSesi(s) {
    var chip = s.status === 'Aktif' ? 'hijau' : s.status === 'Draft' ? '' : 'merah';
    var kat = s.kategori_soal.length ? s.kategori_soal.map(function (k) { return '<span class="chip">' + esc(k) + '</span>'; }).join('') : '<span class="chip">Semua kategori</span>';
    var jumlah = Math.min(s.jumlah_soal, s.pool);
    return '<article class="kartu-sesi' + (s.status === 'Aktif' ? ' aktif' : '') + '"><div class="judul"><div><h3>' + esc(s.nama_sesi) + '</h3>' +
      '<div style="font-size:12.5px;color:var(--teks-lemah);margin-top:2px">Dibuat ' + QI.tglIndo(s.dibuat_pada) + (s.catatan ? ' · ' + esc(s.catatan) : '') + '</div></div><span class="chip ' + chip + '">' + esc(s.status) + '</span></div>' +
      '<div class="meta">' + kat + '<span class="chip biru">' + jumlah + ' soal · ' + (s.mode_soal === 'urut' ? 'urut' : 'acak') + '</span><span class="chip kuning">' + (s.batas_waktu_menit ? s.batas_waktu_menit + ' menit' : 'tanpa batas waktu') + '</span>' +
      (s.pool < s.jumlah_soal ? '<span class="chip merah">hanya ' + s.pool + ' soal aktif tersedia</span>' : '') + '</div>' +
      '<div class="angka3"><div><b>' + s.peserta + '</b><span>peserta</span></div><div><b>' + s.percobaan + '</b><span>percobaan</span></div><div><b>' + s.lulus + '</b><span>lulus</span></div></div>' +
      (s.token_url && s.status === 'Aktif' ? '<div class="tautan-sesi"><button class="qr-mini" type="button" data-aksi="qr" data-id="' + s.id + '" aria-label="Perbesar kode QR"><canvas data-qr-mini="' + esc(s.token_url) + '"></canvas></button><div><div class="url">' + esc(linkSesi(s.token_url)) + '</div><div class="kode">Kode: <b>' + esc(s.token_url) + '</b></div></div></div>' : '') +
      '<div class="baris-aksi">' +
      (s.status === 'Aktif' ? '<button class="tombol kecil" type="button" data-aksi="qr" data-id="' + s.id + '">' + ikon('qr', 16) + 'QR & tautan</button><button class="tombol putih kecil" type="button" data-aksi="salin" data-id="' + s.id + '">' + ikon('salin', 16) + 'Salin</button>' +
        '<button class="tombol putih kecil" type="button" data-aksi="nonaktif" data-id="' + s.id + '">' + ikon('jeda', 16) + 'Nonaktifkan</button>' :
        '<button class="tombol kecil" type="button" data-aksi="publikasi" data-id="' + s.id + '">' + ikon('main', 16) + (s.status === 'Draft' ? 'Publikasikan' : 'Aktifkan lagi') + '</button>') +
      '<button class="tombol putih kecil" type="button" data-aksi="ubah" data-id="' + s.id + '">' + ikon('pensil', 16) + 'Ubah</button>' +
      (s.status === 'Draft' ? '<button class="tombol putih kecil" type="button" data-aksi="hapus" data-id="' + s.id + '">' + ikon('hapus', 16) + 'Hapus</button>' : '') + '</div></article>';
  }
  function bukaFormSesi(s, soal) {
    var bw = A.Sesi.boot.bawaan, kat = kategoriAktif(soal), baru = !s;
    var d = s ? { nama_sesi: s.nama_sesi, kategori_soal: s.kategori_soal.slice(), jumlah_soal: s.jumlah_soal, mode_soal: s.mode_soal, batas_waktu_menit: s.batas_waktu_menit, catatan: s.catatan || '' } :
      { nama_sesi: '', kategori_soal: [], jumlah_soal: bw.jumlah_soal, mode_soal: bw.mode_soal, batas_waktu_menit: bw.batas_menit, catatan: '' };
    var l = QI.bukaLembar('<h3>' + (baru ? 'Sesi kuis baru' : 'Ubah sesi') + '</h3><form class="form-grid" id="formSesi" novalidate>' +
      '<div class="isian" data-f="nama_sesi"><label for="sNama">Nama sesi</label><input id="sNama" value="' + esc(d.nama_sesi) + '" placeholder="mis. Induction Kontraktor 9 Des" maxlength="80" autofocus><span class="galat"></span></div>' +
      '<div class="isian" data-f="kategori_soal"><span class="label">Kategori soal</span><span class="bantuan">Kosongkan untuk memakai semua kategori. Hanya soal yang aktif (dicentang) di Bank Soal yang dipakai.</span><div class="chip-pilih" id="sKat">' +
      kat.map(function (k) { return '<button type="button" data-kat="' + esc(k.nama) + '" aria-pressed="' + (d.kategori_soal.indexOf(k.nama) >= 0) + '">' + esc(k.nama) + ' <small>' + k.aktif + '</small></button>'; }).join('') + '</div><span class="galat"></span></div>' +
      '<div class="dua" style="display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(180px,1fr))"><div class="isian" data-f="jumlah_soal"><label for="sJumlah">Jumlah soal</label><input id="sJumlah" type="number" min="1" max="50" inputmode="numeric" value="' + d.jumlah_soal + '"><span class="bantuan" id="sPool"></span><span class="galat"></span></div>' +
      '<div class="isian" data-f="batas_waktu_menit"><label for="sBatas">Batas waktu (menit)</label><input id="sBatas" type="number" min="0" max="180" inputmode="numeric" value="' + d.batas_waktu_menit + '"><span class="bantuan">0 = tanpa batas waktu. Hitung mundur mulai saat peserta menekan Mulai.</span><span class="galat"></span></div></div>' +
      '<div class="isian"><span class="label">Urutan soal</span><div class="segmen" role="group" id="sMode"><button type="button" data-mode="acak" aria-pressed="' + (d.mode_soal !== 'urut') + '">Acak per peserta</button><button type="button" data-mode="urut" aria-pressed="' + (d.mode_soal === 'urut') + '">Sesuai urutan bank soal</button></div></div>' +
      '<div class="isian"><label for="sCatatan">Catatan (opsional)</label><input id="sCatatan" value="' + esc(d.catatan) + '" maxlength="300" placeholder="mis. Batch kontraktor area tambang"></div>' +
      '<div class="aksi"><button class="tombol putih kecil" type="button" data-tutup>Batal</button>' +
      (baru ? '<button class="tombol putih kecil" type="submit" data-pub="0">Simpan draft</button><button class="tombol kecil" type="submit" data-pub="1">' + ikon('main', 16) + 'Simpan & publikasikan</button>' : '<button class="tombol kecil" type="submit" data-pub="0">Simpan</button>') + '</div></form>', { label: 'Form sesi' });
    l.el.classList.add('lebar');
    var form = $('#formSesi', l.el);
    function pool() {
      var n = kat.reduce(function (s, k) { return s + (!d.kategori_soal.length || d.kategori_soal.indexOf(k.nama) >= 0 ? k.aktif : 0); }, 0);
      $('#sPool', l.el).textContent = n + ' soal aktif tersedia' + (n < +$('#sJumlah', l.el).value ? ' — peserta hanya mendapat ' + n + ' soal' : '') + '.';
    }
    pool();
    $('#sKat', l.el).onclick = function (e) {
      var b = e.target.closest('[data-kat]'); if (!b) return;
      var k = b.getAttribute('data-kat'), i = d.kategori_soal.indexOf(k);
      if (i >= 0) d.kategori_soal.splice(i, 1); else d.kategori_soal.push(k);
      b.setAttribute('aria-pressed', String(i < 0)); pool();
    };
    $('#sJumlah', l.el).oninput = pool;
    $('#sMode', l.el).onclick = function (e) { var b = e.target.closest('[data-mode]'); if (!b) return; d.mode_soal = b.getAttribute('data-mode'); $$('[data-mode]', l.el).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); };
    var pub = false;
    $$('[data-pub]', l.el).forEach(function (b) { b.addEventListener('click', function () { pub = b.getAttribute('data-pub') === '1'; }); });
    form.onsubmit = function (e) {
      e.preventDefault();
      var tb = e.submitter || $('[data-pub="' + (pub ? 1 : 0) + '"]', l.el);
      var data = { nama_sesi: $('#sNama', l.el).value.trim(), kategori_soal: d.kategori_soal, jumlah_soal: +$('#sJumlah', l.el).value, mode_soal: d.mode_soal, batas_waktu_menit: +$('#sBatas', l.el).value || 0, catatan: $('#sCatatan', l.el).value.trim() };
      if (s) data.id = s.id;
      A.tombolMuat(tb, true);
      A.simpanLatar(l, function () { return tulis('sesi.simpan', { sesi: data, publikasikan: pub }); }, pub ? 'Mempublikasikan sesi…' : 'Menyimpan sesi…').then(function (x) {
        if (pub && x.token_url) { QI.toast('Sesi dipublikasikan', 'sukses'); bukaQr({ nama_sesi: data.nama_sesi, token_url: x.token_url }); }
        else QI.toast(baru ? 'Sesi disimpan sebagai draft' : 'Perubahan disimpan', 'sukses');
      }).catch(function (er) { A.tombolMuat(tb, false); if (!A.tandaiGalat(form, er)) QI.toast(er.message, 'galat', 4000); });
    };
  }

  /* ================= BANK SOAL ================= */
  var antreUrutan = null;
  function ubahSoalLokal(fn) { var d = Data.intip('soal.list', {}); if (d) { fn(d); Data.pasang('soal.list', {}, d); } }
  var kirimUrutan = QI.debounce(function () {
    var ids = antreUrutan; antreUrutan = null;
    if (ids) tulis('soal.urutan', { ids: ids }, { tanpaGambar: true }).catch(function (er) { QI.toast(er.message, 'galat'); Router.tampilkan({ diam: true }); });
  }, 800);
  Router.daftar('soal', {
    muat: function () { return [['soal.list', {}], ['kategori.list', {}]]; },
    render: function (ctx) {
      var h = ctx.hst;
      h.pilih = h.pilih || {};
      return Promise.all([Q('soal.list', {}), Q('kategori.list', {}).catch(function () { return []; })]).then(function (hasil) {
        var soal = hasil[0];
        KAT_TERSIMPAN = hasil[1] || [];
        if (ctx.basi()) return;
        soal = soal.slice().sort(function (a, b) { return a.urutan - b.urutan || String(a.id).localeCompare(String(b.id)); });
        var kat = kategoriAktif(soal), aktif = soal.filter(function (s) { return s.aktif; }).length;
        ctx.el.innerHTML = kepala('Bank Soal', soal.length + ' soal · ' + aktif + ' aktif · ' + kat.length + ' kategori',
          (A.Sesi.superadmin() ? '<button class="tombol putih kecil" type="button" data-aksi="patokan">' + ikon('unduh', 16) + 'Patokan soal</button>' : '') + '<button class="tombol putih kecil" type="button" data-aksi="kategori">' + ikon('pensil', 16) + 'Kelola kategori</button><button class="tombol putih kecil" type="button" data-aksi="impor">' + ikon('unggah', 16) + 'Impor CSV</button><button class="tombol putih kecil" type="button" data-aksi="ekspor">' + ikon('unduh', 16) + 'Ekspor CSV</button><button class="tombol kecil" type="button" data-aksi="tambah">' + ikon('plus', 16) + 'Tambah soal</button>') +
          '<details class="panel"' + (h.bukaKat ? ' open' : '') + ' id="panelKat"><summary style="cursor:pointer;font-weight:800;color:var(--teks-kuat)">Aktif per kategori <span class="ringkas-baris">— centang sekali untuk satu kategori</span></summary><div class="kat-daftar" style="margin-top:12px">' +
          kat.map(function (k) { return '<div class="kat-baris"><div><b>' + esc(k.nama) + '</b><small>' + k.aktif + ' dari ' + k.total + ' aktif</small></div><label class="saklar" aria-label="Aktifkan semua soal ' + esc(k.nama) + '"><input type="checkbox" data-kat-aktif="' + esc(k.nama) + '"' + (k.aktif === k.total ? ' checked' : '') + '><span></span></label></div>'; }).join('') + '</div></details>' +
          '<div class="saring"><input type="search" id="cariSoal" placeholder="Cari pertanyaan atau ID…" value="' + esc(h.cari || '') + '" aria-label="Cari soal">' +
          '<select data-f="kat" aria-label="Kategori">' + opsiSelect(kat.map(function (k) { return k.nama; }), h.kat || '', 'Semua kategori') + '</select>' +
          '<select data-f="kes" aria-label="Kesulitan">' + opsiSelect([['mudah', 'Mudah'], ['sedang', 'Sedang'], ['sulit', 'Sulit']], h.kes || '', 'Semua kesulitan') + '</select>' +
          '<select data-f="st" aria-label="Status">' + opsiSelect([['aktif', 'Aktif'], ['nonaktif', 'Nonaktif']], h.st || '', 'Aktif & nonaktif') + '</select></div>' +
          '<div id="bilahMassal"></div><div class="ringkas-baris" id="jumlahSoal"></div><div class="tabel-wadah" id="daftarSoal"></div><div class="lebih-banyak" id="lebihSoal"></div>';
        $('#panelKat', ctx.el).addEventListener('toggle', function (e) { h.bukaKat = e.target.open; });
        function tersaring() {
          var c = (h.cari || '').toLowerCase();
          return soal.filter(function (s) {
            return (!h.kat || s.kategori === h.kat) && (!h.kes || s.kesulitan === h.kes) && (!h.st || (h.st === 'aktif') === s.aktif) &&
              (!c || String(s.pertanyaan).toLowerCase().indexOf(c) >= 0 || String(s.id).toLowerCase() === c);
          });
        }
        function gambarDaftar() {
          var f = tersaring(), batas = h.tampil || 60, tampil = f.slice(0, batas), nPilih = Object.keys(h.pilih).length;
          $('#jumlahSoal', ctx.el).textContent = 'Menampilkan ' + tampil.length + ' dari ' + f.length + ' soal' + (f.length !== soal.length ? ' (tersaring dari ' + soal.length + ')' : '');
          $('#daftarSoal', ctx.el).innerHTML = tampil.length ? tampil.map(function (s, i) {
            return '<div class="soal-baris' + (s.aktif ? '' : ' nonaktif') + '"><input type="checkbox" class="cek-baris" data-pilih="' + esc(s.id) + '"' + (h.pilih[s.id] ? ' checked' : '') + ' aria-label="Pilih soal ' + esc(s.id) + '">' +
              '<div class="teks-soal"><p>' + esc(s.pertanyaan) + '</p><div class="meta"><b>' + esc(s.id) + '</b><span>#' + s.urutan + '</span><span class="chip">' + esc(s.kategori) + '</span><span class="chip ' + (s.kesulitan === 'sulit' ? 'merah' : s.kesulitan === 'sedang' ? 'kuning' : 'hijau') + '">' + esc(s.kesulitan) + '</span><span class="chip biru">Kunci ' + esc(s.kunci) + '</span>' + (s.gambar ? '<span class="chip">' + ikon('gambar', 13) + 'Gambar</span>' : '') + '</div></div>' +
              '<div class="kanan"><label class="saklar" aria-label="Soal ' + esc(s.id) + ' aktif"><input type="checkbox" data-aktif="' + esc(s.id) + '"' + (s.aktif ? ' checked' : '') + '><span></span></label>' +
              '<div class="tombol-mini-baris"><button class="tmb" type="button" data-naik="' + esc(s.id) + '" aria-label="Naikkan urutan"' + (i === 0 && !h.cari && !h.kat ? ' disabled' : '') + '>' + ikon('atas') + '</button><button class="tmb" type="button" data-turun="' + esc(s.id) + '" aria-label="Turunkan urutan">' + ikon('bawah') + '</button>' +
              '<button class="tmb" type="button" data-ubah="' + esc(s.id) + '" aria-label="Ubah soal">' + ikon('pensil') + '</button><button class="tmb" type="button" data-hapus="' + esc(s.id) + '" aria-label="Hapus soal">' + ikon('hapus') + '</button></div></div></div>';
          }).join('') : '<div class="kosong">' + Maskot.svg('mikir', 80) + '<p>Tidak ada soal yang cocok dengan saringan.</p></div>';
          $('#lebihSoal', ctx.el).innerHTML = f.length > tampil.length ? '<button class="tombol putih kecil" type="button" id="tLebih">Tampilkan ' + Math.min(60, f.length - tampil.length) + ' lagi</button>' : '';
          $('#bilahMassal', ctx.el).innerHTML = nPilih ? '<div class="bilah-massal"><span>' + nPilih + ' soal dipilih</span><button class="tombol kecil" type="button" data-massal="aktif">Aktifkan</button><button class="tombol putih kecil" type="button" data-massal="nonaktif">Nonaktifkan</button><button class="tombol merah kecil" type="button" data-massal="hapus">Hapus</button><button class="tombol hantu kecil" type="button" data-massal="batal">Batal</button></div>' : '';
        }
        gambarDaftar();
        $('#cariSoal', ctx.el).addEventListener('input', QI.debounce(function (e) { h.cari = e.target.value.trim(); h.tampil = 60; gambarDaftar(); }, 150));
        ctx.el.addEventListener('change', function (e) {
          var t = e.target, f = t.getAttribute('data-f');
          if (f) { h[f] = t.value; h.tampil = 60; return gambarDaftar(); }
          if (t.hasAttribute('data-pilih')) { var id = t.getAttribute('data-pilih'); if (t.checked) h.pilih[id] = 1; else delete h.pilih[id]; return gambarDaftar(); }
          if (t.hasAttribute('data-aktif')) {
            var sid = t.getAttribute('data-aktif'), ya = t.checked;
            ubahSoalLokal(function (d) { d.forEach(function (x) { if (x.id === sid) x.aktif = ya; }); });
            gambarDaftar();
            return tulis('soal.aktif', { ids: [sid], aktif: ya }).catch(function (er) { QI.toast(er.message, 'galat'); Router.tampilkan({ diam: true }); });
          }
          if (t.hasAttribute('data-kat-aktif')) {
            var k = t.getAttribute('data-kat-aktif'), y = t.checked;
            ubahSoalLokal(function (d) { d.forEach(function (x) { if (x.kategori === k) x.aktif = y; }); });
            ctx.render();
            return tulis('soal.aktif', { kategori: k, aktif: y }).then(function (r) { QI.toast(r.diubah + ' soal ' + k + (y ? ' diaktifkan' : ' dinonaktifkan'), 'sukses'); }).catch(function (er) { QI.toast(er.message, 'galat'); Router.tampilkan({ diam: true }); });
          }
        });
        ctx.el.addEventListener('click', function (e) {
          var b = e.target.closest('button');
          if (!b) return;
          if (b.id === 'tLebih') { h.tampil = (h.tampil || 60) + 60; return gambarDaftar(); }
          var aksi = b.getAttribute('data-aksi');
          if (aksi === 'tambah') return bukaFormSoal(null, soal);
          if (aksi === 'impor') return bukaImpor();
          if (aksi === 'kategori') return bukaKategori();
          if (aksi === 'patokan') return bukaPatokan();
          if (aksi === 'ekspor') return Ekspor.csv(['id', 'kategori', 'kesulitan', 'pertanyaan', 'opsi_a', 'opsi_b', 'opsi_c', 'opsi_d', 'kunci', 'penjelasan', 'aktif', 'urutan'],
            soal.map(function (s) { return [s.id, s.kategori, s.kesulitan, s.pertanyaan, s.opsi_a, s.opsi_b, s.opsi_c, s.opsi_d, s.kunci, s.penjelasan, s.aktif ? 'TRUE' : 'FALSE', s.urutan]; }), 'bank-soal-k3-' + QI.hariIni() + '.csv');
          var cari = function (id) { return soal.filter(function (s) { return s.id === id; })[0]; };
          if (b.hasAttribute('data-ubah')) return bukaFormSoal(cari(b.getAttribute('data-ubah')), soal);
          if (b.hasAttribute('data-hapus')) return hapusSoal([b.getAttribute('data-hapus')], h);
          if (b.hasAttribute('data-naik') || b.hasAttribute('data-turun')) {
            var id = b.getAttribute('data-naik') || b.getAttribute('data-turun'), arah = b.hasAttribute('data-naik') ? -1 : 1;
            var f = tersaring(), i = f.map(function (s) { return s.id; }).indexOf(id), tetangga = f[i + arah];
            if (!tetangga) return;
            var urut = soal.map(function (s) { return s.id; }), a = urut.indexOf(id), c = urut.indexOf(tetangga.id);
            urut[a] = tetangga.id; urut[c] = id;
            ubahSoalLokal(function (d) { var pos = {}; urut.forEach(function (x, j) { pos[x] = j + 1; }); d.forEach(function (x) { x.urutan = pos[x.id]; }); });
            antreUrutan = urut;
            kirimUrutan();
            return ctx.render();
          }
          var m = b.getAttribute('data-massal');
          if (m === 'batal') { h.pilih = {}; return gambarDaftar(); }
          if (m === 'hapus') return hapusSoal(Object.keys(h.pilih), h);
          if (m === 'aktif' || m === 'nonaktif') {
            var ids = Object.keys(h.pilih), ya = m === 'aktif';
            A.tombolMuat(b, true);
            return tulis('soal.aktif', { ids: ids, aktif: ya }).then(function (r) { h.pilih = {}; QI.toast(r.diubah + ' soal ' + (ya ? 'diaktifkan' : 'dinonaktifkan'), 'sukses'); }).catch(function (er) { A.tombolMuat(b, false); QI.toast(er.message, 'galat'); });
          }
        });
      });
    }
  });
  /* ---------- Kelola kategori: tambah, ganti nama, hapus (pindahkan / hapus soalnya) ---------- */
  /* ---------- Patokan soal (superadmin): kembalikan bank soal yang diubah-ubah admin ---------- */
  function bukaPatokan() {
    var l = QI.bukaLembar('<h3>Patokan bank soal</h3><p class="ket">Patokan adalah salinan cadangan bank soal. Bila admin (mis. akun demo) mengubah, menghapus, atau menambah soal dan kategori, Anda bisa mengembalikan semuanya ke patokan kapan saja. Hasil peserta tidak ikut berubah.</p>' +
      '<div id="isiPatokan"><div class="kerangka" style="height:90px"></div></div>' +
      '<div class="aksi"><button class="tombol putih kecil" type="button" data-tutup>Tutup</button><button class="tombol putih kecil" type="button" id="pJadikan">Jadikan patokan</button><button class="tombol kecil merah" type="button" id="pPulihkan" disabled>Kembalikan ke patokan</button></div>', { label: 'Patokan bank soal' });
    function muat() {
      return QI.Data.ambil('patokan.status', {}, { paksa: true }).then(function (st) {
        var el = $('#isiPatokan', l.el);
        if (!el) return;
        $('#pPulihkan', l.el).disabled = !st.ada || st.sama;
        if (!st.ada) { el.innerHTML = '<div class="kotak-pesan kuning">Belum ada patokan. Klik <b>Jadikan patokan</b> untuk menyimpan bank soal saat ini sebagai patokan.</div>'; return; }
        var b = st.beda || {};
        el.innerHTML = '<dl class="kv"><dt>Patokan dibuat</dt><dd>' + esc(String(st.waktu).replace('T', ' ').slice(0, 16)) + ' oleh ' + esc(st.oleh || '-') + '</dd><dt>Isi patokan</dt><dd>' + st.jumlah + ' soal</dd></dl>' +
          (st.sama ? '<div class="kotak-pesan ok">' + ikon('cek', 16) + ' Bank soal sama persis dengan patokan.</div>'
            : '<div class="kotak-pesan kuning"><b>Bank soal berbeda dari patokan:</b> ' + [b.diubah ? b.diubah + ' soal diubah' : '', b.dihapus ? b.dihapus + ' soal dihapus' : '', b.ditambah ? b.ditambah + ' soal baru' : '', st.kategori_beda ? 'daftar kategori berubah' : ''].filter(Boolean).join(', ') + '.</div>');
      }).catch(function (er) { var el = $('#isiPatokan', l.el); if (el) el.innerHTML = '<div class="kotak-pesan galat">' + esc(er.message) + '</div>'; });
    }
    muat();
    $('#pPulihkan', l.el).onclick = function () {
      var b = this;
      QI.konfirmasi({ judul: 'Kembalikan bank soal ke patokan?', pesan: 'Semua perubahan soal dan kategori sejak patokan dibuat akan dibatalkan. Soal yang ditambahkan setelah patokan akan hilang.', ya: 'Kembalikan', bahaya: true }).then(function (ya) {
        if (!ya) return;
        A.tombolMuat(b, true);
        tulis('patokan.pulihkan', {}).then(function (r) { A.tombolMuat(b, false); QI.toast('Bank soal dikembalikan ke patokan (' + r.jumlah + ' soal)', 'sukses', 3500); muat(); })
          .catch(function (er) { A.tombolMuat(b, false); QI.toast(er.message, 'galat', 5000); });
      });
    };
    $('#pJadikan', l.el).onclick = function () {
      var b = this;
      QI.konfirmasi({ judul: 'Jadikan bank soal saat ini sebagai patokan?', pesan: 'Patokan lama diganti. Lakukan ini setelah Anda sendiri selesai menyunting soal, sebelum akun demo dipakai.', ya: 'Jadikan patokan' }).then(function (ya) {
        if (!ya) return;
        A.tombolMuat(b, true);
        tulis('patokan.simpan', {}).then(function (r) { A.tombolMuat(b, false); QI.toast('Patokan disimpan (' + r.jumlah + ' soal)', 'sukses'); muat(); })
          .catch(function (er) { A.tombolMuat(b, false); QI.toast(er.message, 'galat', 5000); });
      });
    };
  }
  function bukaKategori() {
    var l = QI.bukaLembar('<h3>Kelola kategori</h3><p class="ket">Kategori kosong tetap tersimpan dan bisa dipilih saat menambah soal atau membuat sesi.</p>' +
      '<form class="tambah-kat" id="fKatBaru" novalidate><div class="isian" data-f="nama"><label for="katBaru" class="sr-only">Nama kategori baru</label><input id="katBaru" maxlength="60" placeholder="Nama kategori baru, mis. Ergonomi" autocomplete="off"><span class="galat"></span></div>' +
      '<button class="tombol kecil" type="submit" id="katTambah">' + ikon('plus', 16) + 'Tambah</button></form>' +
      '<ul class="daftar-kat" id="daftarKat"></ul><div class="aksi"><button class="tombol putih kecil" type="button" data-tutup>Tutup</button></div>', { label: 'Kelola kategori' });
    function gambar() {
      var ul = $('#daftarKat', l.el);
      if (!ul) return;
      ul.innerHTML = KAT_TERSIMPAN.length ? KAT_TERSIMPAN.map(function (k) {
        return '<li><div class="nm">' + esc(k.nama) + '<small>' + (k.jumlah ? k.jumlah + ' soal · ' + k.aktif + ' aktif' : 'Belum ada soal') + '</small></div>' +
          '<div class="ak"><button class="tmb" type="button" data-ganti="' + esc(k.nama) + '" aria-label="Ganti nama ' + esc(k.nama) + '">' + ikon('pensil') + '</button>' +
          '<button class="tmb" type="button" data-hapus-kat="' + esc(k.nama) + '" aria-label="Hapus kategori ' + esc(k.nama) + '">' + ikon('hapus') + '</button></div></li>';
      }).join('') : '<li><div class="nm">Belum ada kategori</div></li>';
    }
    function segarkan() { return QI.Data.ambil('kategori.list', {}, { paksa: true }).then(function (d) { KAT_TERSIMPAN = d || []; gambar(); }); }
    gambar();
    var f = $('#fKatBaru', l.el);
    f.onsubmit = function (e) {
      e.preventDefault();
      var nama = $('#katBaru', l.el).value.trim(), b = $('#katTambah', l.el);
      if (nama.length < 2) return A.tandaiGalat(f, { fields: { nama: 'Minimal 2 huruf' } });
      A.tombolMuat(b, true);
      tulis('kategori.simpan', { nama: nama }).then(function (r) {
        A.tombolMuat(b, false); A.tandaiGalat(f, {}); $('#katBaru', l.el).value = '';
        QI.toast('Kategori "' + r.nama + '" ditambahkan', 'sukses');
        return segarkan();
      }).catch(function (er) { A.tombolMuat(b, false); if (!A.tandaiGalat(f, er)) QI.toast(er.message, 'galat', 4000); });
    };
    l.el.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-ganti')) return gantiNama(b.getAttribute('data-ganti'));
      if (b.hasAttribute('data-hapus-kat')) return hapusKat(b.getAttribute('data-hapus-kat'));
    });
    function gantiNama(lama) {
      var g = QI.bukaLembar('<h3>Ganti nama kategori</h3><form class="form-grid" id="fGanti" novalidate><div class="isian" data-f="nama"><label for="katNama">Nama baru untuk "' + esc(lama) + '"</label><input id="katNama" maxlength="60" value="' + esc(lama) + '" autofocus><span class="bantuan">Semua soal dan sesi yang memakai kategori ini ikut diganti.</span><span class="galat"></span></div>' +
        '<div class="aksi"><button class="tombol putih kecil" type="button" data-tutup>Batal</button><button class="tombol kecil" type="submit" id="katGantiOk">Simpan</button></div></form>', { label: 'Ganti nama kategori' });
      var fg = $('#fGanti', g.el);
      fg.onsubmit = function (e) {
        e.preventDefault();
        var baru = $('#katNama', g.el).value.trim(), b = $('#katGantiOk', g.el);
        if (baru === lama) return g.tutup();
        A.tombolMuat(b, true);
        tulis('kategori.simpan', { nama_lama: lama, nama: baru }).then(function (r) {
          g.tutup(); QI.toast('Kategori diganti menjadi "' + r.nama + '"' + (r.soal_diubah ? ' (' + r.soal_diubah + ' soal)' : ''), 'sukses');
          return segarkan();
        }).catch(function (er) { A.tombolMuat(b, false); if (!A.tandaiGalat(fg, er)) QI.toast(er.message, 'galat', 4000); });
      };
    }
    function hapusKat(nama) {
      var k = KAT_TERSIMPAN.filter(function (x) { return x.nama === nama; })[0] || { nama: nama, jumlah: 0 };
      var lain = KAT_TERSIMPAN.filter(function (x) { return x.nama !== nama; });
      if (!k.jumlah) {
        return QI.konfirmasi({ judul: 'Hapus kategori "' + nama + '"?', pesan: 'Kategori ini belum berisi soal.', ya: 'Hapus', bahaya: true }).then(function (ya) {
          if (!ya) return;
          tulis('kategori.hapus', { nama: nama }).then(function () { QI.toast('Kategori dihapus', 'sukses'); return segarkan(); }).catch(function (er) { QI.toast(er.message, 'galat', 5000); });
        });
      }
      var g = QI.bukaLembar('<h3>Hapus kategori "' + esc(nama) + '"</h3><p>Kategori ini berisi <b>' + k.jumlah + ' soal</b>. Apa yang dilakukan dengan soal-soalnya?</p>' +
        '<div class="pilih-hapus">' +
        (lain.length ? '<label class="opsi"><input type="radio" name="nasib" value="pindah" checked><span><b>Pindahkan soal</b> ke kategori: <select id="katTujuan" aria-label="Kategori tujuan">' + lain.map(function (x) { return '<option>' + esc(x.nama) + '</option>'; }).join('') + '</select></span></label>' : '') +
        '<label class="opsi"><input type="radio" name="nasib" value="hapus"' + (lain.length ? '' : ' checked') + '><span><b>Hapus juga ' + k.jumlah + ' soalnya</b><br><small>Hasil peserta yang sudah ada tetap menyimpan salinan soal.</small></span></label></div>' +
        '<div class="aksi"><button class="tombol putih kecil" type="button" data-tutup>Batal</button><button class="tombol kecil merah" type="button" id="katHapusOk">Hapus kategori</button></div>', { label: 'Hapus kategori' });
      $('#katHapusOk', g.el).onclick = function () {
        var b = this, nasib = ($('input[name="nasib"]:checked', g.el) || {}).value, payload = { nama: nama };
        if (nasib === 'pindah') payload.pindah_ke = $('#katTujuan', g.el).value; else payload.hapus_soal = true;
        A.tombolMuat(b, true);
        tulis('kategori.hapus', payload).then(function (r) {
          g.tutup(); QI.toast(r.dipindah ? r.dipindah + ' soal dipindah, kategori dihapus' : 'Kategori dan ' + r.dihapus + ' soal dihapus', 'sukses');
          return segarkan();
        }).catch(function (er) { A.tombolMuat(b, false); QI.toast(er.message, 'galat', 6000); });
      };
    }
  }
  function hapusSoal(ids, h) {
    QI.konfirmasi({ judul: 'Hapus ' + ids.length + ' soal?', pesan: 'Soal dihapus dari bank soal. Hasil peserta yang sudah ada tetap menyimpan salinan soalnya. Bila ragu, nonaktifkan saja.', ya: 'Hapus', bahaya: true })
      .then(function (ya) { if (ya) tulis('soal.hapus', { ids: ids }).then(function (r) { h.pilih = {}; QI.toast(r.terhapus + ' soal dihapus', 'sukses'); }).catch(function (er) { QI.toast(er.message, 'galat'); }); });
  }
  /* Kecilkan gambar di browser (maks 1200 px, JPEG) sebelum diunggah ke Google Drive */
  function kecilkanGambar(file) {
    return new Promise(function (ok, gagal) {
      if (!file || !/^image\//.test(file.type)) return gagal(new Error('Pilih berkas gambar (JPG, PNG, atau WebP).'));
      if (file.size > 20e6) return gagal(new Error('Gambar terlalu besar (maks 20 MB).'));
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var maks = 1200, sk = Math.min(1, maks / Math.max(img.naturalWidth, img.naturalHeight));
        var lw = Math.max(1, Math.round(img.naturalWidth * sk)), lh = Math.max(1, Math.round(img.naturalHeight * sk));
        var c = document.createElement('canvas'); c.width = lw; c.height = lh;
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, lw, lh); g.drawImage(img, 0, 0, lw, lh);
        var q = 0.85, data = c.toDataURL('image/jpeg', q);
        while (data.length > 1.9e6 && q > 0.45) { q -= 0.1; data = c.toDataURL('image/jpeg', q); }
        ok({ data: data.split(',')[1], tipe: 'image/jpeg', pratinjau: data });
      };
      img.onerror = function () { URL.revokeObjectURL(url); gagal(new Error('Gambar tidak bisa dibaca. Coba format JPG atau PNG.')); };
      img.src = url;
    });
  }
  function bukaFormSoal(s, semua) {
    var d = s || { kategori: '', kesulitan: 'sedang', pertanyaan: '', kunci: 'A', penjelasan: '', aktif: true, gambar: '', gambar_url: '' };
    var kat = kategoriAktif(semua).map(function (k) { return k.nama; }), benar = '', salah = ['', '', ''];
    if (s) {
      var kk = String(s.kunci || 'A').toLowerCase();
      benar = s['opsi_' + kk] || '';
      salah = ['a', 'b', 'c', 'd'].filter(function (x) { return x !== kk; }).map(function (x) { return s['opsi_' + x] || ''; });
    }
    var gbr = { id: d.gambar || '', url: d.gambar_url || '', lokal: '' }, sibukAi = null, sibukGambar = false;
    var l = QI.bukaLembar('<h3>' + (s ? 'Ubah soal ' + esc(s.id) : 'Tambah soal') + '</h3><form class="form-grid" id="formSoal" novalidate>' +
      '<div class="dua" style="display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))"><div class="isian" data-f="kategori"><label for="qKat">Kategori</label><input id="qKat" list="daftarKat" value="' + esc(d.kategori) + '" maxlength="60" placeholder="Pilih atau ketik kategori baru"><datalist id="daftarKat">' + kat.map(function (k) { return '<option value="' + esc(k) + '">'; }).join('') + '</datalist><span class="galat"></span></div>' +
      '<div class="isian" data-f="kesulitan"><label for="qKes">Tingkat kesulitan</label><select id="qKes">' + opsiSelect([['mudah', 'Mudah'], ['sedang', 'Sedang'], ['sulit', 'Sulit']], d.kesulitan) + '</select><span class="galat"></span></div></div>' +
      '<div class="isian" data-f="pertanyaan"><label for="qTanya">Pertanyaan</label><textarea id="qTanya" maxlength="600" autofocus>' + esc(d.pertanyaan) + '</textarea><span class="galat"></span></div>' +
      '<div class="isian" data-f="gambar"><span class="label">Gambar soal <small style="color:var(--teks-lemah);font-weight:700">(opsional)</small></span><div id="qGambar"></div><input type="file" id="qBerkas" accept="image/jpeg,image/png,image/webp,image/*" hidden><span class="galat"></span></div>' +
      '<div class="isian" data-f="jawaban_benar"><label for="qBenar">Jawaban benar</label><div class="opsi-tanda benar"><span class="tanda" aria-hidden="true">' + ikon('cek', 18) + '</span><input id="qBenar" value="' + esc(benar) + '" maxlength="300" placeholder="Tulis jawaban yang benar"></div><span class="galat"></span></div>' +
      '<div class="isian"><div class="kepala-salah"><span class="label">Pilihan salah (pengecoh)</span><button class="tombol putih kecil" type="button" id="qAi">' + ikon('ajaib', 16) + '<span>' + (salah.join('') ? 'Buat ulang' : 'Buat otomatis') + '</span></button></div>' +
      '<span class="bantuan" id="qAiKet">Dibuat otomatis oleh AI setelah pertanyaan dan jawaban benar diisi. Periksa, lalu ubah bila perlu.</span></div>' +
      [0, 1, 2].map(function (i) { return '<div class="isian" data-f="opsi_salah_' + (i + 1) + '"><div class="opsi-tanda salah"><span class="tanda" aria-hidden="true">' + ikon('x', 16) + '</span><input id="qSalah' + i + '" value="' + esc(salah[i]) + '" maxlength="300" aria-label="Pilihan salah ' + (i + 1) + '" placeholder="Diisi otomatis…"></div><span class="galat"></span></div>'; }).join('') +
      '<div class="isian" data-f="penjelasan"><label for="qJelas">Penjelasan <small style="color:var(--teks-lemah);font-weight:700">(opsional, tampil di koreksi peserta)</small></label><textarea id="qJelas" maxlength="800">' + esc(d.penjelasan) + '</textarea><span class="galat"></span></div>' +
      '<label class="centang"><input type="checkbox" id="qAktif"' + (d.aktif ? ' checked' : '') + '><span>Aktif (bisa muncul di kuis)</span></label>' +
      '<div class="aksi"><button class="tombol putih kecil" type="button" data-tutup>Batal</button><button class="tombol kecil" type="submit" id="qSimpan">Simpan soal</button></div></form>', { label: 'Form soal' });
    l.el.classList.add('lebar');
    var form = $('#formSoal', l.el), inSalah = [0, 1, 2].map(function (i) { return $('#qSalah' + i, l.el); });
    var nilai = function (id) { return $(id, l.el).value.trim(); };

    /* ----- Gambar ----- */
    function gambarKotak() {
      var src = gbr.lokal || gbr.url, el = $('#qGambar', l.el);
      el.innerHTML = src ? '<div class="pratinjau-gambar' + (sibukGambar ? ' sibuk' : '') + '"><img src="' + esc(src) + '" alt="Gambar soal">' + (sibukGambar ? '<span class="lencana">Mengunggah…</span>' : '') +
        '<div class="baris-aksi"><button class="tombol putih kecil" type="button" data-g="pilih"' + (sibukGambar ? ' disabled' : '') + '>' + ikon('gambar', 16) + 'Ganti</button><button class="tombol hantu kecil" type="button" data-g="hapus"' + (sibukGambar ? ' disabled' : '') + '>' + ikon('hapus', 16) + 'Hapus</button></div></div>'
        : '<button class="kotak-unggah" type="button" data-g="pilih">' + ikon('gambar', 26) + '<b>Tambah gambar</b><small>JPG / PNG, otomatis dikecilkan. Tampil di atas pilihan jawaban.</small></button>';
    }
    $('#qGambar', l.el).onclick = function (e) {
      var b = e.target.closest('[data-g]');
      if (!b) return;
      if (b.getAttribute('data-g') === 'pilih') return $('#qBerkas', l.el).click();
      gbr = { id: '', url: '', lokal: '' }; gambarKotak();
    };
    $('#qBerkas', l.el).onchange = function (e) {
      var f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      kecilkanGambar(f).then(function (k) {
        var lama = gbr;
        gbr = { id: '', url: '', lokal: k.pratinjau }; sibukGambar = true; gambarKotak();
        return QI.T('soal.unggahGambar', { data: k.data, tipe: k.tipe }).then(function (r) {
          sibukGambar = false; gbr = { id: r.id, url: r.url, lokal: k.pratinjau }; gambarKotak();
        }, function (er) { sibukGambar = false; gbr = lama; gambarKotak(); throw er; });
      }).catch(function (er) { QI.toast(er.message, 'galat', 4000); });
    };
    gambarKotak();

    /* ----- Pilihan salah otomatis (AI Gemini / bank soal) ----- */
    function adaKosong() { return inSalah.some(function (x) { return !x.value.trim(); }); }
    function buatOpsi(ulang) {
      if (sibukAi) return sibukAi;
      var g = {};
      if (nilai('#qTanya').length < 5) g.pertanyaan = 'Tulis pertanyaannya dulu';
      if (!nilai('#qBenar')) g.jawaban_benar = 'Tulis jawaban benarnya dulu';
      if (Object.keys(g).length) { A.tandaiGalat(form, { fields: g }); return Promise.reject(new Error('lengkapi')); }
      var tb = $('#qAi', l.el), ket = $('#qAiKet', l.el);
      tb.disabled = true; tb.classList.add('memuat');
      inSalah.forEach(function (x) { x.closest('.opsi-tanda').classList.add('mengisi'); });
      ket.className = 'bantuan'; ket.textContent = 'Menyusun pilihan salah…';
      var hindari = ulang ? inSalah.map(function (x) { return x.value.trim(); }).filter(String) : [];
      sibukAi = QI.T('soal.opsiAI', { pertanyaan: nilai('#qTanya'), jawaban: nilai('#qBenar'), kategori: nilai('#qKat'), kesulitan: $('#qKes', l.el).value, gambar: gbr.id, hindari: hindari }, { diam: true })
        .then(function (r) {
          r.opsi.forEach(function (o, i) { if (inSalah[i]) inSalah[i].value = o; });
          ket.className = 'bantuan ' + (r.sumber === 'ai' ? 'ok' : 'peringatan');
          ket.textContent = r.sumber === 'ai' ? '✨ Dibuat AI Gemini. Periksa dulu, ubah bila kurang pas.' + (r.pesan ? ' ' + r.pesan : '') : r.pesan || 'Diambil dari bank soal. Mohon diperiksa.';
          $('span', tb).textContent = 'Buat ulang';
          return r;
        }, function (er) { ket.className = 'bantuan peringatan'; ket.textContent = er.message; throw er; })
        .then(function (r) { selesaiAi(); return r; }, function (er) { selesaiAi(); throw er; });
      function selesaiAi() { sibukAi = null; tb.disabled = false; tb.classList.remove('memuat'); inSalah.forEach(function (x) { x.closest('.opsi-tanda').classList.remove('mengisi'); }); }
      return sibukAi;
    }
    $('#qAi', l.el).onclick = function () { buatOpsi(!adaKosong()).catch(function () { }); };
    var otomatis = function () { if (adaKosong() && !inSalah.some(function (x) { return x.value.trim(); }) && nilai('#qTanya').length >= 5 && nilai('#qBenar')) buatOpsi(false).catch(function () { }); };
    $('#qBenar', l.el).addEventListener('change', otomatis);
    $('#qTanya', l.el).addEventListener('change', otomatis);

    /* ----- Simpan ----- */
    form.onsubmit = function (e) {
      e.preventDefault();
      if (sibukGambar) return QI.toast('Tunggu sampai gambar selesai diunggah');
      var tb = $('#qSimpan', l.el);
      A.tombolMuat(tb, true);
      Promise.resolve(adaKosong() ? buatOpsi(false) : null).then(function () {
        var data = {
          kategori: nilai('#qKat'), kesulitan: $('#qKes', l.el).value, pertanyaan: nilai('#qTanya'), jawaban_benar: nilai('#qBenar'),
          opsi_salah: inSalah.map(function (x) { return x.value.trim(); }), penjelasan: nilai('#qJelas'), aktif: $('#qAktif', l.el).checked, gambar: gbr.id
        };
        if (s) data.id = s.id;
        return A.simpanLatar(l, function () { return tulis('soal.simpan', { soal: data }); }, s ? 'Menyimpan perubahan soal…' : 'Menambahkan soal…')
          .then(function (r) { QI.toast(s ? 'Soal ' + r.id + ' diperbarui' : 'Soal ' + r.id + ' ditambahkan', 'sukses'); });
      }).catch(function (er) {
        A.tombolMuat(tb, false);
        if (er.message === 'lengkapi') return;
        if (!A.tandaiGalat(form, er)) QI.toast(er.message, 'galat', 4000);
      });
    };
  }
  function bukaImpor() {
    var rows = null;
    var l = QI.bukaLembar('<h3>Impor soal dari CSV</h3><p style="font-size:14px">Kolom wajib: <b>kategori, kesulitan, pertanyaan, opsi_a, opsi_b, opsi_c, opsi_d, kunci</b>. Opsional: <b>id, penjelasan, aktif</b>. Soal dengan ID atau teks pertanyaan yang sama akan diperbarui, bukan digandakan.</p>' +
      '<div class="baris-aksi"><button class="tombol putih kecil" type="button" id="iTemplate">' + ikon('unduh', 16) + 'Unduh template</button></div>' +
      '<div class="isian"><label for="iBerkas">Pilih berkas .csv</label><input id="iBerkas" type="file" accept=".csv,text/csv"></div><div id="iHasil"></div>' +
      '<div class="aksi"><button class="tombol putih kecil" type="button" data-tutup>Tutup</button><button class="tombol kecil" type="button" id="iJalankan" disabled>Impor sekarang</button></div>', { label: 'Impor soal' });
    l.el.classList.add('lebar');
    $('#iTemplate', l.el).onclick = function () {
      Ekspor.csv(['id', 'kategori', 'kesulitan', 'pertanyaan', 'opsi_a', 'opsi_b', 'opsi_c', 'opsi_d', 'kunci', 'penjelasan', 'aktif'],
        [['', 'APD', 'mudah', 'Contoh: helm pengaman melindungi bagian tubuh?', 'Kaki', 'Tangan', 'Kepala', 'Mata', 'C', 'Helm melindungi kepala dari benda jatuh.', 'TRUE']], 'template-bank-soal.csv');
    };
    $('#iBerkas', l.el).onchange = function (e) {
      var f = e.target.files[0], out = $('#iHasil', l.el), tb = $('#iJalankan', l.el);
      tb.disabled = true; rows = null;
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        var p = Ekspor.bacaCsv(r.result), wajib = ['kategori', 'pertanyaan', 'opsi_a', 'opsi_b', 'opsi_c', 'opsi_d', 'kunci'];
        var kurang = wajib.filter(function (k) { return p.kepala.indexOf(k) < 0; });
        if (kurang.length) { out.innerHTML = '<div class="kotak-pesan galat">Kolom belum ada: ' + esc(kurang.join(', ')) + '</div>'; return; }
        if (!p.data.length) { out.innerHTML = '<div class="kotak-pesan galat">Berkas tidak berisi baris soal.</div>'; return; }
        out.innerHTML = '<div class="kotak-pesan info">Memeriksa ' + p.data.length + ' baris…</div>';
        T('soal.impor', { rows: p.data, dryRun: true }).then(function (x) {
          rows = p.data;
          out.innerHTML = '<div class="kotak-pesan ' + (x.tidakValid ? 'kuning' : 'ok') + '"><b>Hasil pemeriksaan (belum disimpan)</b><br>' + x.ditambah + ' soal baru · ' + x.diperbarui + ' diperbarui · ' + x.dilewati + ' sama/ganda dilewati · ' + x.tidakValid + ' tidak valid' +
            (x.contohGalat.length ? '<ul style="margin:6px 0 0;padding-left:18px">' + x.contohGalat.map(function (g) { return '<li>Baris ' + g.baris + ': ' + esc(g.galat) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
          tb.disabled = !(x.ditambah + x.diperbarui);
          tb.textContent = 'Impor ' + (x.ditambah + x.diperbarui) + ' soal';
        }).catch(function (er) { out.innerHTML = '<div class="kotak-pesan galat">' + esc(er.message) + '</div>'; });
      };
      r.readAsText(f, 'utf-8');
    };
    $('#iJalankan', l.el).onclick = function () {
      var tb = this;
      A.tombolMuat(tb, true);
      tulis('soal.impor', { rows: rows, dryRun: false }).then(function (x) { l.tutup(); QI.toast(x.ditambah + ' ditambah, ' + x.diperbarui + ' diperbarui', 'sukses', 3500); })
        .catch(function (er) { A.tombolMuat(tb, false); QI.toast(er.message, 'galat'); });
    };
  }

  /* ================= HASIL PESERTA ================= */
  function pHasil(h) { var r = rentang(h), o = { dari: r.dari, sampai: r.sampai, id_sesi: h.id_sesi || '' }; if (h.status === 'terhapus') o.terhapus = true; return o; }
  Router.daftar('hasil', {
    muat: function (q, h) { return [['hasil.list', pHasil(h)], ['sesi.list', {}]]; },
    render: function (ctx) {
      var h = ctx.hst;
      if (ctx.q.sesi && h._dariQ !== ctx.q.sesi) { h.id_sesi = ctx.q.sesi; h._dariQ = ctx.q.sesi; }
      var p = pHasil(h);
      return Promise.all([Q('hasil.list', p), Q('sesi.list', {})]).then(function (r) {
        if (ctx.basi()) return;
        var d = r[0], sesi = r[1], posisi = {};
        d.baris.forEach(function (x) { if (x.posisi) posisi[x.posisi] = 1; });
        ctx.el.innerHTML = kepala('Hasil Peserta', 'Periode ' + QI.tglPanjang(d.dari) + ' – ' + QI.tglPanjang(d.sampai) + ' · percobaan terakhir tiap peserta per sesi',
          '<button class="tombol putih kecil" type="button" data-ekspor="xlsx">' + ikon('unduh', 16) + 'Excel</button><button class="tombol putih kecil" type="button" data-ekspor="pdf">' + ikon('unduh', 16) + 'PDF</button>' + tombolSegar()) +
          '<div class="saring">' + segmenRentang(h, true) + '<select data-f="id_sesi" aria-label="Sesi">' + opsiSelect(sesi.map(function (s) { return [s.id, s.nama_sesi]; }), h.id_sesi || '', 'Semua sesi') + '</select></div>' +
          '<div class="saring"><input type="search" id="cariHasil" placeholder="Cari nama, email, atau NIK…" value="' + esc(h.cari || '') + '" aria-label="Cari peserta">' +
          '<select data-f="status" aria-label="Status">' + opsiSelect([['lulus', 'Lulus'], ['gagal', 'Belum lulus'], ['Berlangsung', 'Sedang mengerjakan'], ['Kedaluwarsa', 'Kedaluwarsa']].concat(A.Sesi.superadmin() ? [['terhapus', 'Terhapus (bisa dipulihkan)']] : []), h.status || '', 'Semua status') + '</select>' +
          '<select data-f="posisi" aria-label="Posisi">' + opsiSelect(Object.keys(posisi).sort(), h.posisi || '', 'Semua posisi') + '</select></div>' +
          '<div class="ringkas-baris" id="ringkasHasil"></div><div class="bilah-pilih" id="bilahPilih" hidden></div><div class="tabel-wadah"><table class="tabel"><thead><tr><th class="kol-pilih"><input type="checkbox" id="pilihSemuaHasil" aria-label="Pilih semua yang tampil"></th><th>Waktu</th><th>Peserta</th><th class="sembunyi-hp">Sesi</th><th class="angka sembunyi-hp">Percobaan</th><th class="angka">Skor</th><th class="sembunyi-hp">Email</th></tr></thead><tbody id="badanHasil"></tbody></table></div><div class="lebih-banyak" id="lebihHasil"></div>';
        function tersaring() {
          var c = (h.cari || '').toLowerCase();
          return d.baris.filter(function (x) {
            var st = h.status === 'terhapus' ? '' : h.status;
            var cocokStatus = !st || (st === 'lulus' ? x.status === 'Selesai' && x.lulus : st === 'gagal' ? x.status === 'Selesai' && !x.lulus : x.status === st);
            return cocokStatus && (!h.posisi || x.posisi === h.posisi) && (!c || (x.nama + ' ' + x.email + ' ' + x.nik).toLowerCase().indexOf(c) >= 0);
          });
        }
        function gambar() {
          var f = tersaring(), batas = h.tampil || 100, t = f.slice(0, batas), selesai = f.filter(function (x) { return x.status === 'Selesai'; }), lulus = selesai.filter(function (x) { return x.lulus; });
          $('#ringkasHasil', ctx.el).textContent = f.length + ' peserta · ' + lulus.length + ' lulus · rata-rata skor ' + (selesai.length ? Math.round(selesai.reduce(function (s, x) { return s + (x.skor || 0); }, 0) / selesai.length) : 0);
          $('#badanHasil', ctx.el).innerHTML = t.length ? t.map(function (x) {
            var pil = x.status !== 'Selesai' ? '<span class="skor-pil netral">' + (x.status === 'Berlangsung' ? '…' : '—') + '</span>' : '<span class="skor-pil ' + (x.lulus ? 'ya' : 'tidak') + '">' + x.skor + '</span>';
            return '<tr class="klik' + (pilih[x.id] ? ' terpilih' : '') + '" data-hasil="' + esc(x.id) + '" tabindex="0"><td class="kol-pilih"><input type="checkbox" data-pilih="' + esc(x.id) + '"' + (pilih[x.id] ? ' checked' : '') + ' aria-label="Pilih ' + esc(x.nama) + '"></td><td class="nowrap">' + QI.tglIndo(x.tanggal) + '<div class="kecil">' + esc(x.jam_mulai) + (x.jam_selesai ? '–' + esc(x.jam_selesai) : '') + '</div></td>' +
              '<td><b style="color:var(--teks-kuat)">' + esc(x.nama) + '</b><div class="kecil">' + esc(x.posisi) + '</div>' + (x.mengulang ? '<span class="chip biru" style="margin-top:4px">sedang mengulang</span>' : '') + (x.dihapus ? '<span class="chip merah" style="margin-top:4px">dihapus ' + esc(x.dihapus.oleh) + '</span>' : '') + '</td><td class="sembunyi-hp">' + esc(x.nama_sesi) + '</td>' +
              '<td class="angka sembunyi-hp">ke-' + x.percobaan_ke + (x.total_percobaan > 1 ? '<div class="kecil">' + x.total_percobaan + ' total</div>' : '') + '</td>' +
              '<td class="angka">' + pil + '<div class="kecil">' + (x.status === 'Selesai' ? (x.lulus ? 'Lulus' : 'Belum lulus') : esc(x.status)) + '</div></td><td class="sembunyi-hp kecil">' + esc(x.status_email || '-') + '</td></tr>';
          }).join('') : '<tr><td colspan="7"><div class="kosong">' + Maskot.svg('mikir', 72) + '<p>Belum ada hasil yang cocok.</p></div></td></tr>';
          gambarPilih(t);
          $('#lebihHasil', ctx.el).innerHTML = f.length > t.length ? '<button class="tombol putih kecil" type="button" id="tLebihHasil">Tampilkan ' + Math.min(100, f.length - t.length) + ' lagi</button>' : '';
        }
        /* Pilih beberapa hasil → hapus (atau pulihkan, untuk tampilan "Terhapus") sekaligus */
        var pilih = h.pilih = {}, modeTerhapus = h.status === 'terhapus';
        function gambarPilih(tampil) {
          var n = Object.keys(pilih).length, bil = $('#bilahPilih', ctx.el), semua = $('#pilihSemuaHasil', ctx.el);
          if (semua) semua.checked = tampil.length > 0 && tampil.every(function (x) { return pilih[x.id]; });
          bil.hidden = !n;
          bil.innerHTML = n ? '<b>' + n + ' dipilih</b><button class="tombol putih kecil" type="button" data-bilah="batal">Batal pilih</button>' +
            (modeTerhapus ? '<button class="tombol kecil" type="button" data-bilah="pulihkan">' + ikon('reset', 16) + 'Pulihkan</button>'
              : '<button class="tombol kecil merah" type="button" data-bilah="hapus">' + ikon('hapus', 16) + 'Hapus hasil</button>') : '';
        }
        gambar();
        pasangRentang(ctx);
        $('#cariHasil', ctx.el).addEventListener('input', QI.debounce(function (e) { h.cari = e.target.value.trim(); h.tampil = 100; gambar(); }, 150));
        ctx.el.addEventListener('change', function (e) {
          var f = e.target.getAttribute('data-f');
          if (!f) return;
          h[f] = e.target.value; h.tampil = 100;
          if (f === 'id_sesi' || f === 'status' && (e.target.value === 'terhapus' || modeTerhapus)) ctx.render(); else gambar();
        });
        ctx.el.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.hasAttribute('data-hasil')) bukaDetailHasil(e.target.getAttribute('data-hasil')); });
        ctx.el.addEventListener('click', function (e) {
          var cb = e.target.closest('[data-pilih]');
          if (cb) { if (cb.checked) pilih[cb.getAttribute('data-pilih')] = 1; else delete pilih[cb.getAttribute('data-pilih')]; cb.closest('tr').classList.toggle('terpilih', cb.checked); return gambarPilih(tersaring().slice(0, h.tampil || 100)); }
          if (e.target.id === 'pilihSemuaHasil') {
            tersaring().slice(0, h.tampil || 100).forEach(function (x) { if (e.target.checked) pilih[x.id] = 1; else delete pilih[x.id]; });
            return gambar();
          }
          if (e.target.closest('.kol-pilih')) { var c2 = e.target.closest('.kol-pilih').querySelector('input'); if (c2 && e.target !== c2) c2.click(); return; }
          var bl = e.target.closest('[data-bilah]');
          if (bl) {
            var aksiB = bl.getAttribute('data-bilah'), ids = Object.keys(pilih);
            if (aksiB === 'batal') { Object.keys(pilih).forEach(function (k) { delete pilih[k]; }); return gambar(); }
            if (aksiB === 'pulihkan') {
              A.tombolMuat(bl, true);
              return tulis('hasil.pulihkan', { ids: ids }).then(function (r) { QI.toast(r.dipulihkan + ' hasil dipulihkan', 'sukses'); }).catch(function (er) { A.tombolMuat(bl, false); QI.toast(er.message, 'galat', 4000); });
            }
            return konfirmasiHapusHasil(ids.length, true).then(function (semua) {
              if (semua === null) return;
              A.tombolMuat(bl, true);
              tulis('hasil.hapus', { ids: ids, semua_percobaan: semua }).then(function (r) { QI.toast(r.dihapus + ' hasil dihapus', 'sukses'); }).catch(function (er) { A.tombolMuat(bl, false); QI.toast(er.message, 'galat', 4000); });
            });
          }
          var tr = e.target.closest('[data-hasil]');
          if (tr) return bukaDetailHasil(tr.getAttribute('data-hasil'));
          if (e.target.closest('#tLebihHasil')) { h.tampil = (h.tampil || 100) + 100; return gambar(); }
          if (e.target.closest('[data-segarkan]')) return segarkan('hasil.list', p, ctx);
          var ek = e.target.closest('[data-ekspor]');
          if (ek) eksporHasil(ek.getAttribute('data-ekspor'), tersaring(), d, ek);
        });
      });
    }
  });
  function eksporHasil(jenis, baris, d, tombol) {
    if (!baris.length) return QI.toast('Tidak ada data untuk diunduh', 'galat');
    var judul = 'Hasil Kuis Induction K3 · ' + QI.tglPanjang(d.dari) + ' – ' + QI.tglPanjang(d.sampai), nama = 'hasil-induction-' + d.dari + '_' + d.sampai;
    var status = function (x) { return x.status === 'Selesai' ? (x.lulus ? 'Lulus' : 'Belum lulus') : x.status; };
    if (jenis === 'xlsx') {
      Ekspor.xlsx('Hasil Peserta', ['Tanggal', 'Jam mulai', 'Jam selesai', 'Durasi', 'Nama', 'Email', 'Posisi', 'NIK', 'Tempat lahir', 'Tanggal lahir', 'Sesi', 'Percobaan ke', 'Total percobaan', 'Status', 'Benar', 'Jumlah soal', 'Skor', 'Status email'],
        baris.map(function (x) { return [QI.tglIndo(x.tanggal), x.jam_mulai, x.jam_selesai, x.durasi_detik ? QI.durasi(x.durasi_detik) : '', x.nama, x.email, x.posisi, String(x.nik), x.tempat_lahir, QI.tglIndo(x.tanggal_lahir), x.nama_sesi, x.percobaan_ke, x.total_percobaan || 1, status(x), x.benar === null ? '' : x.benar, x.jumlah_soal, x.skor === null ? '' : x.skor, x.status_email]; }),
        nama + '.xlsx', { judul: judul + ' (percobaan terakhir)' });
      return QI.toast('Excel diunduh (' + baris.length + ' baris)', 'sukses');
    }
    A.tombolMuat(tombol, true);
    Ekspor.pdf({
      judul: judul, sub: baris.length + ' peserta · nilai dari percobaan terakhir · dicetak dari portal admin QInduction', nama: nama + '.pdf',
      kepala: ['Tanggal', 'Jam', 'Nama', 'Posisi', 'NIK', 'TTL', 'Sesi', 'Ke', 'Skor', 'Status'],
      baris: baris.map(function (x) { return [QI.tglIndo(x.tanggal), x.jam_mulai + (x.jam_selesai ? '–' + x.jam_selesai : ''), x.nama, x.posisi, String(x.nik), x.tempat_lahir + ', ' + QI.tglIndo(x.tanggal_lahir), x.nama_sesi, String(x.percobaan_ke), x.skor === null ? '-' : String(x.skor), status(x)]; }),
      gayaKolom: { 7: { halign: 'center' }, 8: { halign: 'center', fontStyle: 'bold' } }
    }).then(function () { A.tombolMuat(tombol, false); QI.toast('PDF diunduh', 'sukses'); }).catch(function (er) { A.tombolMuat(tombol, false); QI.toast(er.message, 'galat'); });
  }
  /* Konfirmasi hapus hasil → Promise<null | boolean semua_percobaan> */
  function konfirmasiHapusHasil(n, adaRiwayat) {
    return new Promise(function (ok) {
      var jawab = null;
      var l = QI.bukaLembar('<h3>Hapus ' + (n > 1 ? n + ' hasil peserta' : 'hasil peserta ini') + '?</h3>' +
        '<p>Hasil yang dihapus hilang dari daftar, dashboard, dan laporan. Percobaan yang dihapus tidak lagi dihitung sebagai jatah, jadi peserta bisa mengerjakan lagi.' + (A.Sesi.superadmin() ? '' : ' Superadmin masih bisa memulihkannya.') + (A.Sesi.superadmin() ? ' Anda bisa memulihkannya lewat filter status <b>Terhapus</b>.' : '') + '</p>' +
        (adaRiwayat ? '<div class="pilih-hapus"><label class="opsi"><input type="radio" name="cakupan" value="semua" checked><span><b>Semua percobaan</b> peserta di sesi ini</span></label><label class="opsi"><input type="radio" name="cakupan" value="ini"><span>Hanya percobaan ' + (n > 1 ? 'yang ditampilkan' : 'ini') + '</span></label></div>' : '') +
        '<div class="aksi"><button class="tombol putih kecil" type="button" data-tutup>Batal</button><button class="tombol kecil merah" type="button" id="hHapusOk">Hapus</button></div>',
        { label: 'Hapus hasil', saatTutup: function () { ok(jawab); } });
      $('#hHapusOk', l.el).onclick = function () { var r = $('input[name="cakupan"]:checked', l.el); jawab = r ? r.value === 'semua' : true; l.tutup(); };
    });
  }
  function bukaUbahPeserta(x, ps, setelah) {
    var sa = A.Sesi.superadmin();
    var isi = function (id, label, nilai, atr) { return '<div class="isian" data-f="' + id + '"><label for="u_' + id + '">' + label + '</label><input id="u_' + id + '" value="' + esc(nilai || '') + '" ' + (atr || '') + '><span class="galat"></span></div>'; };
    var l = QI.bukaLembar('<h3>Ubah data peserta</h3><p class="ket">Perubahan berlaku untuk semua hasil ' + esc(ps.nama) + ' (semua sesi dan percobaan). Gunakan untuk memperbaiki salah ketik.</p>' +
      '<form class="form-grid" id="formUbahPs" novalidate>' + isi('nama', 'Nama lengkap', ps.nama, 'maxlength="80" autocomplete="off"') + isi('email', 'Email', ps.email, 'type="email" maxlength="120" autocapitalize="off" spellcheck="false"') +
      isi('posisi', 'Posisi / jabatan', ps.posisi, 'maxlength="60"') +
      isi('nik', 'NIK (16 digit)', sa ? ps.nik : '', 'inputmode="numeric" maxlength="16" autocomplete="off"' + (sa ? '' : ' placeholder="' + esc(ps.nik) + ' — kosongkan bila tidak diubah"')) +
      '<div class="dua">' + isi('tempat_lahir', 'Tempat lahir', ps.tempat_lahir, 'maxlength="60"') + isi('tanggal_lahir', 'Tanggal lahir', ps.tanggal_lahir, 'type="date"') + '</div>' +
      '<div class="aksi"><button class="tombol putih kecil" type="button" data-tutup>Batal</button><button class="tombol kecil" type="submit" id="uSimpan">Simpan perubahan</button></div></form>', { label: 'Ubah data peserta' });
    var f = $('#formUbahPs', l.el);
    f.onsubmit = function (e) {
      e.preventDefault();
      var v = function (k) { return $('#u_' + k, l.el).value.trim(); };
      var data = { nama: v('nama'), email: v('email').toLowerCase(), posisi: v('posisi'), nik: v('nik'), tempat_lahir: v('tempat_lahir'), tanggal_lahir: v('tanggal_lahir') };
      A.tandaiGalat(f, {});
      A.simpanLatar(l, function () { return tulis('hasil.ubahPeserta', { id: x.id, data: data }); }, 'Menyimpan data peserta…').then(function (r) {
        QI.toast(r.diubah.length ? 'Data peserta diperbarui (' + r.baris + ' hasil)' : 'Tidak ada yang berubah', 'sukses', 3000);
        if (setelah) setelah();
      }).catch(function (er) { if (!A.tandaiGalat(f, er)) QI.toast(er.message, 'galat', 4000); });
    };
  }
  function bukaDetailHasil(id) {
    var l = QI.bukaLembar('<h3>Detail hasil</h3><div id="dIsi"><div class="kerangka" style="height:140px"></div><div class="kerangka" style="height:220px;margin-top:12px"></div></div>', { label: 'Detail hasil' });
    l.el.classList.add('lebar');
    Q('hasil.detail', { id: id }).then(function (d) {
      var x = d.hasil, ps = d.peserta, salah = d.pembahasan.filter(function (b) { return !b.benar; });
      $('#dIsi', l.el).innerHTML = '<dl class="kv"><dt>Nama</dt><dd>' + esc(ps.nama) + '</dd><dt>Email</dt><dd>' + esc(ps.email) + '</dd><dt>Posisi</dt><dd>' + esc(ps.posisi) + '</dd><dt>NIK</dt><dd>' + esc(ps.nik) + '</dd>' +
        '<dt>TTL</dt><dd>' + esc(ps.tempat_lahir) + ', ' + QI.tglPanjang(ps.tanggal_lahir) + '</dd><dt>Sesi</dt><dd>' + esc(x.nama_sesi) + '</dd><dt>Dikerjakan</dt><dd>' + QI.tglPanjang(x.tanggal) + ', ' + esc(x.jam_mulai) + '–' + esc(x.jam_selesai || '…') + ' WIB</dd>' +
        '<dt>Durasi</dt><dd>' + QI.durasiPanjang(x.durasi_detik) + '</dd><dt>Hasil</dt><dd>' + (x.status === 'Selesai' ? '<span class="skor-pil ' + (x.lulus ? 'ya' : 'tidak') + '">' + x.skor + '</span> ' + (x.lulus ? 'Lulus' : 'Belum lulus') + ' · ' + x.benar + '/' + x.jumlah_soal + ' benar (nilai lulus ' + x.nilai_lulus + ')' : esc(x.status)) + '</dd>' +
        '<dt>Percobaan</dt><dd>ke-' + x.percobaan_ke + ' · jatah terpakai ' + ps.terpakai + '</dd><dt>Email hasil</dt><dd>' + esc(x.status_email || '-') + '</dd>' +
        (ps.terkunci_lulus ? '<dt>Status sesi</dt><dd><span class="chip hijau">' + ikon('kunci', 13) + 'Sudah lulus — tidak bisa mengerjakan lagi</span></dd>' : '') + '</dl>' +
        (d.riwayat && d.riwayat.length > 1 ? '<details class="panel" style="padding:12px 14px"><summary style="cursor:pointer;font-weight:800">Riwayat ' + d.riwayat.length + ' percobaan di sesi ini</summary><div class="tabel-wadah" style="margin-top:8px"><table class="tabel"><thead><tr><th>Waktu</th><th class="angka">Ke</th><th class="angka">Skor</th><th>Status</th></tr></thead><tbody>' +
          d.riwayat.map(function (rw) { return '<tr' + (rw.id === x.id ? ' style="background:var(--hijau-muda)"' : ' class="klik" data-riwayat="' + esc(rw.id) + '" tabindex="0"') + '><td class="nowrap">' + QI.tglIndo(rw.tanggal) + ' <span class="kecil">' + esc(rw.jam_mulai) + '</span></td><td class="angka">' + rw.percobaan_ke + '</td><td class="angka">' + (rw.skor === null ? '—' : rw.skor) + '</td><td>' + (rw.status === 'Selesai' ? (rw.lulus ? 'Lulus' : 'Belum lulus') : esc(rw.status)) + (rw.id === x.id ? ' <b>(ditampilkan)</b>' : '') + '</td></tr>'; }).join('') +
          '</tbody></table></div></details>' : '') +
        (x.dihapus ? '<div class="kotak-pesan galat">Hasil ini sudah dihapus oleh ' + esc(x.dihapus.oleh) + ' pada ' + esc(String(x.dihapus.waktu).replace('T', ' ').slice(0, 16)) + '. Tidak tampil di laporan.<div class="baris-aksi" style="margin-top:8px"><button class="tombol kecil" type="button" id="dPulihkan">' + ikon('reset', 16) + 'Pulihkan hasil ini</button></div></div>' :
        '<div class="baris-aksi"><button class="tombol putih kecil" type="button" id="dUbah">' + ikon('pensil', 16) + 'Ubah data peserta</button><button class="tombol putih kecil" type="button" id="dHapus">' + ikon('hapus', 16) + 'Hapus hasil</button></div>') +
        '<div class="baris-aksi"' + (x.dihapus ? ' hidden' : '') + '><button class="tombol putih kecil" type="button" id="dReset">' + ikon('reset', 16) + (ps.terkunci_lulus ? 'Reset jatah & buka kunci lulus' : 'Reset jatah percobaan') + '</button>' + (x.status === 'Selesai' ? '<button class="tombol putih kecil" type="button" id="dEmail">' + ikon('surat', 16) + 'Kirim ulang email</button>' : '') + '</div>' +
        (d.pembahasan.length ? '<h3 style="font-size:16px">Koreksi jawaban (' + salah.length + ' salah)</h3>' + d.pembahasan.map(function (b) {
          return '<article class="bahas' + (b.benar ? '' : ' salah') + '"><div class="atas"><span>Soal ' + b.no + ' · ' + esc(b.kategori) + '</span>' + (b.benar ? '<span class="chip hijau">✓ Benar</span>' : '<span class="chip merah">✗ ' + (b.jawab ? 'Salah' : 'Kosong') + '</span>') + '</div><p class="tanya">' + esc(b.pertanyaan) + '</p>' + (b.gambar ? '<img class="gambar-bahas" src="' + esc(b.gambar) + '" alt="Gambar soal ' + b.no + '" loading="lazy">' : '') + '<ul>' +
            b.opsi.map(function (o, i) { var hf = 'ABCD'[i], k = hf === b.kunci ? 'kunci' : hf === b.jawab ? 'jawab-salah' : ''; return '<li class="' + k + '"><span class="h">' + hf + '</span><span>' + esc(o) + (hf === b.kunci ? '<span class="tag">Jawaban benar' + (hf === b.jawab ? ' · dipilih' : '') + '</span>' : hf === b.jawab ? '<span class="tag">Jawaban peserta</span>' : '') + '</span></li>'; }).join('') +
            '</ul>' + (b.penjelasan ? '<div class="jelas"><b>Penjelasan</b>' + esc(b.penjelasan) + '</div>' : '') + '</article>';
        }).join('') : '');
      $('#dReset', l.el).onclick = function () {
        QI.konfirmasi({ judul: ps.terkunci_lulus ? 'Buka kunci & reset jatah?' : 'Reset jatah percobaan?', pesan: ps.nama + (ps.terkunci_lulus ? ' sudah lulus. Bila direset, ia bisa mengerjakan sesi ini lagi' : ' bisa mengerjakan sesi ini lagi dari awal') + ' (' + ps.terpakai + ' percobaan terpakai dikembalikan ke 0).', ya: 'Reset' }).then(function (ya) {
          if (ya) tulis('peserta.resetJatah', { id_peserta: ps.id, id_sesi: x.id_sesi }).then(function () { l.tutup(); QI.toast('Jatah percobaan direset', 'sukses'); }).catch(function (er) { QI.toast(er.message, 'galat'); });
        });
      };
      $('#dIsi', l.el).addEventListener('click', function (e) { var tr = e.target.closest('[data-riwayat]'); if (tr) { l.tutup(); bukaDetailHasil(tr.getAttribute('data-riwayat')); } });
      if ($('#dUbah', l.el)) $('#dUbah', l.el).onclick = function () { bukaUbahPeserta(x, ps, function () { l.tutup(); bukaDetailHasil(id); }); };
      if ($('#dHapus', l.el)) $('#dHapus', l.el).onclick = function () {
        konfirmasiHapusHasil(1, (d.riwayat || []).length > 1).then(function (semua) {
          if (semua === null) return;
          tulis('hasil.hapus', { ids: [x.id], semua_percobaan: semua }).then(function (r) { l.tutup(); QI.toast(r.dihapus + ' hasil ' + ps.nama + ' dihapus', 'sukses'); }).catch(function (er) { QI.toast(er.message, 'galat', 4000); });
        });
      };
      if ($('#dPulihkan', l.el)) $('#dPulihkan', l.el).onclick = function () {
        var b = this; A.tombolMuat(b, true);
        tulis('hasil.pulihkan', { ids: [x.id] }).then(function () { l.tutup(); QI.toast('Hasil dipulihkan', 'sukses'); }).catch(function (er) { A.tombolMuat(b, false); QI.toast(er.message, 'galat'); });
      };
      if ($('#dEmail', l.el)) $('#dEmail', l.el).onclick = function () {
        var b = this; A.tombolMuat(b, true);
        tulis('hasil.kirimUlang', { id: x.id }).then(function () { A.tombolMuat(b, false); QI.toast('Email dimasukkan ke antrean', 'sukses'); }).catch(function (er) { A.tombolMuat(b, false); QI.toast(er.message, 'galat'); });
      };
    }).catch(function (er) { $('#dIsi', l.el).innerHTML = '<div class="kotak-pesan galat">' + esc(er.message) + '</div>'; });
  }
  QI.API.onNq = QI.debounce(function () { QI.API.panggil('email.kuras', {}, { diam: true }).catch(function () { }); }, 600);

  /* ================= PENGATURAN ================= */
  var LABEL_K = {
    judul_kuis: 'Judul kuis', nama_perusahaan: 'Nama perusahaan', nilai_lulus: 'Nilai lulus (0–100)', maks_percobaan: 'Maksimal percobaan per sesi',
    acak_opsi: 'Acak urutan pilihan jawaban', tampilkan_pembahasan: 'Tampilkan koreksi & pembahasan ke peserta', email_aktif: 'Kirim hasil ke email peserta',
    subjek_email: 'Subjek email', nama_pengirim: 'Nama pengirim email', pesan_lulus: 'Pesan bila lulus', pesan_gagal: 'Pesan bila belum lulus',
    pemberitahuan_data: 'Teks persetujuan data pribadi', default_jumlah_soal: 'Jumlah soal awal', default_batas_menit: 'Batas waktu awal (menit)', default_mode_soal: 'Urutan soal awal'
  };
  var GRUP_K = [
    ['Identitas kuis', ['judul_kuis', 'nama_perusahaan']],
    ['Penilaian & percobaan', ['nilai_lulus', 'maks_percobaan', 'acak_opsi', 'tampilkan_pembahasan']],
    ['Email hasil', ['email_aktif', 'subjek_email', 'nama_pengirim']],
    ['Pesan untuk peserta', ['pesan_lulus', 'pesan_gagal', 'pemberitahuan_data']],
    ['Nilai awal saat membuat sesi baru', ['default_jumlah_soal', 'default_batas_menit', 'default_mode_soal']]
  ];
  var SAKLAR = { acak_opsi: 1, tampilkan_pembahasan: 1, email_aktif: 1 }, ANGKA = { nilai_lulus: 1, maks_percobaan: 1, default_jumlah_soal: 1, default_batas_menit: 1 }, AREA = { pesan_lulus: 1, pesan_gagal: 1, pemberitahuan_data: 1 };
  Router.daftar('pengaturan', {
    muat: function () { return [['konfig.get', {}]]; },
    render: function (ctx) {
      return Q('konfig.get', {}).then(function (rows) {
        if (ctx.basi()) return;
        var m = {}, ket = {};
        rows.forEach(function (r) { m[r.kunci] = r.nilai; ket[r.kunci] = r.keterangan; });
        var html = kepala('Pengaturan', 'Berlaku untuk semua sesi kuis.', '') + '<form id="formK" class="form-grid" novalidate>';
        GRUP_K.forEach(function (g) {
          html += '<section class="panel form-grid"><h3>' + esc(g[0]) + '</h3>' + g[1].map(function (k) {
            var v = m[k] === undefined ? '' : m[k];
            if (SAKLAR[k]) return '<label class="centang" data-f="' + k + '"><input type="checkbox" name="' + k + '"' + (String(v).toUpperCase() === 'TRUE' ? ' checked' : '') + '><span>' + esc(LABEL_K[k]) + '<br><small style="color:var(--teks-lemah)">' + esc(ket[k] || '') + '</small></span></label>';
            if (k === 'default_mode_soal') return '<div class="isian" data-f="' + k + '"><label for="k-' + k + '">' + esc(LABEL_K[k]) + '</label><select id="k-' + k + '" name="' + k + '">' + opsiSelect([['acak', 'Acak per peserta'], ['urut', 'Sesuai urutan bank soal']], v) + '</select><span class="galat"></span></div>';
            return '<div class="isian" data-f="' + k + '"><label for="k-' + k + '">' + esc(LABEL_K[k]) + '</label>' +
              (AREA[k] ? '<textarea id="k-' + k + '" name="' + k + '" maxlength="1500">' + esc(v) + '</textarea>' : '<input id="k-' + k + '" name="' + k + '" ' + (ANGKA[k] ? 'type="number" inputmode="numeric"' : 'maxlength="200"') + ' value="' + esc(v) + '">') +
              (k === 'subjek_email' ? '<span class="bantuan">{nama} diganti nama peserta.</span>' : '') + '<span class="galat"></span></div>';
          }).join('') + '</section>';
        });
        html += '<div style="position:sticky;bottom:calc(84px + var(--aman-bawah));display:flex;justify-content:flex-end"><button class="tombol" type="submit" id="kSimpan">Simpan pengaturan</button></div></form>' +
          '<section class="panel form-grid" id="panelAi"><h3>' + ikon('ajaib', 18) + ' Asisten AI untuk soal (Gemini)</h3><p class="ket">Membuat 3 pilihan jawaban salah otomatis saat menambah soal. Teks soal dan gambarnya dikirim ke Google Gemini. Tanpa kunci, pilihan salah diambil dari bank soal.</p><div id="aiStatus"><div class="kerangka" style="height:44px"></div></div>' +
          (A.Sesi.superadmin() ? '<form class="form-grid" id="formAi" novalidate><div class="isian" data-f="kunci_api"><label for="aiKunci">Kunci API Gemini</label><input id="aiKunci" type="password" autocomplete="off" spellcheck="false" placeholder="Tempel kunci API (diawali AIza… atau AQ.…)">' +
            '<span class="bantuan">Buat gratis di <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio</a> (masuk dengan akun Google, klik Create API key, lalu salin). Kunci disimpan aman di server, tidak pernah tampil lagi utuh.</span><span class="galat"></span></div>' +
            '<div id="aiCatatan" aria-live="polite"></div><div class="baris-aksi"><button class="tombol kecil" type="submit" id="aiSimpan">Simpan & uji kunci</button><button class="tombol hantu kecil" type="button" id="aiHapus" hidden>Hapus kunci</button></div></form>' : '') + '</section>' +
          '<section class="panel form-grid"><h3>Tampilan portal admin</h3><div class="segmen" role="group" aria-label="Tema">' + [['sistem', 'Ikuti sistem'], ['terang', 'Terang'], ['gelap', 'Gelap']].map(function (t) { return '<button type="button" data-tema="' + t[0] + '" aria-pressed="' + (A.Tema.pilihan() === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</div></section>';
        if (A.Sesi.superadmin()) html += '<section class="panel form-grid"><h3>Migrasi data dari spreadsheet QInduction lama</h3><p class="ket">Spreadsheet lama hanya dibaca. Pindai dulu untuk melihat jumlah data yang akan ditambah/diperbarui, lalu jalankan. Aman diulang tanpa data ganda.</p>' +
          '<div class="isian"><label for="mSumber">URL atau ID spreadsheet lama</label><input id="mSumber" placeholder="https://docs.google.com/spreadsheets/d/…/edit"></div><div class="baris-aksi"><button class="tombol putih kecil" type="button" id="mPindai">' + ikon('cari', 16) + 'Pindai</button><button class="tombol kecil" type="button" id="mJalan" disabled>Jalankan migrasi</button></div><div id="mHasil"></div></section>';
        html += '<section class="panel"><h3>Tentang</h3><dl class="kv"><dt>Versi aplikasi</dt><dd>' + esc(QI.VERSI) + ' (server ' + esc(QI.API.versiServer || '-') + ')</dd><dt>Waktu server terakhir</dt><dd>' + QI.API.lastMs + ' ms</dd></dl></section>';
        ctx.el.innerHTML = html;
        var form = $('#formK', ctx.el);
        form.onsubmit = function (e) {
          e.preventDefault();
          var nilai = {};
          GRUP_K.forEach(function (g) { g[1].forEach(function (k) { var el = form.elements[k]; if (!el) return; var v = SAKLAR[k] ? (el.checked ? 'TRUE' : 'FALSE') : el.value.trim(); if (String(v) !== String(m[k])) nilai[k] = v; }); });
          if (!Object.keys(nilai).length) return QI.toast('Tidak ada perubahan');
          var tb = $('#kSimpan', ctx.el);
          A.tombolMuat(tb, true);
          tulis('konfig.simpan', { nilai: nilai }).then(function (r) { QI.toast(r.tersimpan + ' pengaturan disimpan', 'sukses'); }).catch(function (er) { A.tombolMuat(tb, false); if (!A.tandaiGalat(form, er)) QI.toast(er.message, 'galat'); else QI.toast(er.message, 'galat'); });
        };
        ctx.el.addEventListener('click', function (e) { var t = e.target.closest('button[data-tema]'); if (t) { A.Tema.terapkan(t.getAttribute('data-tema')); } });
        /* Catatan diagnosis kunci Gemini: judul, penyebab, langkah perbaikan, dan detail teknis dari Google */
        var catatanAi = function (c, jenis) {
          var el = $('#aiCatatan', ctx.el);
          if (!el) return;
          if (!c) { el.innerHTML = ''; return; }
          el.innerHTML = '<div class="catatan-ai ' + (jenis || 'gagal') + '" role="' + (jenis === 'info' ? 'status' : 'alert') + '"><b>' + esc(c.judul || 'Kunci belum bisa dipakai') + '</b>' +
            (c.waktu ? '<small>Percobaan terakhir ' + esc(String(c.waktu).replace('T', ' ')) + '</small>' : '') +
            (c.penyebab ? '<p>' + esc(c.penyebab) + '</p>' : '') +
            (c.langkah && c.langkah.length ? '<p class="sub-judul">Cara memperbaiki:</p><ol>' + c.langkah.map(function (x) {
              return '<li>' + esc(x).replace(/(https:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">buka tautan ini</a>') + '</li>';
            }).join('') + '</ol>' : '') +
            (c.detail ? '<details><summary>Detail teknis dari Google</summary><code>' + esc(c.detail) + '</code></details>' : '') + '</div>';
        };
        var gambarAi = function (st) {
          var el = $('#aiStatus', ctx.el);
          if (!el) return;
          if (st.catatan_terakhir && !$('#aiCatatan', ctx.el).innerHTML) catatanAi(st.catatan_terakhir, st.catatan_terakhir.tersimpan ? 'info' : 'gagal');
          el.innerHTML = st.aktif ? '<div class="kotak-pesan ok">' + ikon('cek', 16) + ' Aktif' + (st.samaran ? ' · kunci ' + esc(st.samaran) : '') + ' · model ' + esc(st.model) + '</div>' : '<div class="kotak-pesan kuning">Belum diatur — pilihan salah diambil dari bank soal.' + (A.Sesi.superadmin() ? '' : ' Minta superadmin mengisi kunci API.') + '</div>';
          if ($('#aiHapus', ctx.el)) $('#aiHapus', ctx.el).hidden = !st.aktif;
        };
        QI.T('ai.status', {}, { diam: true }).then(gambarAi).catch(function () { var el = $('#aiStatus', ctx.el); if (el) el.innerHTML = ''; });
        if ($('#formAi', ctx.el)) {
          var fAi = $('#formAi', ctx.el);
          fAi.onsubmit = function (e) {
            e.preventDefault();
            var b = $('#aiSimpan', ctx.el), k = $('#aiKunci', ctx.el).value.trim();
            if (!k) return A.tandaiGalat(fAi, { fields: { kunci_api: 'Tempel kunci API dulu' } });
            A.tombolMuat(b, true);
            catatanAi(null);
            QI.T('ai.simpan', { kunci_api: k }, { batasMs: 90000 }).then(function (r) {
              A.tombolMuat(b, false); A.tandaiGalat(fAi, {});
              if (!r.tersimpan) {
                catatanAi(r.catatan, 'gagal');
                QI.toast('Kunci belum tersimpan — baca catatan di bawah', 'galat', 4000);
                return;
              }
              $('#aiKunci', ctx.el).value = '';
              if (r.catatan) { catatanAi(r.catatan, 'info'); QI.toast('Kunci tersimpan, tetapi belum bisa diuji penuh', '', 4000); }
              else QI.toast('Kunci Gemini tersimpan dan berfungsi' + (r.model ? ' (model ' + r.model + ')' : ''), 'sukses');
              return QI.T('ai.status', {}, { diam: true }).then(gambarAi);
            }).catch(function (er) {
              A.tombolMuat(b, false);
              if (A.tandaiGalat(fAi, er)) return;
              catatanAi({ judul: er.code === 'JARINGAN' ? 'Tidak dapat menghubungi server aplikasi' : 'Gagal menyimpan kunci', penyebab: er.message,
                langkah: er.code === 'JARINGAN' ? ['Periksa koneksi internet, lalu klik "Simpan & uji kunci" lagi.', 'Bila tetap gagal, muat ulang halaman ini.'] : ['Coba lagi beberapa saat lagi.'], detail: er.code || '' }, 'gagal');
            });
          };
          $('#aiHapus', ctx.el).onclick = function () {
            var b = this;
            QI.konfirmasi({ judul: 'Hapus kunci Gemini?', pesan: 'Pilihan salah otomatis akan diambil dari bank soal sampai kunci baru diisi.', ya: 'Hapus', bahaya: true }).then(function (ya) {
              if (!ya) return;
              A.tombolMuat(b, true);
              QI.T('ai.simpan', { kunci_api: '__HAPUS__' }).then(function () { A.tombolMuat(b, false); QI.toast('Kunci dihapus', 'sukses'); catatanAi(null); gambarAi({ aktif: false }); }).catch(function (er) { A.tombolMuat(b, false); QI.toast(er.message, 'galat'); });
            });
          };
        }
        if ($('#mPindai', ctx.el)) {
          var lap = function (x) {
            return '<div class="tabel-wadah" style="margin-top:8px"><table class="tabel"><thead><tr><th>Tab</th><th class="angka">Ditambah</th><th class="angka">Diperbarui</th><th class="angka">Dilewati</th></tr></thead><tbody>' +
              Object.keys(x.laporan).map(function (t) { var r = x.laporan[t]; return '<tr><td>' + esc(t) + '</td><td class="angka">' + r.ditambah + '</td><td class="angka">' + r.diperbarui + '</td><td class="angka">' + r.dilewati + '</td></tr>'; }).join('') + '</tbody></table></div>';
          };
          $('#mPindai', ctx.el).onclick = function () {
            var b = this, src = $('#mSumber', ctx.el).value.trim();
            A.tombolMuat(b, true);
            QI.API.panggil('migrasi.pindai', { sumber: src }).then(function (x) {
              A.tombolMuat(b, false);
              $('#mHasil', ctx.el).innerHTML = '<div class="kotak-pesan info">Pindai "' + esc(x.sumber) + '" (belum ada yang ditulis)</div>' + lap(x);
              $('#mJalan', ctx.el).disabled = false;
            }).catch(function (er) { A.tombolMuat(b, false); $('#mHasil', ctx.el).innerHTML = '<div class="kotak-pesan galat">' + esc(er.message) + '</div>'; });
          };
          $('#mJalan', ctx.el).onclick = function () {
            var b = this, src = $('#mSumber', ctx.el).value.trim();
            QI.konfirmasi({ judul: 'Jalankan migrasi?', pesan: 'Data dari spreadsheet lama ditulis ke database aplikasi ini. Spreadsheet lama tidak diubah.', ya: 'Jalankan' }).then(function (ya) {
              if (!ya) return;
              A.tombolMuat(b, true);
              QI.T('migrasi.jalankan', { sumber: src }).then(function (x) { A.tombolMuat(b, false); $('#mHasil', ctx.el).innerHTML = '<div class="kotak-pesan ok">Migrasi selesai dari "' + esc(x.sumber) + '"</div>' + lap(x); QI.toast('Migrasi selesai', 'sukses'); })
                .catch(function (er) { A.tombolMuat(b, false); QI.toast(er.message, 'galat', 4000); });
            });
          };
        }
      });
    }
  });

  /* ================= KELOLA ADMIN ================= */
  Router.daftar('admin', {
    muat: function () { return [['admin.list', {}]]; },
    render: function (ctx) {
      return Q('admin.list', {}).then(function (daftar) {
        if (ctx.basi()) return;
        var me = A.Sesi.boot.me;
        ctx.el.innerHTML = kepala('Kelola Admin', 'Superadmin mengelola akun admin. Sandi awal dibuat otomatis dan hanya tampil sekali.', '<button class="tombol kecil" type="button" data-aksi="baru">' + ikon('plus', 16) + 'Tambah admin</button>') +
          '<div class="daftar-kartu dua">' + daftar.map(function (a) {
            return '<article class="kartu-sesi"><div class="judul"><div style="display:flex;gap:12px;align-items:center;min-width:0"><span class="avatar" style="' + (a.aktif ? '' : 'background:var(--garis-kuat)') + '">' + esc(String(a.nama || '?').slice(0, 1).toUpperCase()) + '</span><div style="min-width:0"><h3>' + esc(a.nama) + (a.id === me.id ? ' <small style="color:var(--teks-lemah)">(Anda)</small>' : '') + '</h3><div style="font-size:13px;color:var(--teks-lemah);word-break:break-all"><b>@' + esc(a.username || '-') + '</b> · ' + esc(a.email) + '</div></div></div>' +
              '<span class="chip ' + (a.peran === 'superadmin' ? 'biru' : '') + '">' + (a.peran === 'superadmin' ? 'Superadmin' : 'Admin') + '</span></div>' +
              '<div class="meta"><span class="chip ' + (a.aktif ? 'hijau' : 'merah') + '">' + (a.aktif ? 'Aktif' : 'Nonaktif') + '</span><span class="chip">Login terakhir: ' + (a.login_terakhir ? QI.tglIndo(a.login_terakhir) + ' ' + String(a.login_terakhir).slice(11, 16) : 'belum pernah') + '</span>' +
              (a.username_tertunda ? '<span class="chip kuning" title="Menunggu konfirmasi lewat email admin">' + ikon('surat', 13) + 'Username baru menunggu konfirmasi: ' + esc(a.username_tertunda.username) + '</span>' : '') +
              (a.email_tertunda ? '<span class="chip kuning" title="Menunggu konfirmasi dari email baru">' + ikon('surat', 13) + 'Menunggu konfirmasi ' + esc(a.email_tertunda.email) + '</span>' : '') + '</div>' +
              (a.id === me.id ? '<div class="baris-aksi"><button class="tombol putih kecil" type="button" data-akun-saya>' + ikon('surat', 16) + 'Ganti username / email / sandi saya</button></div>' : '<div class="baris-aksi"><button class="tombol putih kecil" type="button" data-aksi="ubah" data-id="' + a.id + '">' + ikon('pensil', 16) + 'Ubah</button><button class="tombol putih kecil" type="button" data-aksi="username" data-id="' + a.id + '">' + ikon('pensil', 16) + 'Ganti username</button><button class="tombol putih kecil" type="button" data-aksi="email" data-id="' + a.id + '">' + ikon('surat', 16) + 'Ganti email</button><button class="tombol putih kecil" type="button" data-aksi="reset" data-id="' + a.id + '">' + ikon('kunci', 16) + 'Reset sandi</button>' +
                '<button class="tombol putih kecil" type="button" data-aksi="aktif" data-id="' + a.id + '">' + (a.aktif ? ikon('jeda', 16) + 'Nonaktifkan' : ikon('main', 16) + 'Aktifkan') + '</button></div>') + '</article>';
          }).join('') + '</div>';
        ctx.el.addEventListener('click', function (e) {
          if (e.target.closest('[data-akun-saya]')) { var ak = document.querySelector('[data-akun]'); if (ak) ak.click(); return; }
          var b = e.target.closest('[data-aksi]');
          if (!b) return;
          var aksi = b.getAttribute('data-aksi'), a = daftar.filter(function (x) { return x.id === b.getAttribute('data-id'); })[0];
          if (aksi === 'baru' || aksi === 'ubah') return bukaFormAdmin(a);
          if (aksi === 'email') return bukaGantiEmailAdmin(a);
          if (aksi === 'username') return bukaGantiUsernameAdmin(a);
          if (aksi === 'reset') return QI.konfirmasi({ judul: 'Reset sandi ' + a.nama + '?', pesan: 'Sandi lama langsung tidak berlaku dan ' + a.nama + ' keluar dari semua perangkat.', ya: 'Reset sandi', bahaya: true }).then(function (ya) {
            if (ya) tulis('admin.resetSandi', { id: a.id }).then(function (r) { tampilSandi(a.username, r.sandiBaru, 'Sandi baru'); }).catch(function (er) { QI.toast(er.message, 'galat'); });
          });
          if (aksi === 'aktif') {
            A.tombolMuat(b, true);
            return tulis('admin.simpan', { admin: { id: a.id, username: a.username, email: a.email, nama: a.nama, peran: a.peran, aktif: !a.aktif } }).then(function () { QI.toast(a.nama + (a.aktif ? ' dinonaktifkan' : ' diaktifkan'), 'sukses'); }).catch(function (er) { A.tombolMuat(b, false); QI.toast(er.message, 'galat', 4000); });
          }
        });
      });
    }
  });
  function tampilSandi(username, sandi, judul) {
    var l = QI.bukaLembar('<h3>' + esc(judul) + '</h3><p>Berikan username dan sandi ini kepada admin yang bersangkutan. Sandi <b>hanya tampil sekali</b>; minta admin menggantinya setelah masuk.</p><dl class="kv"><dt>Username</dt><dd>' + esc(username) + '</dd></dl><div class="sandi-tampil">' + esc(sandi) + '</div>' +
      '<div class="aksi"><button class="tombol putih kecil" type="button" id="sSalin">' + ikon('salin', 16) + 'Salin sandi</button><button class="tombol kecil" type="button" data-tutup>Sudah saya catat</button></div>', { label: judul, tutupLuar: false });
    $('#sSalin', l.el).onclick = function () { A.salinTeks(sandi, 'Sandi'); };
  }
  function bukaGantiEmailAdmin(a) {
    var l = QI.bukaLembar('<h3>Ganti email ' + esc(a.nama) + '</h3><dl class="kv"><dt>Email sekarang</dt><dd>' + esc(a.email) + '</dd></dl>' +
      '<form class="form-grid" id="formEmail" novalidate><div id="emailTertunda"></div><div class="isian" data-f="email_baru"><label for="eBaru">Email baru</label><input id="eBaru" type="email" inputmode="email" autocapitalize="off" spellcheck="false" maxlength="120" autofocus>' +
      '<span class="bantuan">Tautan konfirmasi dikirim ke email baru. Email login ' + esc(a.nama) + ' baru berganti setelah tautan itu dibuka (bukti email aktif).</span><span class="galat"></span></div>' +
      '<div class="aksi"><button class="tombol putih kecil" type="button" data-tutup>Tutup</button><button class="tombol kecil" type="submit" id="tEmail">' + ikon('surat', 16) + 'Kirim tautan konfirmasi</button></div></form>', { label: 'Ganti email admin' });
    A.pasangGantiEmail(l.el, a.id, function () { return a.email_tertunda; }, function () { Router.tampilkan({ diam: true }); });
  }
  function bukaGantiUsernameAdmin(a) {
    var l = QI.bukaLembar('<h3>Ganti username ' + esc(a.nama) + '</h3><dl class="kv"><dt>Username sekarang</dt><dd>' + esc(a.username || '-') + '</dd><dt>Email konfirmasi</dt><dd>' + esc(a.email) + '</dd></dl>' +
      A.formUsernameHtml('', 'Tautan konfirmasi dikirim ke email ' + a.nama + '. Username baru berlaku setelah ' + a.nama + ' membuka tautan itu.').replace('<div class="aksi">', '<div class="aksi"><button class="tombol putih kecil" type="button" data-tutup>Tutup</button>'), { label: 'Ganti username admin' });
    A.pasangGantiUsername(l.el, a.id, function () { return a.username_tertunda; }, function () { Router.tampilkan({ diam: true }); });
  }
  function bukaFormAdmin(a) {
    var peran = a ? a.peran : 'admin';
    var l = QI.bukaLembar('<h3>' + (a ? 'Ubah admin' : 'Tambah admin') + '</h3><form class="form-grid" id="formAdm" novalidate>' +
      '<div class="isian" data-f="nama"><label for="aNama">Nama</label><input id="aNama" value="' + esc(a ? a.nama : '') + '" maxlength="80" autofocus><span class="galat"></span></div>' +
      '<div class="isian" data-f="username"><label for="aUser">Username (untuk login)</label><input id="aUser" value="' + esc(a ? a.username : '') + '" maxlength="30" autocapitalize="off" autocorrect="off" spellcheck="false"' + (a && a.username ? ' readonly aria-describedby="aUserKet"' : '') + '>' +
      (a && a.username ? '<span class="bantuan" id="aUserKet">Username diganti lewat tombol <b>Ganti username</b>, karena perlu dikonfirmasi lewat email admin.</span>' : '<span class="bantuan">Huruf kecil, angka, titik, garis bawah, atau tanda hubung; 3–30 karakter. Contoh: budi.hse</span>') + '<span class="galat"></span></div>' +
      '<div class="isian" data-f="email"><label for="aEmail">Email</label><input id="aEmail" type="email" value="' + esc(a ? a.email : '') + '" maxlength="120" autocapitalize="off"' + (a ? ' readonly aria-describedby="aEmailKet"' : '') + '>' +
      (a ? '<span class="bantuan" id="aEmailKet">Email diganti lewat tombol <b>Ganti email</b> di kartu admin, karena alamat baru harus dikonfirmasi dulu.</span>' : '<span class="bantuan">Email aktif milik admin tersebut. Dipakai untuk konfirmasi ganti username.</span>') + '<span class="galat"></span></div>' +
      '<div class="isian"><span class="label">Peran</span><div class="segmen" id="aPeran"><button type="button" data-peran="admin" aria-pressed="' + (peran === 'admin') + '">Admin</button><button type="button" data-peran="superadmin" aria-pressed="' + (peran === 'superadmin') + '">Superadmin</button></div>' +
      '<span class="bantuan">Admin: kelola soal, sesi, pengaturan, dan hasil (NIK tersamar). Superadmin: semua, termasuk kelola admin, log, dan NIK lengkap.</span></div>' +
      '<div class="aksi"><button class="tombol putih kecil" type="button" data-tutup>Batal</button><button class="tombol kecil" type="submit" id="aSimpan">' + (a ? 'Simpan' : 'Buat akun') + '</button></div></form>', { label: 'Form admin' });
    $('#aPeran', l.el).onclick = function (e) { var b = e.target.closest('[data-peran]'); if (!b) return; peran = b.getAttribute('data-peran'); $$('[data-peran]', l.el).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); };
    var form = $('#formAdm', l.el);
    form.onsubmit = function (e) {
      e.preventDefault();
      var data = { nama: $('#aNama', l.el).value.trim(), username: $('#aUser', l.el).value.trim().toLowerCase(), email: $('#aEmail', l.el).value.trim(), peran: peran, aktif: a ? a.aktif : true };
      if (a) data.id = a.id;
      var tb = $('#aSimpan', l.el);
      A.tombolMuat(tb, true);
      tulis('admin.simpan', { admin: data }).then(function (r) { l.tutup(); if (r.sandiAwal) tampilSandi(r.username || data.username, r.sandiAwal, 'Akun admin dibuat'); else QI.toast('Perubahan disimpan', 'sukses'); })
        .catch(function (er) { A.tombolMuat(tb, false); if (!A.tandaiGalat(form, er)) QI.toast(er.message, 'galat', 4000); });
    };
  }

  /* ================= LOG AKTIVITAS ================= */
  var LABEL_AKSI = {
    login: 'Masuk', ganti_sandi: 'Ganti sandi', ubah_pengaturan: 'Ubah pengaturan', tambah_soal: 'Tambah soal', ubah_soal: 'Ubah soal', hapus_soal: 'Hapus soal',
    aktifkan_soal: 'Aktifkan soal', nonaktifkan_soal: 'Nonaktifkan soal', urutkan_soal: 'Urutkan soal', impor_soal: 'Impor soal', buat_sesi: 'Buat sesi', ubah_sesi: 'Ubah sesi',
    publikasi_sesi: 'Publikasikan sesi', nonaktifkan_sesi: 'Nonaktifkan sesi', hapus_sesi: 'Hapus sesi', reset_jatah: 'Reset jatah peserta', kirim_ulang_email: 'Kirim ulang email',
    tambah_admin: 'Tambah admin', ubah_admin: 'Ubah admin', reset_sandi_admin: 'Reset sandi admin', migrasi_data: 'Migrasi data',
    minta_ganti_email: 'Minta ganti email', batal_ganti_email: 'Batal ganti email', ganti_email: 'Email admin diganti', minta_ganti_username: 'Minta ganti username', batal_ganti_username: 'Batal ganti username', ganti_username: 'Username admin diganti', ubah_data_peserta: 'Ubah data peserta', hapus_hasil: 'Hapus hasil peserta', pulihkan_hasil: 'Pulihkan hasil peserta', simpan_patokan_soal: 'Simpan patokan soal', pulihkan_patokan_soal: 'Pulihkan bank soal ke patokan', ubah_ai: 'Ubah asisten AI', unggah_gambar: 'Unggah gambar soal'
  };
  function pLog(h) { return rentang(h); }
  Router.daftar('log', {
    muat: function (q, h) { return [['log.list', pLog(h)]]; },
    render: function (ctx) {
      var h = ctx.hst, p = pLog(h);
      return Q('log.list', p).then(function (log) {
        if (ctx.basi()) return;
        ctx.el.innerHTML = kepala('Log Aktivitas', 'Jejak perubahan oleh admin (maks. 1.000 terbaru).', tombolSegar()) +
          '<div class="saring">' + segmenRentang(h, true) + '<input type="search" id="cariLog" placeholder="Cari admin, aksi, objek…" value="' + esc(h.cari || '') + '"></div>' +
          '<div class="tabel-wadah"><table class="tabel"><thead><tr><th>Waktu</th><th>Admin</th><th>Aksi</th><th>Objek / detail</th></tr></thead><tbody id="badanLog"></tbody></table></div>';
        function gambar() {
          var c = (h.cari || '').toLowerCase(), f = log.filter(function (l) { return !c || (l.email_admin + ' ' + (LABEL_AKSI[l.aksi] || l.aksi) + ' ' + l.objek + ' ' + l.detail).toLowerCase().indexOf(c) >= 0; }).slice(0, 300);
          $('#badanLog', ctx.el).innerHTML = f.length ? f.map(function (l) {
            return '<tr><td class="nowrap">' + QI.tglIndo(l.waktu) + '<div class="kecil">' + esc(String(l.waktu).slice(11, 19)) + '</div></td><td class="kecil" style="word-break:break-all">' + esc(l.email_admin) + '</td><td><b>' + esc(LABEL_AKSI[l.aksi] || l.aksi) + '</b></td><td class="kecil" style="max-width:420px;word-break:break-word">' + esc(l.objek) + (l.detail ? '<div>' + esc(String(l.detail).slice(0, 200)) + '</div>' : '') + '</td></tr>';
          }).join('') : '<tr><td colspan="4"><div class="kosong"><p>Tidak ada aktivitas.</p></div></td></tr>';
        }
        gambar();
        pasangRentang(ctx);
        $('#cariLog', ctx.el).addEventListener('input', QI.debounce(function (e) { h.cari = e.target.value.trim(); gambar(); }, 150));
        $('[data-segarkan]', ctx.el).onclick = function () { segarkan('log.list', p, ctx); };
      });
    }
  });

  A.mulai();
})(window);
