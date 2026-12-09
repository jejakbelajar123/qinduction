/* Soal.gs — Bank soal: daftar, tambah/ubah, hapus, centang aktif massal, urutan, impor CSV (dry-run + upsert). */

function aksiSoal_() {
  return {
    'soal.list': { peran: SEMUA_ADMIN, fn: soalList_ },
    'soal.simpan': { peran: SEMUA_ADMIN, tulis: true, fn: soalSimpan_ },
    'soal.hapus': { peran: SEMUA_ADMIN, tulis: true, fn: soalHapus_ },
    'soal.aktif': { peran: SEMUA_ADMIN, tulis: true, fn: soalAktif_ },
    'soal.urutan': { peran: SEMUA_ADMIN, tulis: true, fn: soalUrutan_ },
    'soal.impor': { peran: SEMUA_ADMIN, tulis: true, fn: soalImpor_ }
  };
}

function urutSoal_(a, b) {
  var d = angka_(a.urutan, 1e9) - angka_(b.urutan, 1e9);
  return d !== 0 ? d : String(a.id).localeCompare(String(b.id));
}
function kategoriSoal_() {
  var m = {};
  DB.all('Soal').forEach(function (s) { if (s.kategori) m[s.kategori] = (m[s.kategori] || 0) + (bool_(s.aktif) ? 1 : 0); });
  return Object.keys(m).sort().map(function (k) { return { nama: k, aktif: m[k] }; });
}

function soalList_() {
  return DB.all('Soal').sort(urutSoal_).map(function (s) {
    return {
      id: s.id, kategori: s.kategori, kesulitan: s.kesulitan, pertanyaan: s.pertanyaan,
      opsi_a: s.opsi_a, opsi_b: s.opsi_b, opsi_c: s.opsi_c, opsi_d: s.opsi_d,
      kunci: s.kunci, penjelasan: s.penjelasan, aktif: bool_(s.aktif), urutan: angka_(s.urutan, 0), diubah_pada: s.diubah_pada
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

function soalSimpan_(ctx, p) {
  var s = p.soal || {}, hasil = normalSoal_(s);
  if (hasil.galat) throw galat_('VALIDATION', 'Periksa kembali isian soal.', hasil.galat);
  var o = hasil.soal, waktu = sekarangIso_();
  o.diubah_pada = waktu;
  if (s.id && DB.get('Soal', s.id)) {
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
