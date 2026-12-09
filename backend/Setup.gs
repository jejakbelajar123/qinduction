/* Setup.gs — setupAppEnvironment (jalankan sekali, aman diulang), reset sandi superadmin,
 * pemicu berkala (antrean email + hangatkan cache), dan hangatkan cache saat aplikasi dibuka. */

function setupAppEnvironment() {
  var l = LockService.getScriptLock();
  l.waitLock(30000);
  try {
    Logger.log('🚀 Memulai setup ' + APP_NAMA + ' v' + APP_VERSION + '…');
    /* 1. Spreadsheet database (dibuat sekali, ID disimpan di Script Properties) */
    var id = prop_('SPREADSHEET_ID'), ss = null;
    if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
    if (!ss) {
      ss = SpreadsheetApp.create('Database QInduction');
      setProp_('SPREADSHEET_ID', ss.getId());
      flushProp_();
      Logger.log('📄 Spreadsheet dibuat: ' + ss.getUrl());
    } else {
      Logger.log('📄 Spreadsheet sudah ada: ' + ss.getUrl());
    }
    _SS = ss;
    try { ss.setSpreadsheetTimeZone('Asia/Jakarta'); } catch (e) { }

    /* 2. Tab, kolom, format teks, konfigurasi bawaan */
    var lap = migrasiSkema_();
    var awal = ss.getSheetByName('Sheet1') || ss.getSheetByName('Lembar1');
    if (awal && ss.getSheets().length > 1 && awal.getLastRow() === 0) ss.deleteSheet(awal);
    Logger.log('🗂️ Tab: ' + lap.join(' · '));
    var rapi = rapikanDataV11_();
    if (rapi) Logger.log('🧹 Data lama disesuaikan v1.1: ' + rapi);
    var rapi12 = rapikanDataV12_();
    if (rapi12) Logger.log('🧹 Data lama disesuaikan v1.2: ' + rapi12);
    beriUsernameAdmin_();

    /* 3. Secret sesi (tidak ditimpa bila sudah ada) */
    secret_();

    /* 4. Bank soal awal (hanya bila tab Soal masih kosong) */
    var shSoal = ss.getSheetByName('Soal');
    if (shSoal.getLastRow() < 2) {
      var head = TAB.Soal.kolom, waktu = sekarangIso_(), seed = seedSoal_();
      var rows = seed.map(function (r, i) {
        var o = { id: r[0], kategori: r[1], kesulitan: r[2], pertanyaan: r[3], opsi_a: r[4], opsi_b: r[5], opsi_c: r[6], opsi_d: r[7], kunci: r[8], penjelasan: r[9], aktif: true, urutan: i + 1, dibuat_oleh: 'seed', diubah_pada: waktu };
        return head.map(function (c) { return sel_(o[c]); });
      });
      if (rows.length + 1 > shSoal.getMaxRows()) shSoal.insertRowsAfter(shSoal.getMaxRows(), rows.length + 1 - shSoal.getMaxRows());
      shSoal.getRange(2, 1, rows.length, head.length).setValues(rows);
      Logger.log('📚 ' + rows.length + ' soal K3 awal dimasukkan ke Bank Soal.');
    }

    /* 5. Akun superadmin pertama (hanya bila tab Admin kosong). Sandi hanya tampil sekali di log ini. */
    var shAdm = ss.getSheetByName('Admin');
    if (shAdm.getLastRow() < 2) {
      var email = '';
      try { email = Session.getEffectiveUser().getEmail(); } catch (e) { }
      if (!email) email = 'superadmin@contoh.com';
      var adm = { id: 'A' + uuid_().slice(0, 10).toUpperCase(), username: 'superadmin', email: email.toLowerCase(), nama: 'Superadmin', peran: 'superadmin', aktif: true, dibuat_oleh: 'setup', dibuat_pada: sekarangIso_(), login_terakhir: '' };
      shAdm.getRange(2, 1, 1, TAB.Admin.kolom.length).setValues([TAB.Admin.kolom.map(function (c) { return sel_(adm[c]); })]);
      var sandi = sandiAcak_(12);
      simpanSandi_(adm.id, sandi);
      flushProp_();
      Logger.log('🔐 AKUN SUPERADMIN (catat sekarang — sandi hanya tampil sekali di log ini):');
      Logger.log('   Username : ' + adm.username);
      Logger.log('   Email    : ' + adm.email + ' (untuk konfirmasi ganti username)');
      Logger.log('   Sandi : ' + sandi);
      Logger.log('   Lupa sandi? Jalankan fungsi resetSandiSuperadmin.');
    } else {
      Logger.log('👤 Akun admin sudah ada, tidak diubah.');
    }

    /* Patokan bank soal (cadangan yang bisa dipulihkan superadmin) — dibuat sekali bila belum ada */
    bersihkanCache(); _DB = {};
    if (pastikanPatokan_()) { flush_(); Logger.log('🗂️ Patokan bank soal dibuat dari ' + (metaPatokan_() || {}).jumlah + ' soal saat ini.'); }

    /* 6. Pemicu berkala & cache */
    pasangPemicu();
    bersihkanCache();
    Logger.log('✅ Setup selesai. Lanjutkan: Deploy → Deployment baru → Aplikasi web.');
  } finally {
    l.releaseLock();
  }
}

/* Membuat sandi baru untuk superadmin aktif pertama. Sandi tampil di Log eksekusi. */
function resetSandiSuperadmin() {
  var adm = null;
  DB.all('Admin').some(function (a) { if (a.peran === 'superadmin' && bool_(a.aktif)) { adm = a; return true; } return false; });
  if (!adm) { Logger.log('❌ Tidak ada superadmin aktif di tab Admin.'); return; }
  var sandi = sandiAcak_(12);
  simpanSandi_(adm.id, sandi);
  cabutSesi_(adm.id);
  CacheService.getScriptCache().remove('kunci_login_' + normUsername_(adm.username));
  flushProp_();
  Logger.log('🔐 Sandi baru superadmin — username: ' + (adm.username || '(belum ada, jalankan setupAppEnvironment)') + ' · sandi: ' + sandi);
}

/* v1.3: login memakai username. Admin lama yang belum punya username diberi username otomatis:
 * superadmin pertama → "superadmin", lainnya → bagian depan email (dirapikan, dibuat unik). Ditampilkan di log. */
function beriUsernameAdmin_() {
  var sh = ss_().getSheetByName('Admin'), last = sh.getLastRow();
  if (last < 2) return;
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var iU = head.indexOf('username'), iE = head.indexOf('email'), iP = head.indexOf('peran'), iN = head.indexOf('nama');
  if (iU < 0) return;
  var data = sh.getRange(2, 1, last - 1, head.length).getValues(), dipakai = {}, ubah = [];
  data.forEach(function (r) { var u = normUsername_(r[iU]); if (u) dipakai[u] = 1; });
  var adaSuper = false;
  data.forEach(function (r, i) {
    if (normUsername_(r[iU]) || !String(r[0])) return;
    var dasar = '';
    if (!adaSuper && r[iP] === 'superadmin' && !dipakai.superadmin) { dasar = 'superadmin'; adaSuper = true; }
    else dasar = String(r[iE] || r[iN] || 'admin').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]+/g, '').replace(/^[._-]+|[._-]+$/g, '').slice(0, 24);
    if (dasar.length < 3) dasar = (dasar + 'admin').slice(0, 24);
    var u = dasar, k = 2;
    while (dipakai[u]) u = dasar + k++;
    dipakai[u] = 1; r[iU] = u;
    ubah.push(i);
    Logger.log('👤 Username login untuk ' + r[iN] + ' (' + r[iE] + '): ' + u);
  });
  if (!ubah.length) return;
  sh.getRange(2, iU + 1, data.length, 1).setNumberFormat('@').setValues(data.map(function (r) { return [r[iU]]; }));
  bersihkanCache();
}

/* Pemicu tiap 5 menit: kirim sisa antrean email + hangatkan cache. Aman diulang (pemicu lama diganti). */
function pasangPemicu() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'pemicuBerkala') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('pemicuBerkala').timeBased().everyMinutes(5).create();
  Logger.log('⏱️ Pemicu berkala (5 menit) terpasang.');
}
function pemicuBerkala() {
  try { pulihkanAntrean_(); prosesAntrean_(20); } catch (e) { console.error('antrean: ' + e.message); }
  try { sinkronPeserta_(); } catch (e) { console.error('peserta: ' + e.message); }
  try { hangatkan_('tick'); } catch (e) { console.error('hangatkan: ' + e.message); }
}

/* Isi cache tabel (L1) agar permintaan pertama cepat. Dipanggil frontend lewat GET ?w=kuis|admin */
function hangatkan_(lingkup) {
  var c = CacheService.getScriptCache(), flag = 'warm_' + lingkup;
  if (c.get(flag)) return 'lewati';
  c.put(flag, '1', lingkup === 'tick' ? 240 : 60);
  var tab = ['Konfigurasi', 'SesiKuis', 'Soal'];
  if (lingkup !== 'kuis') tab = tab.concat(['Admin', 'Jatah', 'Peserta', 'Hasil']);
  else tab = tab.concat(['Jatah']);
  tab.forEach(function (t) { try { muatTabel_(t); } catch (e) { } });
  return 'ok';
}

/* v1.1: isi soal_ids/salah_ids hasil lama (untuk statistik soal) dan tandai kunci lulus pada Jatah.
 * Aman diulang: hanya mengisi yang masih kosong. Dipanggil dari setupAppEnvironment (sudah di dalam lock). */
function rapikanDataV11_() {
  bersihkanCache(); // header tab baru (hasil migrasi) harus terbaca, bukan header lama dari cache
  _DB = {}; _PEND = {};
  var nHasil = 0, nJatah = 0, perluDetail = DB.all('Hasil').filter(function (h) { return h.status === 'Selesai' && !h.soal_ids; });
  if (perluDetail.length) {
    var det = {};
    DB.all('HasilDetail').forEach(function (d) { det[d.id] = d; });
    perluDetail.forEach(function (h) {
      var d = det[h.id];
      if (!d) return;
      try {
        var snap = JSON.parse(d.soal_json || '[]'), jawab = JSON.parse(d.jawaban_json || '{}');
        DB.update('Hasil', h.id, {
          soal_ids: snap.map(function (s) { return s.id; }).join(','),
          salah_ids: snap.filter(function (s) { return String(jawab[s.id] || '').toUpperCase() !== s.k; }).map(function (s) { return s.id; }).join(',')
        });
        nHasil++;
      } catch (e) { }
    });
  }
  DB.all('Hasil').filter(function (h) { return h.status === 'Selesai' && bool_(h.lulus); }).forEach(function (h) {
    var jid = h.id_peserta + '_' + h.id_sesi, jt = DB.get('Jatah', jid);
    if (!jt || jt.lulus_pada) return;
    var waktu = String(h.tanggal_mengerjakan) + 'T' + String(h.jam_selesai || h.jam_mulai || '00:00:00');
    if (jt.direset_pada && String(jt.direset_pada) > waktu) return; // direset admin setelah lulus = kunci dibuka
    DB.update('Jatah', jid, { lulus_pada: waktu, id_hasil_lulus: h.id });
    nJatah++;
  });
  if (nHasil || nJatah) flush_();
  _DB = {};
  return nHasil || nJatah ? nHasil + ' hasil, ' + nJatah + ' kunci lulus' : '';
}

/* v1.2: salin identitas peserta (email, NIK, dll.) ke baris Hasil lama — kuis kini membaca riwayat dari tab Hasil saja */
function rapikanDataV12_() {
  bersihkanCache();
  _DB = {}; _PEND = {};
  var n = 0;
  DB.all('Hasil').forEach(function (h) {
    if (h.email) return;
    var ps = DB.get('Peserta', h.id_peserta);
    if (!ps || !ps.email) return;
    DB.update('Hasil', h.id, { email: String(ps.email).toLowerCase(), nik: ps.nik, tempat_lahir: ps.tempat_lahir, tanggal_lahir: ps.tanggal_lahir });
    n++;
  });
  if (n) flush_();
  _DB = {};
  return n ? n + ' hasil' : '';
}

/* Tab Peserta diringkas dari tab Hasil (dipanggil pemicu tiap 5 menit, di luar jalur kuis) */
function sinkronPeserta_() {
  return kunci_(function () {
    var m = {};
    DB.all('Hasil').forEach(function (h) {
      var x = m[h.id_peserta] = m[h.id_peserta] || { n: 0, terbaik: null, akhir: null, identitas: null };
      x.n++;
      if (h.status === 'Selesai') {
        x.terbaik = Math.max(x.terbaik === null ? 0 : x.terbaik, angka_(h.skor, 0));
        if (!x.akhir || waktuHasil_(h) > waktuHasil_(x.akhir)) x.akhir = h;
      }
      if (h.email && (!x.identitas || waktuHasil_(h) > waktuHasil_(x.identitas))) x.identitas = h;
    });
    var ubah = 0, sisip = [];
    Object.keys(m).forEach(function (pid) {
      var x = m[pid], ps = DB.get('Peserta', pid), id = x.identitas;
      var data = { jumlah_percobaan: x.n, skor_terbaik: x.terbaik === null ? '' : x.terbaik, status_terakhir: x.akhir ? (bool_(x.akhir.lulus) ? 'Lulus' : 'Belum Lulus') : '' };
      if (id) {
        data.nama = id.nama; data.email = id.email; data.posisi = id.posisi; data.nik = id.nik;
        data.tempat_lahir = id.tempat_lahir; data.tanggal_lahir = id.tanggal_lahir;
        data.persetujuan_data = fmt_(new Date(waktuHasil_(id)), "yyyy-MM-dd'T'HH:mm:ss");
      }
      if (ps) {
        var beda = Object.keys(data).some(function (k) { return String(ps[k]) !== String(data[k]); });
        if (beda) { data.diubah_pada = sekarangIso_(); DB.update('Peserta', pid, data); ubah++; }
      } else if (id) {
        data.id = pid; data.dibuat_pada = data.persetujuan_data; data.diubah_pada = sekarangIso_();
        sisip.push(data);
      }
    });
    if (sisip.length) DB.insert('Peserta', sisip);
    return { diubah: ubah, baru: sisip.length };
  }, 5000);
}
