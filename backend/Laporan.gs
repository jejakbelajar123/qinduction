/* Laporan.gs — Data dashboard dari HASIL AKHIR (percobaan terakhir tiap peserta per sesi):
 * KPI, tren harian, distribusi skor, kelulusan per posisi, soal paling sering salah, penguasaan per kategori. */

function aksiLaporan_() {
  return { 'dash.data': { peran: SEMUA_ADMIN, fn: dashData_ } };
}

function dashData_(ctx, p) {
  var r = rentang_(p), idSesi = teks_(p.id_sesi, 20), hariIni = fmt_(new Date(), 'yyyy-MM-dd');
  var semuaPercobaan = DB.all('Hasil').filter(function (h) { return !idSesi || h.id_sesi === idSesi; });
  var akhir = hasilTerakhir_(semuaPercobaan).map(function (x) { return x.h; });
  var dalam = akhir.filter(function (h) { var t = String(h.tanggal_mengerjakan); return t >= r.dari && t <= r.sampai; });
  var selesai = dalam.filter(function (h) { return h.status === 'Selesai'; });
  var lulus = selesai.filter(function (h) { return bool_(h.lulus); });
  var unik = {}, unikLulus = {};
  selesai.forEach(function (h) { unik[h.id_peserta] = 1; if (bool_(h.lulus)) unikLulus[h.id_peserta] = 1; });
  var jumlahSkor = selesai.reduce(function (s, h) { return s + angka_(h.skor, 0); }, 0);
  var jumlahDurasi = selesai.reduce(function (s, h) { return s + angka_(h.durasi_detik, 0); }, 0);

  /* Tren per hari dalam rentang (maks 92 hari) */
  var tren = [], peta = {};
  var t0 = new Date(r.dari + 'T00:00:00'), t1 = new Date(r.sampai + 'T00:00:00');
  for (var t = t0.getTime(), n = 0; t <= t1.getTime() && n < 92; t += 864e5, n++) {
    var kunci = fmt_(new Date(t), 'yyyy-MM-dd');
    peta[kunci] = { tanggal: kunci, percobaan: 0, lulus: 0 };
    tren.push(peta[kunci]);
  }
  selesai.forEach(function (h) { var x = peta[h.tanggal_mengerjakan]; if (x) { x.percobaan++; if (bool_(h.lulus)) x.lulus++; } });

  /* Distribusi skor per rentang 10 */
  var dist = [];
  for (var b = 0; b < 10; b++) dist.push({ label: (b * 10) + '–' + (b === 9 ? 100 : b * 10 + 9), jumlah: 0, bawah: b * 10 });
  selesai.forEach(function (h) { dist[Math.min(9, Math.floor(angka_(h.skor, 0) / 10))].jumlah++; });

  /* Per posisi: 8 posisi terbanyak */
  var pos = {};
  selesai.forEach(function (h) {
    var k = teks_(h.posisi, 60) || '(kosong)', x = pos[k] = pos[k] || { posisi: k, percobaan: 0, lulus: 0, skor: 0 };
    x.percobaan++; x.skor += angka_(h.skor, 0); if (bool_(h.lulus)) x.lulus++;
  });
  var perPosisi = Object.keys(pos).map(function (k) { var x = pos[k]; x.rata_skor = Math.round(x.skor / x.percobaan); delete x.skor; return x; })
    .sort(function (a, b) { return b.percobaan - a.percobaan; }).slice(0, 8);

  /* Statistik soal dari hasil akhir (kolom soal_ids & salah_ids di tab Hasil) */
  var soalMap = {};
  DB.all('Soal').forEach(function (s) { soalMap[s.id] = s; });
  var agg = {};
  selesai.forEach(function (h) {
    var ids = String(h.soal_ids || '').split(',').filter(String), salah = {};
    String(h.salah_ids || '').split(',').forEach(function (id) { if (id) salah[id] = 1; });
    ids.forEach(function (id) {
      var x = agg[id] = agg[id] || { id: id, dijawab: 0, salah: 0 };
      x.dijawab++; if (salah[id]) x.salah++;
    });
  });
  var statSoal = Object.keys(agg).map(function (k) {
    var x = agg[k], s = soalMap[k] || {};
    x.pertanyaan = s.pertanyaan || '(soal dihapus)'; x.kategori = s.kategori || '-';
    x.persen_salah = x.dijawab ? Math.round(x.salah / x.dijawab * 100) : 0;
    return x;
  });
  var soalSulit = statSoal.filter(function (x) { return x.dijawab >= 3; })
    .sort(function (a, b) { return b.persen_salah - a.persen_salah || b.dijawab - a.dijawab; }).slice(0, 10);
  var kat = {};
  statSoal.forEach(function (x) {
    var k = kat[x.kategori] = kat[x.kategori] || { kategori: x.kategori, dijawab: 0, benar: 0 };
    k.dijawab += x.dijawab; k.benar += x.dijawab - x.salah;
  });
  var perKategori = Object.keys(kat).map(function (k) { var x = kat[k]; x.persen_benar = x.dijawab ? Math.round(x.benar / x.dijawab * 100) : 0; return x; })
    .sort(function (a, b) { return a.persen_benar - b.persen_benar; });

  return {
    dari: r.dari, sampai: r.sampai, id_sesi: idSesi, nilai_lulus: angka_(konfig_().nilai_lulus, 80), dasar: 'percobaan_terakhir',
    kpi: {
      peserta: Object.keys(unik).length,
      peserta_lulus: Object.keys(unikLulus).length,
      percobaan: selesai.length,
      percobaan_hari_ini: selesai.filter(function (h) { return h.tanggal_mengerjakan === hariIni; }).length,
      berlangsung: semuaPercobaan.filter(function (h) { var t = String(h.tanggal_mengerjakan); return t >= r.dari && t <= r.sampai && statusEfektif_(h) === 'Berlangsung'; }).length,
      rata_skor: selesai.length ? Math.round(jumlahSkor / selesai.length) : 0,
      tingkat_lulus: selesai.length ? Math.round(lulus.length / selesai.length * 100) : 0,
      rata_durasi_detik: selesai.length ? Math.round(jumlahDurasi / selesai.length) : 0
    },
    tren: tren, distribusi: dist, per_posisi: perPosisi, soal_sulit: soalSulit, per_kategori: perKategori,
    sesi: DB.all('SesiKuis').map(function (s) { return { id: s.id, nama_sesi: s.nama_sesi, status: s.status }; })
  };
}
