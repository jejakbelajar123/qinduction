/* admin.js — Inti portal admin: ikon, tema, sesi login (token + boot tersimpan), router instan
 * (kerangka hanya bila > 90 ms, penjaga urutan, segarkan diam), navigasi, prefetch niat, login 1 panggilan. */
(function (w) {
  'use strict';
  var QI = w.QI, esc = QI.esc, $ = QI.$, $$ = QI.$$, API = QI.API, Data = QI.Data;
  QI.aksiBaca('auth.boot dash.data soal.list sesi.list hasil.list hasil.detail konfig.get admin.list log.list migrasi.pindai auth.akun ai.status soal.opsiAI kategori.list patokan.status');

  /* ---------- Ikon (garis 24px) ---------- */
  var JALUR = {
    grafik: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', qr: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
    buku: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 21.5A2.5 2.5 0 0 1 6.5 19H20v3H6.5"/>',
    tabel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>', gerigi: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    orang: '<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M17 3.5a4 4 0 0 1 0 8M22 21v-1a6 6 0 0 0-4-5.6"/>',
    jam: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    unduh: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>', unggah: '<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>',
    salin: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    cari: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', keluar: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    kunci: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 1 1 8 0v4"/>', pensil: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    hapus: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    mata: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>',
    atas: '<path d="M12 19V5M5 12l7-7 7 7"/>', bawah: '<path d="M12 5v14M19 12l-7 7-7-7"/>', segar: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5"/>',
    surat: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>', lainnya: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
    tautan: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    main: '<path d="M6 4l14 8-14 8z"/>', jeda: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
    bulan: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>', matahari: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    ajaib: '<path d="M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8L19 13M17.8 6.2L19 5M3 21l9-9M12.2 6.2L11 5"/>',
    gambar: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
    cek: '<path d="M20 6L9 17l-5-5"/>', reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>'
  };
  function ikon(n, uk) { return '<svg width="' + (uk || 20) + '" height="' + (uk || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (JALUR[n] || '') + '</svg>'; }

  /* ---------- Tema ---------- */
  var Tema = {
    pilihan: function () { try { return localStorage.getItem('qi_tema') || 'sistem'; } catch (e) { return 'sistem'; } },
    terapkan: function (t) {
      try { localStorage.setItem('qi_tema', t); } catch (e) { }
      var g = t === 'gelap' || (t === 'sistem' && w.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.setAttribute('data-tema', g ? 'gelap' : 'terang');
      if (Router.kini) Router.tampilkan({ diam: true });
    }
  };

  /* ---------- Sesi login ---------- */
  var HST = {};
  var Sesi = {
    uid: '', boot: null,
    token: function () { try { return localStorage.getItem('qi_token') || ''; } catch (e) { return ''; } },
    simpanToken: function (t) { API.token = t; try { localStorage.setItem('qi_token', t); } catch (e) { } },
    terapkanBoot: function (b) {
      this.boot = b; this.uid = b.me.id; Data.uid = b.me.id;
      try { localStorage.setItem('qi_uid', b.me.id); localStorage.setItem('boot_' + b.me.id, JSON.stringify(b)); } catch (e) { }
    },
    bootTersimpan: function () {
      try { var uid = localStorage.getItem('qi_uid'); if (!uid) return null; this.uid = uid; Data.uid = uid; return JSON.parse(localStorage.getItem('boot_' + uid) || 'null'); } catch (e) { return null; }
    },
    hapus: function () {
      Data.hapusSemua(); HST = {}; Halaman._hst = HST;
      try { localStorage.removeItem('qi_token'); localStorage.removeItem('qi_uid'); Object.keys(localStorage).forEach(function (k) { if (/^(boot_|swr_)/.test(k)) localStorage.removeItem(k); }); Object.keys(sessionStorage).forEach(function (k) { if (/^(boot_|swr_)/.test(k)) sessionStorage.removeItem(k); }); } catch (e) { }
      API.token = ''; this.boot = null; this.uid = '';
    },
    berakhir: function (pesan) {
      if (!Sesi.boot && !Sesi.token()) return;
      Sesi.hapus();
      $$('.lapis').forEach(function (x) { x.remove(); });
      document.body.style.overflow = '';
      layarMasuk(pesan || 'Sesi berakhir. Silakan masuk lagi.');
    },
    superadmin: function () { return this.boot && this.boot.me.peran === 'superadmin'; }
  };
  API.onToken = function (t) { Sesi.simpanToken(t); };
  API.onAuthHabis = function (m) { Sesi.berakhir(m); };

  /* ---------- Router ---------- */
  var Halaman = { _hst: HST };
  var Router = {
    seq: 0, kini: null,
    daftar: function (id, def) { Halaman[id] = def; },
    parse: function () {
      var h = (location.hash || '').replace(/^#\/?/, ''), bag = h.split('?'), q = {};
      new URLSearchParams(bag[1] || '').forEach(function (v, k) { q[k] = v; });
      return { id: bag[0] || 'dashboard', q: q };
    },
    boleh: function (id) { return Sesi.boot && Sesi.boot.menu.some(function (m) { return m.id === id; }); },
    tampilkan: function (opsi) {
      opsi = opsi || {};
      var self = this, r = this.parse(), def = Halaman[r.id];
      if (!def || !this.boleh(r.id)) { if (location.hash !== '#/dashboard') { location.replace('#/dashboard'); } return; }
      var seq = ++this.seq, isi = $('#isi');
      if (!isi) return;
      var ganti = !this.kini || this.kini.id !== r.id;
      this.kini = r;
      tandaiNav(r.id);
      var judul = (Sesi.boot.menu.filter(function (m) { return m.id === r.id; })[0] || {}).judul || '';
      if ($('#judulAtas')) $('#judulAtas').textContent = judul;
      document.title = judul + ' · Admin QInduction';
      var el = document.createElement('div'), nanti = [];
      el.className = 'hal';
      var ctx = {
        el: el, q: r.q, hst: HST[r.id] = HST[r.id] || {},
        basi: function () { return seq !== self.seq; },
        nanti: function (fn) { nanti.push(fn); },
        render: function () { self.tampilkan({ diam: true }); }
      };
      var kerangka = (!opsi.diam && ganti) ? setTimeout(function () { if (seq === self.seq) isi.innerHTML = kerangkaHalaman(def.kerangka); }, 90) : null;
      if (opsi.diam && !ganti) isi.classList.add('memuat-ulang');
      Promise.resolve().then(function () { return def.render(ctx); }).then(function () {
        clearTimeout(kerangka);
        if (ctx.basi()) return;
        var y = w.scrollY;
        isi.replaceChildren(el);
        isi.classList.remove('memuat-ulang');
        if (opsi.diam || !ganti) w.scrollTo(0, y); else w.scrollTo(0, 0);
        nanti.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
      }).catch(function (er) {
        clearTimeout(kerangka);
        if (ctx.basi()) return;
        isi.classList.remove('memuat-ulang');
        if (er && er.code === 'AUTH_REQUIRED') return;
        isi.innerHTML = '<div class="hal"><div class="panel kosong">' + Maskot.svg('kaget', 96) + '<h3>Gagal memuat halaman</h3><p>' + esc(er && er.message || 'Terjadi kesalahan.') + '</p><button class="tombol kecil" type="button" id="cobaMuat">Coba lagi</button></div></div>';
        $('#cobaMuat').onclick = function () { Router.tampilkan(); };
      });
    },
    segarkanDiam: QI.debounce(function () { if (Router.kini && !document.querySelector('.lapis')) Router.tampilkan({ diam: true }); }, 120)
  };
  Data.onBerubah = function () { Router.segarkanDiam(); };
  w.addEventListener('hashchange', function () { if (Sesi.boot) Router.tampilkan(); });

  function kerangkaHalaman(jenis) {
    var b = '<div class="kerangka-hal"><div class="kerangka" style="height:44px;width:min(420px,70%)"></div>';
    if (jenis === 'dashboard') b += '<div class="ubin-stat">' + '<div class="kerangka" style="height:96px"></div>'.repeat(4) + '</div><div class="kerangka" style="height:280px"></div>';
    else b += '<div class="kerangka" style="height:84px"></div>'.repeat(5);
    return b + '</div>';
  }

  /* ---------- Tulis: aksi tulis + data halaman ini dalam 1 panggilan, lalu gambar ulang ---------- */
  function tulis(aksi, payload, o) {
    o = o || {};
    var r = Router.kini, def = r && Halaman[r.id], sesudah = def && def.muat ? def.muat(r.q, HST[r.id] || {}) : [];
    return QI.T(aksi, payload, { sesudah: sesudah, lengkap: true }).then(function (res) {
      if (!o.tanpaGambar) Router.tampilkan({ diam: true });
      return res.data;
    });
  }
  /* Simpan di latar: lembar langsung tertutup (terasa instan), permintaan berjalan di belakang.
   * Bila server menolak (mis. galat validasi), lembar muncul lagi dengan isian utuh dan pesan galatnya. */
  function simpanLatar(l, kerja, teks) {
    var lapis = l.el.parentNode, info = QI.toast(teks || 'Menyimpan…', '', 30000);
    lapis.style.display = 'none';
    if (!document.querySelector('.lapis:not([style*="none"])')) document.body.style.overflow = '';
    return kerja().then(function (r) { info.hapus(); l.tutup(); return r; }, function (er) {
      info.hapus();
      lapis.style.display = '';
      document.body.style.overflow = 'hidden';
      throw er;
    });
  }
  /* Galat validasi → tandai isian di dalam form */
  function tandaiGalat(form, er) {
    $$('.isian', form).forEach(function (g) { g.classList.remove('salah'); var ge = $('.galat', g); if (ge) ge.textContent = ''; });
    if (!er.fields) return false;
    var ada = false;
    Object.keys(er.fields).forEach(function (k) {
      var g = $('[data-f="' + k + '"]', form);
      if (g) { ada = true; g.classList.add('salah'); var ge = $('.galat', g); if (ge) ge.textContent = er.fields[k]; }
    });
    return ada;
  }
  function tombolMuat(b, ya) { if (!b) return; b.classList.toggle('memuat', ya); b.disabled = ya; }
  function salinTeks(t, label) {
    var ok = function () { QI.toast((label || 'Teks') + ' tersalin', 'sukses'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { cadanganSalin(t); });
    else cadanganSalin(t);
  }
  function cadanganSalin(t) {
    var l = QI.bukaLembar('<h3>Salin manual</h3><p>Teks sudah terpilih. Tekan Ctrl+C (atau tahan lalu Salin di HP).</p><textarea class="input" rows="3" readonly></textarea><div class="aksi"><button class="tombol kecil" type="button" data-tutup>Tutup</button></div>');
    var ta = $('textarea', l.el); ta.value = t; ta.focus(); ta.select();
  }

  /* ---------- Layar masuk ---------- */
  function layarMasuk(pesan, o) {
    o = o || {};
    var root = $('#root');
    root.innerHTML = '<main class="masuk"><form class="masuk-kartu" id="formMasuk" novalidate>' +
      '<div class="kepala">' + Maskot.svg('dadah', 96) + '<h1>Portal Admin QInduction</h1><p class="sub">Kelola bank soal, sesi kuis, dan hasil peserta.</p></div>' +
      (pesan ? '<div class="kotak-pesan ' + (o.jenis || 'info') + '" role="status">' + esc(pesan) + '</div>' : '') +
      (!QI.urlSiap() ? '<div class="kotak-pesan galat">Alamat server (GAS_API_URL) di <b>js/config.js</b> belum diisi.</div>' : '') +
      '<div class="kotak-pesan galat" id="galatMasuk" hidden></div>' +
      '<div class="isian"><label for="username">Username</label><input id="username" type="text" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="30" autofocus value="' + esc(o.username || '') + '"></div>' +
      '<div class="isian"><label for="sandi">Sandi</label><div style="position:relative"><input id="sandi" type="password" autocomplete="current-password" style="padding-right:52px">' +
      '<button type="button" class="tmb" id="lihatSandi" aria-label="Tampilkan sandi" style="position:absolute;right:6px;top:8px">' + ikon('mata') + '</button></div></div>' +
      '<button class="tombol penuh" type="submit" id="tombolMasuk">Masuk</button>' +
      '<p class="sub" style="text-align:center;font-size:13px;color:var(--teks-lemah)">Lupa sandi? Hubungi superadmin untuk mereset sandi Anda.</p></form></main>';
    Maskot.gerak($('.maskot', root), 'dadah');
    API.hangatkan('admin');
    $('#lihatSandi').onclick = function () { var s = $('#sandi'); s.type = s.type === 'password' ? 'text' : 'password'; };
    $('#formMasuk').onsubmit = function (e) {
      e.preventDefault();
      var username = $('#username').value.trim().toLowerCase(), sandi = $('#sandi').value, g = $('#galatMasuk'), b = $('#tombolMasuk');
      if (!username || !sandi) { g.hidden = false; g.textContent = 'Isi username dan sandi.'; return; }
      g.hidden = true; tombolMuat(b, true);
      var lambat = setTimeout(function () { g.hidden = false; g.className = 'kotak-pesan info'; g.textContent = 'Sedang menghubungkan ke server… biasanya hanya beberapa detik.'; }, 3000);
      Data.hapusSemua();
      var tujuan = Router.parse().id, def = Halaman[tujuan] || Halaman.dashboard;
      var muat = def && def.muat ? def.muat({}, {}) : [];
      QI.T('auth.login', { username: username, sandi: sandi }, { lengkap: true, sesudah: [['auth.boot', {}]].concat(muat) }).then(function (res) {
        clearTimeout(lambat);
        Sesi.simpanToken(res.data.token);
        var boot = res.sesudah && res.sesudah[0];
        if (!boot || !boot.ok) return QI.T('auth.boot', {}).then(function (b) { Sesi.terapkanBoot(b); pasangShell(); });
        Sesi.terapkanBoot(boot.data);
        (res.sesudah || []).slice(1).forEach(function (r, i) { if (r && r.ok) Data.pasang(muat[i][0], muat[i][1], r.data); });
        pasangShell();
      }).catch(function (er) {
        clearTimeout(lambat);
        tombolMuat(b, false);
        g.hidden = false; g.className = 'kotak-pesan galat'; g.textContent = er.message;
        $('#sandi').select();
      });
    };
  }

  /* ---------- Kerangka aplikasi ---------- */
  function inisial(n) { return String(n || '?').split(/\s+/).map(function (x) { return x[0]; }).join('').slice(0, 2).toUpperCase(); }
  function pasangShell() {
    var b = Sesi.boot, menu = b.menu, utama = menu.slice(0, 4);
    var navSisi = menu.map(function (m) { return '<a href="#/' + m.id + '" data-nav="' + m.id + '">' + ikon(m.ikon, 22) + '<span>' + esc(m.judul) + '</span></a>'; }).join('');
    var navBawah = utama.map(function (m) { return '<a href="#/' + m.id + '" data-nav="' + m.id + '">' + ikon(m.ikon) + '<span>' + esc(m.judul.split(' ')[0]) + '</span></a>'; }).join('') +
      '<button type="button" id="navLainnya">' + ikon('lainnya') + '<span>Lainnya</span></button>';
    $('#root').innerHTML = '<div class="shell"><aside class="sisi"><div class="merek-admin">' + Maskot.svg('senang', 44) + '<div><b>QInduction</b><small>' + esc(b.branding.perusahaan) + '</small></div></div>' +
      '<nav class="menu" aria-label="Menu utama">' + navSisi + '</nav>' +
      '<div class="pengguna"><div class="nama"><span class="avatar" aria-hidden="true">' + esc(inisial(b.me.nama)) + '</span><div><b>' + esc(b.me.nama) + '</b><small>' + esc(b.me.peranLabel) + ' · @' + esc(b.me.username || '') + '</small></div></div>' +
      '<div class="baris-tombol"><button class="tombol putih kecil" type="button" data-akun>' + ikon('kunci', 16) + 'Akun</button><button class="tombol putih kecil" type="button" data-tema-ganti aria-label="Ganti tema">' + ikon(document.documentElement.getAttribute('data-tema') === 'gelap' ? 'matahari' : 'bulan', 16) + '</button></div></div></aside>' +
      '<div><header class="bilah-atas">' + Maskot.svg('senang', 34) + '<h1 id="judulAtas"></h1><button class="avatar" type="button" data-akun aria-label="Akun">' + esc(inisial(b.me.nama)) + '</button></header>' +
      '<main class="utama"><div id="isi" aria-live="polite"></div></main></div>' +
      '<nav class="nav-bawah" aria-label="Menu">' + navBawah + '</nav></div>';
    $$('[data-akun]').forEach(function (x) { x.onclick = bukaAkun; });
    $$('[data-tema-ganti]').forEach(function (x) { x.onclick = function () { Tema.terapkan(document.documentElement.getAttribute('data-tema') === 'gelap' ? 'terang' : 'gelap'); pasangShell(); }; });
    $('#navLainnya').onclick = bukaLainnya;
    Router.kini = null;
    Router.tampilkan();
    /* Prefetch saat idle: data 4 menu teratas */
    Data.prefetch(menu.slice(0, 5).reduce(function (a, m) { var d = Halaman[m.id]; return d && d.muat ? a.concat(d.muat({}, HST[m.id] || {})) : a; }, []));
  }
  function tandaiNav(id) {
    $$('[data-nav]').forEach(function (a) { if (a.getAttribute('data-nav') === id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  }
  /* Prefetch niat: kursor/jari mendekati tautan menu */
  var niat = {};
  ['mouseover', 'touchstart', 'focusin'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#/"]');
      if (!a || !Sesi.boot) return;
      var id = a.getAttribute('href').slice(2).split(/[?\/]/)[0], d = Halaman[id];
      if (!d || !d.muat || Date.now() - (niat[id] || 0) < 30000) return;
      niat[id] = Date.now();
      Data.prefetch(d.muat({}, HST[id] || {}), true);
    }, { passive: true });
  });

  function bukaLainnya() {
    var sisa = Sesi.boot.menu.slice(4);
    var l = QI.bukaLembar('<h3>Menu lainnya</h3><nav class="menu">' + sisa.map(function (m) { return '<a href="#/' + m.id + '" data-nav="' + m.id + '">' + ikon(m.ikon, 22) + '<span>' + esc(m.judul) + '</span></a>'; }).join('') +
      '<a href="#" data-x="akun">' + ikon('kunci', 22) + '<span>Akun & sandi</span></a><a href="#" data-x="tema">' + ikon('bulan', 22) + '<span>Ganti tema terang/gelap</span></a><a href="#" data-x="keluar">' + ikon('keluar', 22) + '<span>Keluar</span></a></nav>', { label: 'Menu lainnya' });
    $$('a[data-nav]', l.el).forEach(function (a) { a.addEventListener('click', function () { l.tutup(); }); });
    $('[data-x="akun"]', l.el).onclick = function (e) { e.preventDefault(); l.tutup(); bukaAkun(); };
    $('[data-x="tema"]', l.el).onclick = function (e) { e.preventDefault(); l.tutup(); Tema.terapkan(document.documentElement.getAttribute('data-tema') === 'gelap' ? 'terang' : 'gelap'); pasangShell(); };
    $('[data-x="keluar"]', l.el).onclick = function (e) { e.preventDefault(); l.tutup(); keluar(); };
  }
  function keluar() { Sesi.hapus(); location.hash = ''; layarMasuk('Anda sudah keluar.'); }
  function bukaAkun() {
    var b = Sesi.boot;
    var l = QI.bukaLembar('<h3>Akun saya</h3><dl class="kv"><dt>Nama</dt><dd>' + esc(b.me.nama) + '</dd><dt>Username</dt><dd>' + esc(b.me.username || '-') + '</dd><dt>Email</dt><dd>' + esc(b.me.email) + '</dd><dt>Peran</dt><dd>' + esc(b.me.peranLabel) + '</dd></dl>' +
      formUsernameHtml('Ganti username', 'Tautan konfirmasi dikirim ke email Anda (' + b.me.email + '). Username baru berlaku setelah tautan itu dibuka.') +
      '<form class="form-grid" id="formEmail" novalidate><h3 style="font-size:16px">Ganti email</h3><div id="emailTertunda"></div>' +
      '<div class="isian" data-f="email_baru"><label for="eBaru">Email baru</label><input id="eBaru" type="email" inputmode="email" autocapitalize="off" spellcheck="false" maxlength="120" placeholder="nama@perusahaan.com">' +
      '<span class="bantuan">Email dipakai untuk konfirmasi ganti username. Tautan konfirmasi dikirim ke email baru; email baru berlaku setelah tautan itu dibuka.</span><span class="galat"></span></div>' +
      '<div class="aksi"><button class="tombol putih kecil" type="submit" id="tEmail">' + ikon('surat', 16) + 'Kirim tautan konfirmasi</button></div></form>' +
      '<form class="form-grid" id="formSandi" novalidate><h3 style="font-size:16px">Ganti sandi</h3>' +
      '<div class="isian" data-f="lama"><label for="sLama">Sandi lama</label><input id="sLama" type="password" autocomplete="current-password"><span class="galat"></span></div>' +
      '<div class="isian" data-f="sandi"><label for="sBaru">Sandi baru</label><input id="sBaru" type="password" autocomplete="new-password"><span class="bantuan">Minimal 8 karakter, huruf dan angka.</span><span class="galat"></span></div>' +
      '<div class="aksi"><button class="tombol merah kecil" type="button" id="tKeluar">' + ikon('keluar', 16) + 'Keluar</button><button class="tombol kecil" type="submit" id="tSandi">Simpan sandi</button></div></form>', { label: 'Akun' });
    $('#tKeluar', l.el).onclick = function () { l.tutup(); keluar(); };
    var akun = QI.T('auth.akun', {}, { diam: true });
    pasangGantiUsername(l.el, null, function () { return akun.then(function (a) { return a.username_tertunda; }); });
    pasangGantiEmail(l.el, null, function () { return akun.then(function (a) { return a.email_tertunda; }); });
    $('#formSandi', l.el).onsubmit = function (e) {
      e.preventDefault();
      var tb = $('#tSandi', l.el);
      tombolMuat(tb, true);
      QI.T('auth.gantiSandi', { lama: $('#sLama', l.el).value, baru: $('#sBaru', l.el).value }).then(function (r) {
        Sesi.simpanToken(r.token); l.tutup(); QI.toast('Sandi diganti. Perangkat lain otomatis keluar.', 'sukses', 3500);
      }).catch(function (er) { tombolMuat(tb, false); if (!tandaiGalat($('#formSandi', l.el), er)) QI.toast(er.message, 'galat'); });
    };
  }

  /* ---------- Ganti email (dipakai di Akun saya & Kelola Admin) ---------- */
  function asalPortal() { return location.origin + location.pathname; }
  function pasangGantiEmail(akar, idAdmin, ambilTertunda, setelah) {
    var kotak = $('#emailTertunda', akar), form = $('#formEmail', akar);
    function gambarTertunda(t) {
      if (!kotak) return;
      kotak.innerHTML = t ? '<div class="kotak-pesan kuning">Menunggu konfirmasi: <b>' + esc(t.email) + '</b><br><small>Buka tautan di email tersebut sebelum ' + QI.tglPanjang(new Date(t.sampai).toISOString().slice(0, 10)) + ', ' + new Date(t.sampai).toTimeString().slice(0, 5) + '. Belum menerima? Periksa folder spam atau kirim ulang.</small>' +
        '<div class="baris-aksi" style="margin-top:8px"><button class="tombol putih kecil" type="button" data-ge="ulang">Kirim ulang</button><button class="tombol hantu kecil" type="button" data-ge="batal">Batalkan</button></div></div>' : '';
      if (t) {
        $('[data-ge="ulang"]', kotak).onclick = function () { $('#eBaru', akar).value = t.email; kirim(this); };
        $('[data-ge="batal"]', kotak).onclick = function () {
          var b = this; tombolMuat(b, true);
          QI.T('admin.batalGantiEmail', idAdmin ? { id: idAdmin } : {}).then(function () { gambarTertunda(null); QI.toast('Permintaan ganti email dibatalkan', 'sukses'); if (setelah) setelah(); })
            .catch(function (er) { tombolMuat(b, false); QI.toast(er.message, 'galat'); });
        };
      }
    }
    function kirim(tombol) {
      var baru = $('#eBaru', akar).value.trim(), tb = tombol || $('#tEmail', akar);
      tandaiGalat(form, {});
      if (!baru) return tandaiGalat(form, { fields: { email_baru: 'Isi email baru' } });
      tombolMuat(tb, true);
      var p = { email_baru: baru, asal: asalPortal() };
      if (idAdmin) p.id = idAdmin;
      QI.T('admin.mintaGantiEmail', p).then(function (r) {
        tombolMuat(tb, false);
        $('#eBaru', akar).value = '';
        gambarTertunda({ email: r.email_baru, sampai: r.sampai });
        QI.toast('Tautan konfirmasi dikirim ke ' + r.email_baru, 'sukses', 3500);
        if (setelah) setelah();
      }).catch(function (er) { tombolMuat(tb, false); if (!tandaiGalat(form, er)) QI.toast(er.message, 'galat', 4000); });
    }
    form.onsubmit = function (e) { e.preventDefault(); kirim(); };
    if (ambilTertunda) Promise.resolve(ambilTertunda()).then(gambarTertunda).catch(function () { });
  }

  /* ---------- Ganti username (konfirmasi lewat tautan di email admin) ---------- */
  function formUsernameHtml(judul, bantuan) {
    return '<form class="form-grid" id="formUsername" novalidate>' + (judul ? '<h3 style="font-size:16px">' + esc(judul) + '</h3>' : '') + '<div id="usernameTertunda"></div>' +
      '<div class="isian" data-f="username_baru"><label for="uBaru">Username baru</label><input id="uBaru" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="30" placeholder="mis. budi.hse">' +
      '<span class="bantuan">' + esc(bantuan) + ' Huruf kecil, angka, titik, garis bawah, atau tanda hubung; 3–30 karakter.</span><span class="galat"></span></div>' +
      '<div class="aksi"><button class="tombol putih kecil" type="submit" id="tUsername">' + ikon('surat', 16) + 'Kirim tautan konfirmasi</button></div></form>';
  }
  function pasangGantiUsername(akar, idAdmin, ambilTertunda, setelah) {
    var kotak = $('#usernameTertunda', akar), form = $('#formUsername', akar);
    if (!form) return;
    function gambarTertunda(t, email) {
      if (!kotak) return;
      kotak.innerHTML = t ? '<div class="kotak-pesan kuning">Menunggu konfirmasi username baru: <b>' + esc(t.username) + '</b><br><small>Buka tautan yang dikirim ke email' + (email ? ' ' + esc(email) : '') + ' sebelum ' + QI.tglPanjang(new Date(t.sampai).toISOString().slice(0, 10)) + ', ' + new Date(t.sampai).toTimeString().slice(0, 5) + '. Sampai saat itu, username lama tetap dipakai untuk masuk. Belum menerima? Periksa folder spam atau kirim ulang.</small>' +
        '<div class="baris-aksi" style="margin-top:8px"><button class="tombol putih kecil" type="button" data-gu="ulang">Kirim ulang</button><button class="tombol hantu kecil" type="button" data-gu="batal">Batalkan</button></div></div>' : '';
      if (t) {
        $('[data-gu="ulang"]', kotak).onclick = function () { $('#uBaru', akar).value = t.username; kirim(this); };
        $('[data-gu="batal"]', kotak).onclick = function () {
          var b = this; tombolMuat(b, true);
          QI.T('admin.batalGantiUsername', idAdmin ? { id: idAdmin } : {}).then(function () { gambarTertunda(null); QI.toast('Permintaan ganti username dibatalkan', 'sukses'); if (setelah) setelah(); })
            .catch(function (er) { tombolMuat(b, false); QI.toast(er.message, 'galat'); });
        };
      }
    }
    function kirim(tombol) {
      var baru = $('#uBaru', akar).value.trim().toLowerCase(), tb = tombol || $('#tUsername', akar);
      tandaiGalat(form, {});
      if (!baru) return tandaiGalat(form, { fields: { username_baru: 'Isi username baru' } });
      tombolMuat(tb, true);
      var p = { username_baru: baru, asal: asalPortal() };
      if (idAdmin) p.id = idAdmin;
      QI.T('admin.mintaGantiUsername', p).then(function (r) {
        tombolMuat(tb, false);
        $('#uBaru', akar).value = '';
        gambarTertunda({ username: r.username_baru, sampai: r.sampai }, r.email);
        QI.toast('Tautan konfirmasi dikirim ke ' + r.email, 'sukses', 3500);
        if (setelah) setelah();
      }).catch(function (er) { tombolMuat(tb, false); if (!tandaiGalat(form, er)) QI.toast(er.message, 'galat', 4000); });
    }
    form.onsubmit = function (e) { e.preventDefault(); kirim(); };
    if (ambilTertunda) Promise.resolve(ambilTertunda()).then(function (t) { gambarTertunda(t); }).catch(function () { });
  }
  /* Tautan dari email: #verifikasi-username=<token> */
  function verifikasiUsername(t) {
    $('#root').innerHTML = '<main class="masuk"><div class="masuk-kartu"><div class="kepala">' + Maskot.svg('mikir', 96) + '<h1>Mengonfirmasi username…</h1><p class="sub">Sebentar ya.</p></div></div></main>';
    QI.T('admin.verifikasiUsername', { t: t }).then(function (r) {
      var pesan = r.sudah ? 'Username ' + r.username + ' sudah aktif.' : 'Username berhasil diganti menjadi ' + r.username + '.';
      var idSesi = idDariToken(Sesi.token());
      if (idSesi && idSesi !== r.id) { QI.toast(pesan, 'sukses', 4000); return mulaiBiasa(); }
      Sesi.hapus();
      layarMasuk(pesan + ' Silakan masuk dengan username baru dan sandi yang sama.', { jenis: 'ok', username: r.username });
    }).catch(function (er) { if (Sesi.token()) { QI.toast(er.message, 'galat', 5000); return mulaiBiasa(); } layarMasuk(er.message, { jenis: 'galat' }); });
  }

  function idDariToken(t) {
    try { var b = String(t || '').split('.')[0].replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '='; return JSON.parse(atob(b)).id || ''; } catch (e) { return ''; }
  }
  /* Tautan dari email: #verifikasi-email=<token> */
  function verifikasiEmail(t) {
    $('#root').innerHTML = '<main class="masuk"><div class="masuk-kartu"><div class="kepala">' + Maskot.svg('mikir', 96) + '<h1>Mengonfirmasi email…</h1><p class="sub">Sebentar ya.</p></div></div></main>';
    QI.T('admin.verifikasiEmail', { t: t }).then(function (r) {
      var pesan = r.sudah ? 'Email ' + r.email + ' sudah aktif.' : 'Email berhasil diganti menjadi ' + r.email + '.';
      /* Browser ini sedang dipakai admin lain (mis. superadmin yang membuat permintaan): tetap masuk */
      var idSesi = idDariToken(Sesi.token());
      if (idSesi && idSesi !== r.id) { QI.toast(pesan, 'sukses', 4000); return mulaiBiasa(); }
      Sesi.hapus();
      layarMasuk(pesan + ' Username dan sandi Anda tidak berubah.', { jenis: 'ok' });
    }).catch(function (er) { if (Sesi.token()) { QI.toast(er.message, 'galat', 5000); return mulaiBiasa(); } layarMasuk(er.message, { jenis: 'galat' }); });
  }

  /* ---------- Mulai ---------- */
  function mulai() {
    var ve = /^#verifikasi-email=([\w.-]+)$/.exec(location.hash || '');
    if (ve) { history.replaceState(null, '', location.pathname); return verifikasiEmail(ve[1]); }
    var vu = /^#verifikasi-username=([\w.-]+)$/.exec(location.hash || '');
    if (vu) { history.replaceState(null, '', location.pathname); return verifikasiUsername(vu[1]); }
    mulaiBiasa();
  }
  function mulaiBiasa() {
    var token = Sesi.token();
    if (!token) return layarMasuk();
    API.token = token;
    var bootLama = Sesi.bootTersimpan();
    if (bootLama) {
      /* F5 tanpa menunggu: gambar dari boot tersimpan + cache SWR, lalu periksa boot di latar */
      Sesi.terapkanBoot(bootLama); Data.pulihkanSesi(); pasangShell();
      API.panggil('auth.boot', {}, { diam: true }).then(function (b) {
        if (QI.hashData(b) !== QI.hashData(bootLama)) { Sesi.terapkanBoot(b); pasangShell(); }
      }).catch(function () { });
      return;
    }
    $('#root').innerHTML = '<div class="masuk"><div class="titik-muat" style="display:flex;gap:6px"><div class="kerangka" style="width:min(420px,90vw);height:120px"></div></div></div>';
    QI.Q('auth.boot', {}).then(function (b) { Sesi.terapkanBoot(b); pasangShell(); }).catch(function (er) { if (er.code !== 'AUTH_REQUIRED') layarMasuk(er.message); });
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () { });
  w.Admin = { Router: Router, Halaman: Halaman, Sesi: Sesi, HST: function () { return HST; }, ikon: ikon, tulis: tulis, simpanLatar: simpanLatar, tandaiGalat: tandaiGalat, tombolMuat: tombolMuat, salinTeks: salinTeks, Tema: Tema, pasangGantiEmail: pasangGantiEmail, pasangGantiUsername: pasangGantiUsername, formUsernameHtml: formUsernameHtml };
  /* admin-halaman.js mendaftarkan halaman lalu memanggil Admin.mulai() */
  w.Admin.mulai = mulai;
})(window);
