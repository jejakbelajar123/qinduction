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
      var adm = { id: 'A' + uuid_().slice(0, 10).toUpperCase(), email: email.toLowerCase(), nama: 'Superadmin', peran: 'superadmin', aktif: true, dibuat_oleh: 'setup', dibuat_pada: sekarangIso_(), login_terakhir: '' };
      shAdm.getRange(2, 1, 1, TAB.Admin.kolom.length).setValues([TAB.Admin.kolom.map(function (c) { return sel_(adm[c]); })]);
      var sandi = sandiAcak_(12);
      simpanSandi_(adm.id, sandi);
      flushProp_();
      Logger.log('🔐 AKUN SUPERADMIN (catat sekarang — sandi hanya tampil sekali di log ini):');
      Logger.log('   Email : ' + adm.email);
      Logger.log('   Sandi : ' + sandi);
      Logger.log('   Lupa sandi? Jalankan fungsi resetSandiSuperadmin.');
    } else {
      Logger.log('👤 Akun admin sudah ada, tidak diubah.');
    }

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
  CacheService.getScriptCache().remove('kunci_login_' + String(adm.email).toLowerCase());
  flushProp_();
  Logger.log('🔐 Sandi baru superadmin ' + adm.email + ' : ' + sandi);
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
  try { hangatkan_('tick'); } catch (e) { console.error('hangatkan: ' + e.message); }
}

/* Isi cache tabel (L1) agar permintaan pertama cepat. Dipanggil frontend lewat GET ?w=kuis|admin */
function hangatkan_(lingkup) {
  var c = CacheService.getScriptCache(), flag = 'warm_' + lingkup;
  if (c.get(flag)) return 'lewati';
  c.put(flag, '1', lingkup === 'tick' ? 240 : 60);
  var tab = ['Konfigurasi', 'SesiKuis', 'Soal'];
  if (lingkup !== 'kuis') tab = tab.concat(['Admin', 'Jatah', 'StatSoal', 'Peserta', 'Hasil']);
  tab.forEach(function (t) { try { muatTabel_(t); } catch (e) { } });
  return 'ok';
}
