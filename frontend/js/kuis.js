/* kuis.js — Aplikasi peserta QInduction: sesi dari tautan/QR (?sesi=KODE), identitas, kuis bergaya
 * kartu satu-soal-per-layar dengan hitung mundur, skor beranimasi, dan koreksi jawaban yang salah. */
(function (w) {
  'use strict';
  var QI = w.QI, esc = QI.esc, $ = QI.$, $$ = QI.$$;
  var app = document.getElementById('app');
  var S = { kode: '', info: null, p: null, hasil: null, timer: null, saringan: null };
  var IKON = {
    x: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    balik: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    jam: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/></svg>'
  };
  QI.aksiBaca('kuis.info');

  /* ---------- Penyimpanan percobaan di perangkat (tanpa NIK) ---------- */
  function kunciSimpan() { return 'qi_p_' + S.kode; }
  function simpanP() { try { if (S.p) localStorage.setItem(kunciSimpan(), JSON.stringify(S.p)); } catch (e) { } }
  function ambilP() { try { return JSON.parse(localStorage.getItem(kunciSimpan()) || 'null'); } catch (e) { return null; } }
  function hapusP() { try { localStorage.removeItem(kunciSimpan()); } catch (e) { } }
  function simpanId(d) { try { var c = Object.assign({}, d); delete c.setuju; sessionStorage.setItem('qi_id_' + S.kode, JSON.stringify(c)); } catch (e) { } }
  function ambilId() { try { return JSON.parse(sessionStorage.getItem('qi_id_' + S.kode) || '{}'); } catch (e) { return {}; } }

  /* ---------- Tampilkan layar dengan transisi ---------- */
  function tampil(html, opsi) {
    opsi = opsi || {};
    hentikanTimer(opsi.pertahankanTimer);
    var el = document.createElement('section');
    el.className = 'layar' + (opsi.tengah ? ' tengah' : '');
    el.innerHTML = html;
    app.innerHTML = '';
    app.appendChild(el);
    if (w.gsap && !QI.gerakKurang() && opsi.arah !== 0) {
      w.gsap.fromTo(el, { x: (opsi.arah || 1) * 28, opacity: 0 }, { x: 0, opacity: 1, duration: .28, ease: 'power2.out', clearProps: 'transform' });
    }
    if (!opsi.tanpaGulir) w.scrollTo(0, 0);
    var fokus = el.querySelector('[data-fokus]');
    if (fokus) setTimeout(function () { fokus.focus({ preventScroll: true }); }, 60);
    return el;
  }
  function hentikanTimer(pertahankan) { if (!pertahankan && S.timer) { clearInterval(S.timer); S.timer = null; } }

  function layarMuat() {
    tampil('<div class="pahlawan"><div class="kerangka" style="width:120px;height:124px;border-radius:50%"></div><div class="kerangka" style="width:70%;height:30px"></div><div class="kerangka" style="width:50%;height:18px"></div></div>' +
      '<div class="ubin-grid"><div class="kerangka" style="height:84px"></div><div class="kerangka" style="height:84px"></div><div class="kerangka" style="height:84px"></div><div class="kerangka" style="height:84px"></div></div>', { arah: 0 });
  }

  function layarPesan(o) {
    var el = tampil('<div class="pahlawan">' + Maskot.svg(o.ekspresi || 'sedih', 130) + '<h1>' + esc(o.judul) + '</h1><p class="sub">' + esc(o.pesan) + '</p></div>' +
      (o.tombol ? '<div class="bawah"><button class="tombol penuh ' + (o.kelas || '') + '" type="button" id="aksiPesan">' + esc(o.tombol) + '</button></div>' : ''), { tengah: true });
    Maskot.gerak(el.querySelector('.maskot'), o.gerak || 'goyang');
    if (o.tombol) $('#aksiPesan').onclick = o.aksi;
  }

  /* ---------- Kode sesi (tanpa ?sesi di URL) ---------- */
  function layarKode() {
    var el = tampil('<div class="pahlawan">' + Maskot.svg('dadah', 130) + '<div class="merek">QInduction</div><h1>Masukkan kode sesi</h1>' +
      '<p class="sub">Pindai kode QR dari admin dengan kamera HP, atau ketik kode sesi yang tertera di bawah kode QR.</p></div>' +
      '<form class="isi" id="formKode" novalidate><div class="isian"><label for="kode">Kode sesi</label><input id="kode" class="kode-input" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="20" placeholder="contoh: Ab3dE9xKq2" data-fokus><span class="galat" id="galatKode"></span></div>' +
      '<div class="bawah"><button class="tombol penuh" type="submit">Lanjut</button></div></form>', { tengah: true });
    Maskot.gerak(el.querySelector('.maskot'), 'lompat');
    $('#formKode').onsubmit = function (e) {
      e.preventDefault();
      var k = $('#kode').value.trim().replace(/^.*[?&]sesi=/, '').replace(/[^A-Za-z0-9]/g, '');
      if (k.length < 6) { $('#galatKode').textContent = 'Kode sesi minimal 6 karakter.'; return; }
      history.replaceState(null, '', '?sesi=' + encodeURIComponent(k));
      mulaiDenganKode(k);
    };
  }

  function mulaiDenganKode(kode) {
    S.kode = kode;
    layarMuat();
    QI.Q('kuis.info', { sesi: kode }).then(function (info) {
      S.info = info;
      document.title = (info.judul || 'Kuis Induction K3') + ' · ' + info.nama_sesi;
      if (!info.aktif) return layarPesan({ judul: info.nama_sesi, pesan: info.pesan || 'Sesi kuis ini tidak aktif.' });
      layarSambutan();
    }).catch(function (er) {
      if (er.code === 'NOT_FOUND') return layarPesan({ judul: 'Sesi tidak ditemukan', pesan: er.message, tombol: 'Masukkan kode lain', kelas: 'biru', aksi: function () { history.replaceState(null, '', location.pathname); layarKode(); } });
      layarPesan({ ekspresi: 'kaget', judul: 'Gagal memuat kuis', pesan: er.message, tombol: 'Coba lagi', aksi: function () { mulaiDenganKode(kode); } });
    });
  }

  /* ---------- Sambutan ---------- */
  function layarSambutan() {
    var i = S.info, simpan = ambilP(), adaLanjut = simpan && (!simpan.deadline || simpan.deadline + 120000 > Date.now());
    var el = tampil('<div class="merek">QInduction <small>· ' + esc(i.perusahaan) + '</small></div>' +
      '<div class="pahlawan"><div class="balon">Halo! Siap ikut kuis induction K3? 👷</div>' + Maskot.svg('dadah', 140) +
      '<h1>' + esc(i.judul) + '</h1><span class="chip hijau">' + esc(i.nama_sesi) + '</span></div>' +
      '<div class="ubin-grid">' +
      '<div class="ubin"><span class="ik">📝</span><b>' + i.jumlah_soal + '</b><span>soal</span></div>' +
      '<div class="ubin"><span class="ik">⏱️</span><b>' + (i.batas_waktu_menit ? i.batas_waktu_menit + ' mnt' : 'Bebas') + '</b><span>' + (i.batas_waktu_menit ? 'batas waktu' : 'tanpa batas waktu') + '</span></div>' +
      '<div class="ubin"><span class="ik">🎯</span><b>' + i.nilai_lulus + '</b><span>nilai lulus</span></div>' +
      '<div class="ubin"><span class="ik">🔁</span><b>' + i.maks_percobaan + 'x</b><span>maks. percobaan</span></div></div>' +
      (adaLanjut ? '<div class="kartu-lanjut"><b>Kamu punya kuis yang belum selesai' + (simpan.nama ? ', ' + esc(simpan.nama.split(' ')[0]) : '') + '.</b><span>Jawabanmu tersimpan di perangkat ini. ' + (simpan.deadline ? 'Waktu tetap berjalan.' : '') + '</span><button class="tombol biru penuh" type="button" id="lanjutkan">Lanjutkan kuis</button></div>' : '') +
      '<div class="bawah"><button class="tombol penuh" type="button" id="mulaiIsi" ' + (adaLanjut ? '' : 'data-fokus') + '>' + (adaLanjut ? 'Mulai baru' : 'Isi data diri') + '</button></div>', { arah: -1 });
    Maskot.gerak(el.querySelector('.maskot'), 'masuk');
    setTimeout(function () { Maskot.gerak(el.querySelector('.maskot'), 'dadah'); }, 500);
    if (simpan && !adaLanjut) hapusP();
    $('#mulaiIsi').onclick = function () { layarIdentitas(); };
    if (adaLanjut) $('#lanjutkan').onclick = function () { S.p = simpan; muatGambar(S.p.soal); if (S.p.deadline && Date.now() > S.p.deadline) return kirim(true); layarKuis(S.p.idx || 0); };
  }

  /* ---------- Identitas ---------- */
  var FIELD = [
    ['nama', 'Nama lengkap', 'text', 'name', 'Sesuai KTP'],
    ['email', 'Email', 'email', 'email', 'Hasil kuis dikirim ke email ini'],
    ['posisi', 'Posisi / jabatan', 'text', 'organization-title', 'mis. Operator Crane, Rigger, Staf Admin'],
    ['nik', 'NIK', 'text', 'off', '16 digit sesuai KTP'],
    ['tempat_lahir', 'Tempat lahir', 'text', 'off', ''],
    ['tanggal_lahir', 'Tanggal lahir', 'date', 'bday', '']
  ];
  function validasi(d) {
    var g = {};
    if ((d.nama || '').trim().length < 3) g.nama = 'Nama minimal 3 huruf';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((d.email || '').trim())) g.email = 'Format email belum benar';
    if ((d.posisi || '').trim().length < 2) g.posisi = 'Posisi wajib diisi';
    if (!/^\d{16}$/.test(d.nik || '')) g.nik = 'NIK harus 16 digit angka';
    if ((d.tempat_lahir || '').trim().length < 2) g.tempat_lahir = 'Tempat lahir wajib diisi';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.tanggal_lahir || '')) g.tanggal_lahir = 'Tanggal lahir wajib diisi';
    if (!d.setuju) g.setuju = 'Centang persetujuan untuk melanjutkan';
    return g;
  }
  function layarIdentitas() {
    var i = S.info, lama = ambilId();
    var html = '<div class="kepala-layar"><button class="tombol-balik" type="button" id="balik" aria-label="Kembali">' + IKON.balik + '</button><h2>Data diri peserta</h2></div>' +
      '<form class="isi form-id" id="formId" novalidate>';
    var grup = [[FIELD[0]], [FIELD[1]], [FIELD[2]], [FIELD[3]], [FIELD[4], FIELD[5]]];
    grup.forEach(function (g) {
      html += g.length > 1 ? '<div class="dua">' : '';
      g.forEach(function (f) {
        var v = lama[f[0]] || '';
        html += '<div class="isian" data-f="' + f[0] + '"><label for="f-' + f[0] + '">' + f[1] + '</label>' +
          '<input id="f-' + f[0] + '" name="' + f[0] + '" type="' + f[2] + '" autocomplete="' + f[3] + '" value="' + esc(v) + '"' +
          (f[0] === 'nik' ? ' inputmode="numeric" maxlength="16" pattern="\\d{16}"' : '') + (f[0] === 'email' ? ' inputmode="email" autocapitalize="off" spellcheck="false"' : '') +
          (f[0] === 'tanggal_lahir' ? ' max="' + QI.tglMundur(365 * 15) + '" min="' + QI.tglMundur(365 * 80) + '"' : '') + (f[0] === 'nama' ? ' data-fokus' : '') + '>' +
          (f[0] === 'nik' ? '<span class="nik-hitung" id="nikHitung">' + v.length + '/16</span>' : '') +
          (f[4] ? '<span class="bantuan">' + f[4] + '</span>' : '') + '<span class="galat"></span></div>';
      });
      html += g.length > 1 ? '</div>' : '';
    });
    html += '<div class="pdp">' + esc(i.pemberitahuan_data) + '</div>' +
      '<div class="isian" data-f="setuju"><label class="centang"><input type="checkbox" id="f-setuju" name="setuju"><span>Saya menyetujui pemrosesan data diri saya untuk keperluan induction K3.</span></label><span class="galat"></span></div>' +
      (i.batas_waktu_menit ? '<div class="info-waktu">' + IKON.jam + '<span>Waktu ' + i.batas_waktu_menit + ' menit mulai berjalan saat kamu menekan <b>Mulai kuis</b>.</span></div>' : '') +
      '<div class="bawah"><button class="tombol penuh" type="submit" id="tombolMulai">Mulai kuis</button></div></form>';
    tampil(html);
    $('#balik').onclick = layarSambutan;
    var form = $('#formId'), nik = $('#f-nik');
    nik.addEventListener('input', function () { nik.value = nik.value.replace(/\D/g, '').slice(0, 16); $('#nikHitung').textContent = nik.value.length + '/16'; });
    form.addEventListener('input', QI.debounce(function () { simpanId(baca()); }, 400));
    form.addEventListener('input', function (e) { var g = e.target.closest('.isian'); if (g && g.classList.contains('salah')) { g.classList.remove('salah'); $('.galat', g).textContent = ''; } });
    function baca() { var d = {}; FIELD.forEach(function (f) { d[f[0]] = $('#f-' + f[0]).value.trim(); }); d.email = d.email.toLowerCase(); d.setuju = $('#f-setuju').checked; return d; }
    function tandai(g) {
      $$('.isian', form).forEach(function (el) { var f = el.getAttribute('data-f'); el.classList.toggle('salah', !!g[f]); var ge = $('.galat', el); if (ge) ge.textContent = g[f] || ''; });
      var pertama = $('.isian.salah input', form);
      if (pertama) { pertama.focus(); pertama.scrollIntoView({ block: 'center', behavior: QI.gerakKurang() ? 'auto' : 'smooth' }); }
    }
    form.onsubmit = function (e) {
      e.preventDefault();
      var d = baca(), g = validasi(d);
      if (Object.keys(g).length) return tandai(g);
      simpanId(d);
      var b = $('#tombolMulai');
      b.classList.add('memuat'); b.disabled = true;
      /* id_klien: sama untuk setiap ulangan permintaan ini, sehingga server tidak membuat percobaan ganda */
      var kId = 'qi_klien_' + S.kode, idKlien = '';
      try { idKlien = sessionStorage.getItem(kId) || ''; if (!idKlien) { idKlien = Date.now().toString(36) + Math.random().toString(36).slice(2, 10); sessionStorage.setItem(kId, idKlien); } } catch (x) { idKlien = Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
      var ramai = false;
      QI.T('kuis.mulai', { sesi: S.kode, identitas: d, id_klien: idKlien }, { bolehUlang: true, ulangMaks: 7, batasMs: 30000, saatUlang: function (n) {
        if (!ramai) { ramai = true; QI.toast('Server sedang ramai, mencoba lagi otomatis…', '', 3500); }
      } }).then(function (r) {
        try { sessionStorage.removeItem(kId); } catch (x) { }
        var lama = ambilP(), deadline = r.batas_ms ? Date.now() + (r.batas_ms - r.server_ms) : 0;
        S.p = {
          id_hasil: r.id_hasil, kunci: r.kunci, soal: r.soal, jawaban: (lama && lama.id_hasil === r.id_hasil) ? lama.jawaban : {},
          idx: (lama && lama.id_hasil === r.id_hasil) ? lama.idx || 0 : 0, deadline: deadline, percobaan_ke: r.percobaan_ke,
          maks: r.maks_percobaan, nama: r.nama, nama_sesi: r.nama_sesi
        };
        simpanP();
        muatGambar(r.soal);
        if (r.dilanjutkan) QI.toast('Melanjutkan kuis yang belum selesai', 'sukses');
        layarKuis(S.p.idx);
      }).catch(function (er) {
        b.classList.remove('memuat'); b.disabled = false;
        if (er.code === 'VALIDATION' && er.fields) return tandai(er.fields);
        if (er.code === 'JATAH_HABIS') return layarPesan({ judul: 'Jatah percobaan habis', pesan: er.message, tombol: 'Kembali', kelas: 'biru', aksi: layarSambutan });
        if (er.code === 'SUDAH_LULUS') return layarPesan({ ekspresi: 'senang', gerak: 'lompat', judul: 'Kamu sudah lulus!', pesan: er.message, tombol: 'Kembali', kelas: 'biru', aksi: layarSambutan });
        if (er.code === 'SESI_NONAKTIF') return layarPesan({ judul: 'Sesi sudah ditutup', pesan: er.message });
        QI.toast(er.message, 'galat', 4000);
      });
    };
  }

  /* ---------- Kuis ---------- */
  function layarKuis(idx, arah) {
    var p = S.p, n = p.soal.length;
    idx = Math.max(0, Math.min(n - 1, idx || 0));
    p.idx = idx; simpanP();
    var s = p.soal[idx], pilih = p.jawaban[s.id], terjawab = Object.keys(p.jawaban).length;
    var el = tampil('<div class="bilah-kuis"><button class="tutup-kuis" type="button" id="keluar" aria-label="Keluar dari kuis">' + IKON.x + '</button>' +
      '<div class="progres" role="progressbar" aria-valuemin="0" aria-valuemax="' + n + '" aria-valuenow="' + terjawab + '" aria-label="' + terjawab + ' dari ' + n + ' soal terjawab"><i style="width:' + (terjawab / n * 100) + '%"></i></div>' +
      (p.deadline ? '<span class="pewaktu" id="pewaktu" aria-live="off">' + IKON.jam + '<span id="sisaWaktu">--:--</span></span>' : '') + '</div>' +
      '<div class="isi"><div class="nomor-soal"><span class="no">Soal ' + (idx + 1) + ' dari ' + n + '</span><span class="chip">' + esc(s.kategori) + '</span></div>' +
      '<h1 class="pertanyaan" id="tanya">' + esc(s.pertanyaan) + '</h1>' +
      (s.gambar ? '<button class="gambar-soal" type="button" id="perbesar" aria-label="Perbesar gambar soal"><img src="' + esc(s.gambar) + '" alt="Gambar untuk soal ' + (idx + 1) + '" decoding="async"></button>' : '') +
      '<div class="opsi-daftar" role="radiogroup" aria-labelledby="tanya">' + s.opsi.map(function (o, i) {
        var h = 'ABCD'[i];
        return '<button class="opsi" type="button" role="radio" aria-checked="' + (pilih === h) + '" data-h="' + h + '"><span class="huruf">' + h + '</span><span>' + esc(o) + '</span></button>';
      }).join('') + '</div>' +
      '<button class="daftar-tombol" type="button" id="daftarSoal">Lihat semua soal (' + terjawab + '/' + n + ' terjawab)</button></div>' +
      '<div class="bawah"><div class="kaki-kuis">' + (idx > 0 ? '<button class="tombol putih" type="button" id="sebelum" aria-label="Soal sebelumnya">' + IKON.balik + '</button>' : '') +
      '<button class="tombol" type="button" id="lanjut" ' + (pilih ? '' : 'disabled') + '>' + (idx === n - 1 ? 'Selesai' : 'Lanjut') + '</button></div></div>',
      { arah: arah === undefined ? 1 : arah, pertahankanTimer: true });
    if (w.gsap && !QI.gerakKurang()) w.gsap.from($$('.opsi', el), { y: 14, opacity: 0, duration: .25, stagger: .05, delay: .08, ease: 'power2.out', clearProps: 'all' });
    $$('.opsi', el).forEach(function (b) {
      b.onclick = function () {
        var h = b.getAttribute('data-h');
        p.jawaban[s.id] = h; simpanP();
        $$('.opsi', el).forEach(function (x) { x.setAttribute('aria-checked', String(x === b)); });
        if (w.gsap && !QI.gerakKurang()) w.gsap.fromTo(b, { scale: .97 }, { scale: 1, duration: .25, ease: 'back.out(3)' });
        if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) { }
        $('#lanjut').disabled = false;
        var t = Object.keys(p.jawaban).length;
        $('.progres i', el).style.width = (t / n * 100) + '%';
        $('.progres', el).setAttribute('aria-valuenow', t);
        $('#daftarSoal').textContent = 'Lihat semua soal (' + t + '/' + n + ' terjawab)';
      };
    });
    $('#lanjut').onclick = function () { if (idx < n - 1) layarKuis(idx + 1, 1); else konfirmasiSelesai(); };
    if (idx > 0) $('#sebelum').onclick = function () { layarKuis(idx - 1, -1); };
    $('#keluar').onclick = function () {
      QI.konfirmasi({ judul: 'Keluar dari kuis?', pesan: 'Jawabanmu tersimpan di perangkat ini.' + (p.deadline ? ' Waktu pengerjaan tetap berjalan.' : '') + ' Kamu bisa melanjutkan dari halaman awal.', ya: 'Keluar', tidak: 'Lanjut mengerjakan', bahaya: true })
        .then(function (ya) { if (ya) layarSambutan(); });
    };
    $('#daftarSoal').onclick = bukaNavigasi;
    if ($('#perbesar')) $('#perbesar').onclick = function () { perbesarGambar(s.gambar, 'Soal ' + (idx + 1)); };
    mulaiTimer();
  }
  /* Gambar soal: dimuat lebih dulu agar tidak menunggu saat pindah soal */
  function muatGambar(soal) { (soal || []).forEach(function (s) { if (s.gambar) { var i = new Image(); i.decoding = 'async'; i.src = s.gambar; } }); }
  function perbesarGambar(src, judul) {
    QI.bukaLembar('<h3>' + esc(judul) + '</h3><img class="gambar-besar" src="' + esc(src) + '" alt="' + esc(judul) + '"><div class="aksi"><button class="tombol kecil" type="button" data-tutup>Tutup</button></div>', { label: 'Gambar soal' });
  }
  function bukaNavigasi() {
    var p = S.p, l = QI.bukaLembar('<h3>Daftar soal</h3><p>Hijau = sudah dijawab. Ketuk nomor untuk pindah soal.</p><div class="navigasi-soal">' +
      p.soal.map(function (s, i) { return '<button type="button" data-i="' + i + '" class="' + (p.jawaban[s.id] ? 'terjawab' : '') + (i === p.idx ? ' kini' : '') + '" aria-label="Soal ' + (i + 1) + (p.jawaban[s.id] ? ', sudah dijawab' : ', belum dijawab') + '">' + (i + 1) + '</button>'; }).join('') +
      '</div><div class="aksi"><button class="tombol putih kecil" type="button" data-tutup>Tutup</button><button class="tombol kecil" type="button" id="navSelesai">Selesai & kirim</button></div>', { label: 'Daftar soal' });
    $$('[data-i]', l.el).forEach(function (b) { b.onclick = function () { var i = +b.getAttribute('data-i'); l.tutup(); layarKuis(i, i < p.idx ? -1 : 1); }; });
    $('#navSelesai', l.el).onclick = function () { l.tutup(); konfirmasiSelesai(); };
  }
  function konfirmasiSelesai() {
    var p = S.p, kosong = p.soal.filter(function (s) { return !p.jawaban[s.id]; }).length;
    QI.konfirmasi({
      judul: kosong ? 'Masih ada ' + kosong + ' soal kosong' : 'Kirim jawaban sekarang?',
      pesan: kosong ? 'Soal yang tidak dijawab dihitung salah. Tetap kirim?' : 'Setelah dikirim, jawaban tidak bisa diubah.',
      ya: 'Kirim jawaban', tidak: kosong ? 'Kembali isi' : 'Periksa lagi'
    }).then(function (ya) {
      if (ya) kirim(false);
      else if (kosong) { var i = p.soal.findIndex(function (s) { return !p.jawaban[s.id]; }); layarKuis(i, -1); }
    });
  }
  function mulaiTimer() {
    if (!S.p || !S.p.deadline || S.timer) return;
    var cek = function () {
      var sisa = Math.ceil((S.p.deadline - Date.now()) / 1000), el = $('#sisaWaktu'), pill = $('#pewaktu');
      if (el) el.textContent = QI.durasi(Math.max(0, sisa));
      if (pill) pill.classList.toggle('gawat', sisa <= 60);
      if (sisa <= 0) {
        hentikanTimer();
        $$('.lapis').forEach(function (x) { x.remove(); });
        document.body.style.overflow = '';
        QI.toast('Waktu habis! Jawabanmu dikirim otomatis.', 'galat', 3500);
        kirim(true);
      }
    };
    cek();
    S.timer = setInterval(cek, 500);
  }

  /* ---------- Kirim & nilai ---------- */
  function kirim(otomatis) {
    var p = S.p;
    hentikanTimer();
    var el = tampil('<div class="pahlawan">' + Maskot.svg('mikir', 130) + '<h1>' + (otomatis ? 'Waktu habis!' : 'Menilai jawabanmu') + '</h1><p class="sub">Tunggu sebentar ya…</p><div class="titik-muat" aria-hidden="true"><i></i><i></i><i></i></div></div>', { tengah: true });
    Maskot.gerak(el.querySelector('.maskot'), 'goyang');
    var mulai = Date.now();
    var sub = el.querySelector('.sub');
    QI.T('kuis.kirim', { id_hasil: p.id_hasil, kunci: p.kunci, jawaban: p.jawaban }, { bolehUlang: true, ulangMaks: 8, batasMs: 30000, saatUlang: function (n) {
      if (sub) sub.textContent = 'Server sedang ramai, mencoba lagi otomatis (' + n + ')… Jawabanmu aman.';
    } }).then(function (r) {
      return QI.jeda(Math.max(0, 900 - (Date.now() - mulai))).then(function () { return r; });
    }).then(function (r) {
      hapusP();
      S.hasil = r;
      if (r.status === 'Kedaluwarsa') return layarPesan({ judul: 'Waktu sudah habis', pesan: r.pesan + ' Sisa percobaan: ' + r.sisa_percobaan + '.', tombol: 'Kembali ke awal', kelas: 'biru', aksi: layarSambutan });
      layarSkor();
    }).catch(function (er) {
      if (er.code === 'SESI_NONAKTIF') { hapusP(); return layarPesan({ judul: 'Sesi sudah ditutup', pesan: er.message }); }
      if (er.code === 'FORBIDDEN' || er.code === 'NOT_FOUND' || er.code === 'VALIDATION') { hapusP(); return layarPesan({ ekspresi: 'kaget', judul: 'Jawaban tidak dapat dikirim', pesan: er.message, tombol: 'Kembali ke awal', kelas: 'biru', aksi: layarSambutan }); }
      layarPesan({ ekspresi: 'kaget', judul: 'Gagal mengirim', pesan: er.message + ' Jawabanmu aman tersimpan di perangkat ini.', tombol: 'Coba kirim lagi', aksi: function () { kirim(otomatis); } });
    });
  }

  /* ---------- Skor ---------- */
  function layarSkor(ulang) {
    var r = S.hasil, lulus = r.lulus, nama = (r.nama || '').split(' ')[0];
    var keliling = 2 * Math.PI * 86;
    var salah = (r.pembahasan || []).filter(function (x) { return !x.benar; }).length;
    var el = tampil('<div class="pahlawan">' + Maskot.svg(lulus ? 'senang' : 'sedih', 110) +
      '<h1>' + (lulus ? 'Luar biasa, ' + esc(nama) + '!' : 'Jangan menyerah, ' + esc(nama) + '!') + '</h1></div>' +
      '<div class="cincin-skor"><svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="86" fill="none" stroke="#E5E5E5" stroke-width="18"/>' +
      '<circle id="busur" cx="100" cy="100" r="86" fill="none" stroke="' + (lulus ? '#58CC02' : '#FF4B4B') + '" stroke-width="18" stroke-linecap="round" stroke-dasharray="' + keliling + '" stroke-dashoffset="' + keliling + '"/></svg>' +
      '<div class="angka"><b id="angkaSkor">0</b><span>skor kamu</span></div></div>' +
      '<div style="text-align:center"><span class="status-lulus ' + (lulus ? 'ya' : 'tidak') + '">' + (lulus ? '✓ Lulus' : '✗ Belum lulus') + '</span></div>' +
      '<p class="pesan-hasil" style="text-align:center;margin:0 auto">' + esc(r.pesan) + '</p>' +
      '<div class="ubin-grid tiga"><div class="ubin"><b>' + r.benar + '/' + r.jumlah_soal + '</b><span>benar</span></div>' +
      '<div class="ubin"><b>' + QI.durasi(r.durasi_detik) + '</b><span>durasi</span></div><div class="ubin"><b>' + r.nilai_lulus + '</b><span>nilai lulus</span></div></div>' +
      '<div class="catatan-hasil"><div><span>Sesi</span><span>' + esc(r.nama_sesi) + '</span></div><div><span>Tanggal</span><span>' + QI.tglIndo(r.tanggal_mengerjakan) + '</span></div>' +
      '<div><span>Jam</span><span>' + esc(r.jam_mulai) + ' – ' + esc(r.jam_selesai) + ' WIB</span></div>' +
      '<div><span>Percobaan</span><span>ke-' + r.percobaan_ke + (lulus ? ' · selesai, tidak perlu mengulang' : ' · sisa ' + r.sisa_percobaan) + '</span></div>' +
      (r.email_aktif && r.email ? '<div><span>Hasil dikirim ke</span><span>' + esc(samarkanEmail(r.email)) + '</span></div>' : '') + '</div>' +
      '<div class="bawah statis">' + (r.pembahasan ? '<button class="tombol penuh ' + (salah ? '' : 'biru') + '" type="button" id="lihatKoreksi">' + (salah ? 'Lihat koreksi ' + salah + ' jawaban salah' : 'Lihat pembahasan') + '</button>' : '') +
      (!lulus && r.sisa_percobaan > 0 ? '<button class="tombol putih penuh" type="button" id="cobaLagi">Coba lagi (' + r.sisa_percobaan + ' tersisa)</button>' : '') +
      '<button class="tombol hantu penuh" type="button" id="selesai">Selesai</button></div>', { arah: 1 });
    var busur = $('#busur', el), angka = $('#angkaSkor', el), target = keliling * (1 - r.skor / 100);
    if (w.gsap && !QI.gerakKurang() && !ulang) {
      var o = { v: 0 };
      w.gsap.to(busur, { attr: { 'stroke-dashoffset': target }, duration: 1.3, ease: 'power2.out', delay: .2 });
      w.gsap.to(o, { v: r.skor, duration: 1.3, ease: 'power2.out', delay: .2, onUpdate: function () { angka.textContent = Math.round(o.v); } });
      Maskot.gerak(el.querySelector('.maskot'), lulus ? 'lompat' : 'goyang');
    } else { busur.setAttribute('stroke-dashoffset', target); angka.textContent = r.skor; }
    if (lulus && !ulang) setTimeout(konfeti, 700);
    if ($('#lihatKoreksi')) $('#lihatKoreksi').onclick = function () { S.saringan = salah ? 'salah' : 'semua'; layarPembahasan(); };
    if ($('#cobaLagi')) $('#cobaLagi').onclick = layarIdentitas;
    $('#selesai').onclick = function () { QI.Data.hapusSemua(); mulaiDenganKode(S.kode); };
  }
  function samarkanEmail(e) { var i = e.indexOf('@'); return i < 2 ? e : e.slice(0, 2) + '•••' + e.slice(i); }

  /* ---------- Pembahasan: jawaban salah dikoreksi dengan jawaban benar ---------- */
  function layarPembahasan() {
    var r = S.hasil, semua = r.pembahasan || [], salah = semua.filter(function (x) { return !x.benar; }), benar = semua.filter(function (x) { return x.benar; });
    var daftar = S.saringan === 'salah' ? salah : S.saringan === 'benar' ? benar : semua;
    var html = '<div class="kepala-layar"><button class="tombol-balik" type="button" id="balik" aria-label="Kembali ke skor">' + IKON.balik + '</button><h2>Koreksi jawaban</h2></div>' +
      '<div class="saringan" role="group" aria-label="Saring soal">' +
      [['salah', 'Salah (' + salah.length + ')'], ['benar', 'Benar (' + benar.length + ')'], ['semua', 'Semua (' + semua.length + ')']].map(function (x) {
        return '<button type="button" data-s="' + x[0] + '" aria-pressed="' + (S.saringan === x[0]) + '">' + x[1] + '</button>';
      }).join('') + '</div><div class="isi">';
    if (!daftar.length) html += '<div class="kosong-bahas">' + Maskot.svg('senang', 90) + '<p>' + (S.saringan === 'salah' ? 'Tidak ada jawaban salah. Hebat!' : 'Tidak ada soal di sini.') + '</p></div>';
    daftar.forEach(function (x) {
      html += '<article class="bahas' + (x.benar ? '' : ' salah') + '"><div class="atas"><span>Soal ' + x.no + ' · ' + esc(x.kategori) + '</span>' +
        (x.benar ? '<span class="chip hijau">✓ Benar</span>' : '<span class="chip merah">✗ ' + (x.jawab ? 'Salah' : 'Tidak dijawab') + '</span>') + '</div>' +
        '<p class="tanya">' + esc(x.pertanyaan) + '</p>' + (x.gambar ? '<img class="gambar-bahas" src="' + esc(x.gambar) + '" alt="Gambar soal ' + x.no + '" loading="lazy">' : '') + '<ul>' + x.opsi.map(function (o, i) {
          var h = 'ABCD'[i], kelas = h === x.kunci ? 'kunci' : (h === x.jawab ? 'jawab-salah' : ''), tag = '';
          if (h === x.kunci) tag = h === x.jawab ? 'Jawabanmu · benar' : 'Jawaban benar';
          else if (h === x.jawab) tag = 'Jawabanmu';
          return '<li class="' + kelas + '"><span class="h">' + h + '</span><span>' + esc(o) + (tag ? '<span class="tag">' + tag + '</span>' : '') + '</span></li>';
        }).join('') + '</ul>' + (x.penjelasan ? '<div class="jelas"><b>Penjelasan</b>' + esc(x.penjelasan) + '</div>' : '') + '</article>';
    });
    html += '</div><div class="bawah statis"><button class="tombol penuh" type="button" id="selesai">Selesai</button></div>';
    tampil(html, { arah: 1 });
    $('#balik').onclick = function () { layarSkorTanpaAnimasi(); };
    $$('[data-s]').forEach(function (b) { b.onclick = function () { S.saringan = b.getAttribute('data-s'); layarPembahasan(); }; });
    $('#selesai').onclick = function () { QI.Data.hapusSemua(); mulaiDenganKode(S.kode); };
  }
  function layarSkorTanpaAnimasi() { layarSkor(true); }

  /* ---------- Konfeti (canvas ringan) ---------- */
  function konfeti() {
    if (QI.gerakKurang()) return;
    var c = document.createElement('canvas'), ctx = c.getContext('2d'), dpr = w.devicePixelRatio || 1;
    c.id = 'konfeti'; c.width = innerWidth * dpr; c.height = innerHeight * dpr; c.setAttribute('aria-hidden', 'true');
    document.body.appendChild(c); ctx.scale(dpr, dpr);
    var warna = ['#58CC02', '#FFC800', '#1CB0F6', '#FF4B4B', '#CE82FF', '#FF9600'], bagian = [];
    for (var i = 0; i < 150; i++) bagian.push({ x: innerWidth / 2 + (Math.random() - .5) * 80, y: innerHeight * .35, vx: (Math.random() - .5) * 14, vy: -Math.random() * 14 - 4, r: Math.random() * 6 + 4, w: warna[i % warna.length], a: Math.random() * 6, va: (Math.random() - .5) * .4 });
    var t0 = performance.now();
    (function langkah(t) {
      var umur = (t - t0) / 1000;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      bagian.forEach(function (b) {
        b.vy += .35; b.vx *= .99; b.x += b.vx; b.y += b.vy; b.a += b.va;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a); ctx.globalAlpha = Math.max(0, 1 - umur / 3.2);
        ctx.fillStyle = b.w; ctx.fillRect(-b.r / 2, -b.r / 4, b.r, b.r / 2); ctx.restore();
      });
      if (umur < 3.2) requestAnimationFrame(langkah); else c.remove();
    })(t0);
  }

  /* ---------- Papan ketik: 1–4 / A–D memilih, Enter lanjut ---------- */
  document.addEventListener('keydown', function (e) {
    if (document.querySelector('.lapis') || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName)) return;
    var opsi = $$('.opsi');
    if (!opsi.length) return;
    var k = e.key.toUpperCase(), i = '1234'.indexOf(k) >= 0 ? '1234'.indexOf(k) : 'ABCD'.indexOf(k);
    if (k.length === 1 && i >= 0 && opsi[i]) { e.preventDefault(); opsi[i].click(); opsi[i].focus(); }
    else if (e.key === 'Enter' && $('#lanjut') && !$('#lanjut').disabled && !/BUTTON/.test(e.target.tagName)) { e.preventDefault(); $('#lanjut').click(); }
  });

  /* ---------- Mulai ---------- */
  /* Pengiriman email dipicu dengan jeda acak 1–6 dtk agar tidak bertumpuk saat banyak peserta selesai bersamaan
   * (pemicu berkala di server tetap memproses sisa antrean). */
  QI.API.onNq = QI.debounce(function () { setTimeout(function () { QI.API.panggil('email.kuras', {}, { diam: true }).catch(function () { }); }, 1000 + Math.random() * 5000); }, 600);
  function mulai() {
    if (!QI.urlSiap()) return layarPesan({ ekspresi: 'kaget', judul: 'Konfigurasi belum lengkap', pesan: 'Alamat server (GAS_API_URL) di js/config.js belum diisi. Hubungi admin.' });
    QI.API.hangatkan('kuis');
    var q = new URLSearchParams(location.search), kode = (q.get('sesi') || q.get('s') || '').replace(/[^A-Za-z0-9]/g, '');
    if (kode) mulaiDenganKode(kode); else layarKode();
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () { });
  mulai();
})(window);
