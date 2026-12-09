/* Soal.gs — Bank soal: daftar, tambah/ubah (format jawaban benar + 3 pilihan salah), hapus, centang aktif massal,
 * urutan, impor CSV (dry-run + upsert), dan unggah gambar soal ke Google Drive. */

function aksiSoal_() {
  return {
    'soal.list': { peran: SEMUA_ADMIN, fn: soalList_ },
    'soal.simpan': { peran: SEMUA_ADMIN, tulis: true, fn: soalSimpan_ },
    'soal.hapus': { peran: SEMUA_ADMIN, tulis: true, fn: soalHapus_ },
    'soal.aktif': { peran: SEMUA_ADMIN, tulis: true, fn: soalAktif_ },
    'soal.urutan': { peran: SEMUA_ADMIN, tulis: true, fn: soalUrutan_ },
    'soal.impor': { peran: SEMUA_ADMIN, tulis: true, fn: soalImpor_ },
    'soal.unggahGambar': { peran: SEMUA_ADMIN, tulis: true, kunciSendiri: true, fn: soalUnggahGambar_ },
    'kategori.list': { peran: SEMUA_ADMIN, fn: function () { return kategoriSoal_(); } },
    'kategori.simpan': { peran: SEMUA_ADMIN, tulis: true, fn: kategoriSimpan_ },
    'kategori.hapus': { peran: SEMUA_ADMIN, tulis: true, fn: kategoriHapus_ }
  };
}

function urutSoal_(a, b) {
  var d = angka_(a.urutan, 1e9) - angka_(b.urutan, 1e9);
  return d !== 0 ? d : String(a.id).localeCompare(String(b.id));
}
/* ---------- Kategori ----------
 * Daftar kategori = kategori yang tersimpan (Konfigurasi.daftar_kategori, termasuk kategori kosong) + kategori di soal. */
function kategoriTersimpan_() {
  var r = DB.get('Konfigurasi', 'daftar_kategori');
  try { var a = JSON.parse((r && r.nilai) || '[]'); return Array.isArray(a) ? a.map(String).filter(String) : []; } catch (e) { return []; }
}
function simpanKategoriTersimpan_(a) {
  var v = JSON.stringify(a.filter(function (x, i) { return x && a.indexOf(x) === i; }).sort(function (x, y) { return x.localeCompare(y, 'id'); }));
  if (DB.get('Konfigurasi', 'daftar_kategori')) DB.update('Konfigurasi', 'daftar_kategori', { nilai: v });
  else DB.insert('Konfigurasi', [{ kunci: 'daftar_kategori', nilai: v, keterangan: 'Daftar kategori soal (diatur dari Bank Soal → Kelola kategori)' }]);
}
function kategoriSoal_() {
  var m = {};
  kategoriTersimpan_().forEach(function (k) { m[k] = { nama: k, aktif: 0, jumlah: 0 }; });
  DB.all('Soal').forEach(function (s) {
    if (!s.kategori) return;
    var x = m[s.kategori] = m[s.kategori] || { nama: s.kategori, aktif: 0, jumlah: 0 };
    x.jumlah++;
    if (bool_(s.aktif)) x.aktif++;
  });
  return Object.keys(m).sort(function (a, b) { return a.localeCompare(b, 'id'); }).map(function (k) { return m[k]; });
}
function cariKategori_(nama) {
  var n = String(nama || '').toLowerCase();
  return kategoriSoal_().filter(function (k) { return k.nama.toLowerCase() === n; })[0] || null;
}
function namaKategoriValid_(nama) {
  var n = teks_(nama, 60).replace(/\s+/g, ' ');
  if (n.length < 2) throw galat_('VALIDATION', 'Nama kategori minimal 2 huruf.', { nama: 'Minimal 2 huruf' });
  if (/[|]/.test(n)) throw galat_('VALIDATION', 'Nama kategori tidak boleh memuat tanda |', { nama: 'Tanda | tidak boleh dipakai' });
  return n;
}
/* Ganti/hapus nama kategori di daftar kategori setiap sesi */
function ubahKategoriSesi_(lama, baru) {
  DB.all('SesiKuis').forEach(function (s) {
    var d = daftarKategori_(s.kategori_soal);
    if (d.indexOf(lama) < 0) return;
    var hasil = [];
    d.forEach(function (k) { var x = k === lama ? baru : k; if (x && hasil.indexOf(x) < 0) hasil.push(x); });
    DB.update('SesiKuis', s.id, { kategori_soal: hasil.join('|') });
  });
}

function kategoriSimpan_(ctx, p) {
  var nama = namaKategoriValid_(p.nama), lama = teks_(p.nama_lama, 60);
  var sama = cariKategori_(nama);
  if (!lama) {
    if (sama) throw galat_('VALIDATION', 'Kategori "' + sama.nama + '" sudah ada.', { nama: 'Sudah ada' });
    simpanKategoriTersimpan_(kategoriTersimpan_().concat([nama]));
    catatLog_(ctx, 'tambah_kategori', nama, '');
    return { nama: nama };
  }
  var k = cariKategori_(lama);
  if (!k) throw galat_('NOT_FOUND', 'Kategori "' + lama + '" tidak ditemukan.');
  if (sama && sama.nama !== k.nama) throw galat_('VALIDATION', 'Kategori "' + sama.nama + '" sudah ada. Untuk menggabungkan, hapus kategori ini lalu pilih "pindahkan soal".', { nama: 'Sudah ada' });
  var n = 0;
  DB.all('Soal').forEach(function (s) { if (s.kategori === k.nama) { DB.update('Soal', s.id, { kategori: nama, diubah_pada: sekarangIso_() }); n++; } });
  ubahKategoriSesi_(k.nama, nama);
  simpanKategoriTersimpan_(kategoriTersimpan_().filter(function (x) { return x !== k.nama; }).concat([nama]));
  catatLog_(ctx, 'ubah_kategori', k.nama, 'menjadi ' + nama + ' (' + n + ' soal)');
  return { nama: nama, soal_diubah: n };
}

function kategoriHapus_(ctx, p) {
  var k = cariKategori_(p.nama);
  if (!k) throw galat_('NOT_FOUND', 'Kategori tidak ditemukan.');
  var soal = DB.all('Soal').filter(function (s) { return s.kategori === k.nama; });
  var tujuan = p.pindah_ke ? cariKategori_(p.pindah_ke) : null;
  if (p.pindah_ke && (!tujuan || tujuan.nama === k.nama)) throw galat_('VALIDATION', 'Pilih kategori tujuan yang lain.', { pindah_ke: 'Pilih kategori lain' });
  if (soal.length && !tujuan && !bool_(p.hapus_soal)) {
    throw galat_('VALIDATION', 'Kategori ini berisi ' + soal.length + ' soal. Pilih: pindahkan soal ke kategori lain, atau hapus soalnya juga.', { pilihan: 'Pilih salah satu' });
  }
  if (!tujuan) {
    var kosong = DB.all('SesiKuis').filter(function (s) { var d = daftarKategori_(s.kategori_soal); return d.length === 1 && d[0] === k.nama && s.status !== 'Nonaktif'; });
    if (kosong.length) throw galat_('VALIDATION', 'Kategori ini satu-satunya kategori di sesi ' + kosong.map(function (s) { return '"' + s.nama_sesi + '"'; }).join(', ') + '. Ubah kategori sesi tersebut dulu, atau pilih "pindahkan soal".');
  }
  if (tujuan) soal.forEach(function (s) { DB.update('Soal', s.id, { kategori: tujuan.nama, diubah_pada: sekarangIso_() }); });
  else if (soal.length) DB.remove('Soal', soal.map(function (s) { return s.id; }));
  ubahKategoriSesi_(k.nama, tujuan ? tujuan.nama : '');
  simpanKategoriTersimpan_(kategoriTersimpan_().filter(function (x) { return x !== k.nama; }));
  catatLog_(ctx, 'hapus_kategori', k.nama, tujuan ? soal.length + ' soal dipindah ke ' + tujuan.nama : soal.length + ' soal dihapus');
  return { nama: k.nama, dipindah: tujuan ? soal.length : 0, dihapus: tujuan ? 0 : soal.length };
}

function soalList_() {
  return DB.all('Soal').sort(urutSoal_).map(function (s) {
    return {
      id: s.id, kategori: s.kategori, kesulitan: s.kesulitan, pertanyaan: s.pertanyaan,
      opsi_a: s.opsi_a, opsi_b: s.opsi_b, opsi_c: s.opsi_c, opsi_d: s.opsi_d,
      kunci: s.kunci, penjelasan: s.penjelasan, aktif: bool_(s.aktif), urutan: angka_(s.urutan, 0), diubah_pada: s.diubah_pada,
      gambar: s.gambar ? String(s.gambar) : '', gambar_url: s.gambar ? urlGambar_(s.gambar) : ''
    };
  });
}

/* Validasi & normalisasi satu soal. Kembalikan { soal } atau { galat: {field: pesan} } */
function normalSoal_(s) {
  var o = {
    kategori: teks_(s.kategori, 60), kesulitan: teks_(s.kesulitan, 10).toLowerCase() || 'sedang',
    pertanyaan: teks_(s.pertanyaan, 600), opsi_a: teks_(s.opsi_a, 300), opsi_b: teks_(s.opsi_b, 300),
    opsi_c: teks_(s.opsi_c, 300), opsi_d: teks_(s.opsi_d, 300), kunci: teks_(s.kunci, 1).toUpperCase(),
    penjelasan: teks_(s.penjelasan, 800)
  }, g = {};
  if (!o.kategori) g.kategori = 'Kategori wajib diisi';
  if (KESULITAN.indexOf(o.kesulitan) < 0) g.kesulitan = 'Pilih mudah, sedang, atau sulit';
  if (o.pertanyaan.length < 5) g.pertanyaan = 'Pertanyaan minimal 5 karakter';
  ['opsi_a', 'opsi_b', 'opsi_c', 'opsi_d'].forEach(function (k) { if (!o[k]) g[k] = 'Pilihan wajib diisi'; });
  if (['A', 'B', 'C', 'D'].indexOf(o.kunci) < 0) g.kunci = 'Kunci harus A, B, C, atau D';
  var opsi = [o.opsi_a, o.opsi_b, o.opsi_c, o.opsi_d].map(function (x) { return x.toLowerCase(); });
  if (!g.opsi_a && opsi.some(function (x, i) { return opsi.indexOf(x) !== i; })) g.opsi_d = 'Ada pilihan yang sama persis';
  return Object.keys(g).length ? { galat: g } : { soal: o };
}
function idSoalBaru_(semua) {
  var maks = 0;
  semua.forEach(function (s) { var m = /^K(\d+)$/.exec(String(s.id)); if (m) maks = Math.max(maks, +m[1]); });
  var n = String(maks + 1);
  while (n.length < 3) n = '0' + n;
  return 'K' + n;
}

/* Format baru dari form admin: jawaban_benar + opsi_salah[3] → opsi_a..d + kunci.
 * Soal baru: posisi jawaban benar diacak. Soal lama: tetap di huruf kuncinya semula. */
function dariJawabanBenar_(s, lama) {
  var benar = teks_(s.jawaban_benar, 300), salah = (s.opsi_salah || []).slice(0, 3).map(function (x) { return teks_(x, 300); }), g = {};
  if (!benar) g.jawaban_benar = 'Jawaban benar wajib diisi';
  [0, 1, 2].forEach(function (i) {
    var x = salah[i] || '';
    if (!x) g['opsi_salah_' + (i + 1)] = 'Pilihan salah wajib diisi';
    else if (benar && x.toLowerCase() === benar.toLowerCase()) g['opsi_salah_' + (i + 1)] = 'Sama dengan jawaban benar';
    else if (salah.slice(0, i).some(function (y) { return y.toLowerCase() === x.toLowerCase(); })) g['opsi_salah_' + (i + 1)] = 'Pilihan salah ganda';
  });
  if (Object.keys(g).length) throw galat_('VALIDATION', 'Periksa kembali isian soal.', g);
  var kunci = lama && /^[ABCD]$/.test(String(lama.kunci)) ? String(lama.kunci) : 'ABCD'[Math.floor(Math.random() * 4)];
  var o = { kunci: kunci }, j = 0;
  'ABCD'.split('').forEach(function (h) { o['opsi_' + h.toLowerCase()] = h === kunci ? benar : salah[j++]; });
  return o;
}

function soalSimpan_(ctx, p) {
  var s = Object.assign({}, p.soal || {}), lama = s.id ? DB.get('Soal', s.id) : null;
  if (s.jawaban_benar !== undefined) Object.assign(s, dariJawabanBenar_(s, lama));
  var hasil = normalSoal_(s);
  if (hasil.galat) throw galat_('VALIDATION', 'Periksa kembali isian soal.', hasil.galat);
  var o = hasil.soal, waktu = sekarangIso_();
  o.diubah_pada = waktu;
  if (s.gambar !== undefined) {
    var g = teks_(s.gambar, 100);
    if (g && !/^[\w-]{20,100}$/.test(g)) throw galat_('VALIDATION', 'Gambar soal tidak valid. Unggah ulang gambarnya.', { gambar: 'Unggah ulang gambar' });
    o.gambar = g;
  }
  if (lama) {
    if (s.aktif !== undefined) o.aktif = bool_(s.aktif);
    DB.update('Soal', s.id, o);
    catatLog_(ctx, 'ubah_soal', s.id, o.pertanyaan.slice(0, 80));
    return { id: s.id };
  }
  var semua = DB.all('Soal');
  o.id = idSoalBaru_(semua);
  o.aktif = s.aktif === undefined ? true : bool_(s.aktif);
  o.urutan = semua.reduce(function (m, x) { return Math.max(m, angka_(x.urutan, 0)); }, 0) + 1;
  o.dibuat_oleh = ctx.user.e;
  DB.insert('Soal', [o]);
  catatLog_(ctx, 'tambah_soal', o.id, o.pertanyaan.slice(0, 80));
  return { id: o.id };
}

function soalHapus_(ctx, p) {
  var ids = (p.ids || []).map(String).filter(function (id) { return DB.get('Soal', id); });
  if (!ids.length) throw galat_('VALIDATION', 'Tidak ada soal yang dipilih.');
  var n = DB.remove('Soal', ids);
  catatLog_(ctx, 'hapus_soal', ids.slice(0, 20).join(','), n + ' soal');
  return { terhapus: n };
}

function soalAktif_(ctx, p) {
  var aktif = bool_(p.aktif), ids = (p.ids || []).map(String), kat = p.kategori ? String(p.kategori) : '';
  var target = DB.all('Soal').filter(function (s) { return kat ? s.kategori === kat : ids.indexOf(String(s.id)) >= 0; });
  target.forEach(function (s) { if (bool_(s.aktif) !== aktif) DB.update('Soal', s.id, { aktif: aktif }); });
  catatLog_(ctx, aktif ? 'aktifkan_soal' : 'nonaktifkan_soal', kat || ids.slice(0, 20).join(','), target.length + ' soal');
  return { diubah: target.length };
}

function soalUrutan_(ctx, p) {
  var ids = (p.ids || []).map(String), n = 0;
  ids.forEach(function (id, i) {
    var s = DB.get('Soal', id);
    if (s && angka_(s.urutan, -1) !== i + 1) { DB.update('Soal', id, { urutan: i + 1 }); n++; }
  });
  if (n) catatLog_(ctx, 'urutkan_soal', '', n + ' soal');
  return { diubah: n };
}

/* Impor idempoten: kunci = id bila ada, atau teks pertanyaan (huruf kecil). dryRun = hanya menghitung. */
function soalImpor_(ctx, p) {
  var rows = (p.rows || []).slice(0, 2000), dry = p.dryRun !== false;
  var semua = DB.all('Soal'), byId = {}, byQ = {};
  semua.forEach(function (s) { byId[String(s.id)] = s; byQ[String(s.pertanyaan).toLowerCase().trim()] = s; });
  var res = { ditambah: 0, diperbarui: 0, dilewati: 0, tidakValid: 0, contohGalat: [] };
  var baru = [], lihat = {}, urutan = semua.reduce(function (m, x) { return Math.max(m, angka_(x.urutan, 0)); }, 0);
  var waktu = sekarangIso_(), sementara = semua.slice();
  rows.forEach(function (r, i) {
    var h = normalSoal_(r);
    if (h.galat) {
      res.tidakValid++;
      if (res.contohGalat.length < 10) res.contohGalat.push({ baris: i + 2, galat: Object.keys(h.galat).map(function (k) { return h.galat[k]; }).join('; ') });
      return;
    }
    var o = h.soal, kQ = o.pertanyaan.toLowerCase(), id = teks_(r.id, 20);
    var kunciAlami = id || kQ;
    if (lihat[kunciAlami]) { res.dilewati++; return; }
    lihat[kunciAlami] = 1;
    var ada = (id && byId[id]) || byQ[kQ];
    if (ada) {
      var berubah = ['kategori', 'kesulitan', 'pertanyaan', 'opsi_a', 'opsi_b', 'opsi_c', 'opsi_d', 'kunci', 'penjelasan']
        .some(function (k) { return String(ada[k]) !== String(o[k]); });
      if (!berubah) { res.dilewati++; return; }
      res.diperbarui++;
      if (!dry) { o.diubah_pada = waktu; DB.update('Soal', ada.id, o); }
    } else {
      res.ditambah++;
      o.id = id && /^[A-Za-z0-9_-]{1,20}$/.test(id) && !byId[id] ? id : idSoalBaru_(sementara);
      o.aktif = r.aktif === undefined || r.aktif === '' ? true : bool_(r.aktif);
      o.urutan = ++urutan;
      o.dibuat_oleh = ctx.user.e;
      o.diubah_pada = waktu;
      byId[o.id] = o; sementara.push(o);
      baru.push(o);
    }
  });
  if (!dry && baru.length) DB.insert('Soal', baru);
  if (!dry) catatLog_(ctx, 'impor_soal', '', res);
  res.dryRun = dry;
  return res;
}

/* ---------- Gambar soal (Google Drive) ---------- */
function urlGambar_(id) { return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(String(id)) + '&sz=w' + GAMBAR.lebar; }

function folderGambar_() {
  var id = prop_('GAMBAR_FOLDER_ID');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { } }
  var baru = DriveApp.createFolder('QInduction - Gambar Soal');
  baru.setDescription('Gambar soal kuis QInduction. Jangan hapus atau ganti nama berkas di folder ini.');
  setProp_('GAMBAR_FOLDER_ID', baru.getId());
  return baru;
}

/* Tidak memakai lock: hanya menulis ke Drive. Klien sudah mengecilkan gambar (maks ±1200 px). */
function soalUnggahGambar_(ctx, p) {
  var tipe = String(p.tipe || '').toLowerCase(), data = String(p.data || '').replace(/^data:[^,]*,/, '');
  if (GAMBAR.tipe.indexOf(tipe) < 0) throw galat_('VALIDATION', 'Format gambar harus JPG, PNG, atau WebP.');
  if (!data || data.length > Math.ceil(GAMBAR.maksByte * 4 / 3) + 8) throw galat_('VALIDATION', 'Ukuran gambar maksimal ' + Math.round(GAMBAR.maksByte / 1e6 * 10) / 10 + ' MB.');
  var bytes;
  try { bytes = Utilities.base64Decode(data); } catch (e) { throw galat_('VALIDATION', 'Data gambar rusak. Pilih ulang gambarnya.'); }
  var ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[tipe];
  var file = folderGambar_().createFile(Utilities.newBlob(bytes, tipe, 'soal-' + fmt_(new Date(), 'yyyyMMdd-HHmmss') + '-' + uuid_().slice(0, 6) + '.' + ext));
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); }
  catch (e) {
    try { file.setTrashed(true); } catch (x) { }
    throw galat_('VALIDATION', 'Gambar tidak bisa dibagikan publik (dibatasi kebijakan akun Google). Peserta tidak akan bisa melihatnya.');
  }
  catatLog_(ctx, 'unggah_gambar', file.getId(), Math.round(bytes.length / 1024) + ' KB');
  return { id: file.getId(), url: urlGambar_(file.getId()) };
}
