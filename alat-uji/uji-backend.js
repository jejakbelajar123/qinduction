/* uji-backend.js — Uji alur lengkap backend QInduction di simulator GAS + hitung baca/tulis Sheets.
 * Jalankan: TZ=Asia/Jakarta node tools/uji-backend.js */
'use strict';
const assert = require('assert');
const { createGas } = require('./gas-sim');

const gas = createGas({ owner: 'Bagus@Contoh.com' });
let lulusUji = 0;
const tabelUkur = [];
function uji(nama, fn) {
  try { fn(); lulusUji++; console.log('  ✓ ' + nama); }
  catch (e) { console.log('  ✗ ' + nama + '\n    ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n    ')); process.exitCode = 1; }
}
function ukur(label, fn) { const r = gas.ukur(label, fn); tabelUkur.push(r.ukur); return r.res; }
function ok(res, pesan) { if (!res.ok) throw new Error((pesan || 'gagal') + ': ' + JSON.stringify(res.error)); return res.data; }

console.log('\n1. Setup');
gas.run('setupAppEnvironment');
const logSetup = gas.logs.join('\n');
const sandi = /Sandi : (\S+)/.exec(logSetup)[1];
uji('setup membuat 11 tab + 200 soal + superadmin', () => {
  assert.strictEqual(gas.tabel('Soal').length, 200);
  assert.strictEqual(gas.tabel('Admin').length, 1);
  assert.strictEqual(gas.tabel('Admin')[0].email, 'bagus@contoh.com');
  assert.ok(gas.db().getSheetByName('Hasil'));
  assert.ok(!gas.db().getSheetByName('Sheet1'), 'Sheet1 bawaan dihapus');
  assert.ok(gas.props.SESSION_SECRET && gas.props.SESSION_SECRET.length === 64);
  assert.ok(Object.keys(gas.props).some((k) => k.startsWith('PW_')), 'hash sandi di Script Properties');
  assert.ok(!JSON.stringify(gas.tabel('Admin')).includes('$'), 'tidak ada hash di sheet');
  assert.strictEqual(gas.triggers.length, 1);
});
gas.run('setupAppEnvironment');
uji('setup aman diulang (tidak menggandakan soal/admin, secret tetap)', () => {
  assert.strictEqual(gas.tabel('Soal').length, 200);
  assert.strictEqual(gas.tabel('Admin').length, 1);
  assert.strictEqual(gas.triggers.length, 1);
});

console.log('\n2. Login & boot');
uji('ping doGet', () => { const r = gas.get(); assert.ok(r.ok && r.data.app === 'QInduction'); });
let token, me;
uji('login salah ditolak dengan sisa percobaan', () => {
  const r = gas.post({ action: 'auth.login', payload: { username: 'superadmin', sandi: 'salah123' } });
  assert.ok(!r.ok && r.error.code === 'AUTH_FAILED' && /Sisa percobaan: 4/.test(r.error.message));
});
uji('login benar + _sesudah boot dalam 1 panggilan', () => {
  const r = ukur('login + boot (1 panggilan)', () => gas.post({ action: 'auth.login', payload: { username: 'SuperAdmin ', sandi, _sesudah: [['auth.boot', {}]] } }));
  const d = ok(r);
  token = d.token; me = d.me;
  assert.strictEqual(me.peran, 'superadmin');
  assert.ok(r.sesudah && r.sesudah[0].ok, 'boot ikut terbawa');
  assert.strictEqual(r.sesudah[0].data.menu.length, 7);
  assert.strictEqual(r.sesudah[0].data.ringkas.soal_aktif, 200);
});
uji('boot ulang dari cache (0 baca Sheets)', () => {
  const r = ukur('auth.boot ulang', () => gas.post({ action: 'auth.boot', token, payload: {} }));
  ok(r); assert.ok(r.cached);
  assert.strictEqual(tabelUkur[tabelUkur.length - 1].baca, 0);
});
uji('token palsu ditolak', () => {
  const r = gas.post({ action: 'soal.list', token: token.slice(0, -3) + 'abc', payload: {} });
  assert.strictEqual(r.error.code, 'AUTH_REQUIRED');
});
uji('batch 3 baca = 1 eksekusi; batch berisi aksi tulis ditolak', () => {
  const r = ukur('batch 3 aksi baca', () => gas.post({ action: 'batch', token, payload: { calls: [{ action: 'soal.list' }, { action: 'konfig.get' }, { action: 'sesi.list' }] } }));
  assert.ok(r.data.every((x) => x.ok));
  assert.strictEqual(r.data[0].data.length, 200);
  const t = gas.post({ action: 'batch', token, payload: { calls: [{ action: 'soal.hapus', payload: { ids: ['K001'] } }] } });
  assert.ok(!t.data[0].ok);
});

console.log('\n3. Bank soal');
uji('tambah soal baru (validasi + id K201)', () => {
  const g = gas.post({ action: 'soal.simpan', token, payload: { soal: { kategori: 'APD', pertanyaan: 'x', opsi_a: 'a', opsi_b: 'b', opsi_c: 'c', opsi_d: 'd', kunci: 'E' } } });
  assert.strictEqual(g.error.code, 'VALIDATION'); assert.ok(g.error.fields.kunci && g.error.fields.pertanyaan);
  const r = ukur('simpan 1 soal', () => gas.post({ action: 'soal.simpan', token, payload: { soal: { kategori: 'APD', kesulitan: 'mudah', pertanyaan: '=SUM(A1) Warna helm pengawas?', opsi_a: 'Putih', opsi_b: 'Kuning', opsi_c: 'Merah', opsi_d: 'Hijau', kunci: 'A', penjelasan: 'Contoh' } } }));
  assert.strictEqual(ok(r).id, 'K201');
  const s = gas.tabel('Soal').find((x) => x.id === 'K201');
  assert.strictEqual(s.pertanyaan, '=SUM(A1) Warna helm pengawas?', 'disimpan sebagai teks, bukan formula');
});
uji('daftar soal setelah tulis langsung terbarui (0 baca, write-through)', () => {
  const r = ukur('soal.list setelah simpan', () => gas.post({ action: 'soal.list', token, payload: {} }));
  assert.strictEqual(ok(r).length, 201);
  assert.strictEqual(tabelUkur[tabelUkur.length - 1].baca, 0);
});
uji('nonaktifkan kategori massal + urutan + hapus', () => {
  ok(gas.post({ action: 'soal.aktif', token, payload: { kategori: 'P3K', aktif: false } }));
  const l = ok(gas.post({ action: 'soal.list', token, payload: {} }));
  assert.strictEqual(l.filter((s) => s.kategori === 'P3K' && !s.aktif).length, 20);
  ok(gas.post({ action: 'soal.aktif', token, payload: { kategori: 'P3K', aktif: true } }));
  ok(gas.post({ action: 'soal.hapus', token, payload: { ids: ['K201'] } }));
  assert.strictEqual(gas.tabel('Soal').length, 200);
});
uji('impor CSV: dry-run menghitung tanpa menulis, lalu upsert idempoten', () => {
  const rows = [
    { kategori: 'Umum', kesulitan: 'mudah', pertanyaan: 'Soal impor satu?', opsi_a: '1', opsi_b: '2', opsi_c: '3', opsi_d: '4', kunci: 'B', penjelasan: '' },
    { id: 'K001', kategori: 'Dasar & Regulasi K3', kesulitan: 'mudah', pertanyaan: 'Undang-undang yang menjadi dasar utama keselamatan dan kesehatan kerja di Indonesia adalah? (rev)', opsi_a: 'UU No. 13/2003', opsi_b: 'UU No. 1/1970', opsi_c: 'UU No. 24/2007', opsi_d: 'UU No. 40/2004', kunci: 'B', penjelasan: 'x' },
    { kategori: '', pertanyaan: 'rusak', kunci: 'Z' }
  ];
  const d = ok(gas.post({ action: 'soal.impor', token, payload: { rows, dryRun: true } }));
  assert.deepStrictEqual([d.ditambah, d.diperbarui, d.tidakValid], [1, 1, 1]);
  assert.strictEqual(gas.tabel('Soal').length, 200);
  ok(gas.post({ action: 'soal.impor', token, payload: { rows, dryRun: false } }));
  assert.strictEqual(gas.tabel('Soal').length, 201);
  const ulang = ok(gas.post({ action: 'soal.impor', token, payload: { rows, dryRun: true } }));
  assert.deepStrictEqual([ulang.ditambah, ulang.diperbarui], [0, 0], 'impor ulang tidak menggandakan');
});

console.log('\n4. Sesi kuis');
let sesi;
uji('buat sesi + publikasi → token unik, status Aktif', () => {
  const g = gas.post({ action: 'sesi.simpan', token, payload: { sesi: { nama_sesi: 'X', jumlah_soal: 999 } } });
  assert.ok(g.error.fields.nama_sesi && g.error.fields.jumlah_soal);
  const d = ok(gas.post({ action: 'sesi.simpan', token, payload: { sesi: { nama_sesi: 'Induction Batch 1', kategori_soal: ['APD', 'Mesin, Alat Berat & LOTO'], jumlah_soal: 10, mode_soal: 'acak', batas_waktu_menit: 15 }, publikasikan: true } }));
  assert.ok(/^[A-Za-z0-9]{10}$/.test(d.token_url));
  assert.strictEqual(d.pool, 40);
  sesi = ok(gas.post({ action: 'sesi.list', token, payload: {} })).find((s) => s.id === d.id);
  assert.strictEqual(sesi.status, 'Aktif');
});

console.log('\n5. Alur peserta');
const identitas = { nama: 'Budi Santoso', email: 'budi@contoh.com', posisi: 'Operator Crane', nik: '3507123456780001', tempat_lahir: 'Malang', tanggal_lahir: '1995-04-12', setuju: true };
uji('info sesi publik (tanpa token) dari cache setelah panggilan pertama', () => {
  const a = ok(gas.post({ action: 'kuis.info', payload: { sesi: sesi.token_url } }));
  assert.strictEqual(a.aktif, true); assert.strictEqual(a.jumlah_soal, 10); assert.strictEqual(a.batas_waktu_menit, 15);
  const b = ukur('kuis.info ulang', () => gas.post({ action: 'kuis.info', payload: { sesi: sesi.token_url } }));
  assert.ok(b.cached);
});
uji('validasi identitas (NIK 15 digit, tanpa persetujuan)', () => {
  const r = gas.post({ action: 'kuis.mulai', payload: { sesi: sesi.token_url, identitas: Object.assign({}, identitas, { nik: '123', setuju: false }) } });
  assert.strictEqual(r.error.code, 'VALIDATION'); assert.ok(r.error.fields.nik && r.error.fields.setuju);
});
let mulai;
uji('mulai: soal tanpa kunci & penjelasan, waktu dari server', () => {
  mulai = ok(ukur('kuis.mulai', () => gas.post({ action: 'kuis.mulai', payload: { sesi: sesi.token_url, identitas } })));
  assert.strictEqual(mulai.soal.length, 10);
  const json = JSON.stringify(mulai.soal);
  assert.ok(!/"kunci"|"k":|penjelasan|"e":/.test(json), 'kunci & penjelasan tidak bocor ke peserta');
  assert.ok(mulai.batas_ms - mulai.server_ms > 14 * 60000);
  assert.strictEqual(mulai.percobaan_ke, 1);
  const h = gas.tabel('Hasil')[0];
  assert.strictEqual(h.status, 'Berlangsung');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(h.tanggal_mengerjakan) && /^\d{2}:\d{2}:\d{2}$/.test(h.jam_mulai), 'tanggal & jam tersimpan sebagai teks');
  assert.strictEqual(h.nik, '3507123456780001', 'NIK utuh (teks) tersimpan di baris Hasil');
});
uji('mulai lagi saat masih berlangsung → melanjutkan percobaan yang sama', () => {
  const r = ok(gas.post({ action: 'kuis.mulai', payload: { sesi: sesi.token_url, identitas } }));
  assert.strictEqual(r.id_hasil, mulai.id_hasil); assert.strictEqual(r.dilanjutkan, true);
  assert.deepStrictEqual(r.soal.map((s) => s.id), mulai.soal.map((s) => s.id));
});
uji('kunci percobaan palsu ditolak', () => {
  const r = gas.post({ action: 'kuis.kirim', payload: { id_hasil: mulai.id_hasil, kunci: 'palsu', jawaban: {} } });
  assert.strictEqual(r.error.code, 'FORBIDDEN');
});
let hasil1;
uji('kirim: dinilai server, pembahasan berisi koreksi jawaban benar, email diantrekan', () => {
  const snap = JSON.parse(gas.tabel('HasilDetail')[0].soal_json);
  const jawaban = {};
  snap.forEach((s, i) => { jawaban[s.id] = i < 7 ? s.k : 'ABCD'.replace(s.k, '')[0]; }); // 7 benar, 3 salah
  const r = ukur('kuis.kirim', () => gas.post({ action: 'kuis.kirim', payload: { id_hasil: mulai.id_hasil, kunci: mulai.kunci, jawaban } }));
  hasil1 = ok(r);
  assert.strictEqual(r.nq, 1, 'respons membawa nq');
  assert.strictEqual(hasil1.skor, 70); assert.strictEqual(hasil1.benar, 7); assert.strictEqual(hasil1.lulus, false);
  const salah = hasil1.pembahasan.filter((x) => !x.benar);
  assert.strictEqual(salah.length, 3);
  salah.forEach((x) => { assert.ok(x.jawab && x.kunci && x.jawab !== x.kunci && x.opsi.length === 4 && x.penjelasan); });
  assert.strictEqual(hasil1.sisa_percobaan, 2);
  const h = gas.tabel('Hasil')[0];
  assert.strictEqual(h.status, 'Selesai'); assert.ok(/^\d{2}:\d{2}:\d{2}$/.test(h.jam_selesai));
  assert.strictEqual(gas.tabel('AntreanEmail').length, 1);
});
uji('kirim ulang (koneksi putus) → hasil sama, tidak dinilai dua kali', () => {
  const r = ok(gas.post({ action: 'kuis.kirim', payload: { id_hasil: mulai.id_hasil, kunci: mulai.kunci, jawaban: {} } }));
  assert.strictEqual(r.skor, 70);
  assert.strictEqual(gas.tabel('AntreanEmail').length, 1);
  const h = gas.tabel('Hasil')[0];
  assert.strictEqual(String(h.soal_ids).split(',').length, 10, 'soal_ids tercatat untuk statistik');
  assert.strictEqual(String(h.salah_ids).split(',').length, 3, 'salah_ids tercatat');
});
uji('email.kuras mengirim email berisi koreksi (di luar lock)', () => {
  const r = ok(gas.post({ action: 'email.kuras', payload: {} }));
  assert.strictEqual(r.dikirim, 1);
  const m = gas.stat.email[0];
  assert.strictEqual(m.to, 'budi@contoh.com');
  assert.ok(/Jawaban benar/.test(m.htmlBody) && /Jawaban Anda/.test(m.htmlBody) && /Budi Santoso/.test(m.subject));
  assert.strictEqual(gas.tabel('AntreanEmail')[0].status, 'Terkirim');
  assert.strictEqual(gas.tabel('Hasil')[0].status_email, 'Terkirim');
});
uji('jatah habis setelah 3 percobaan, reset admin membuka lagi', () => {
  for (let i = 0; i < 2; i++) {
    const m = ok(gas.post({ action: 'kuis.mulai', payload: { sesi: sesi.token_url, identitas } }));
    ok(gas.post({ action: 'kuis.kirim', payload: { id_hasil: m.id_hasil, kunci: m.kunci, jawaban: {} } }));
  }
  const r = gas.post({ action: 'kuis.mulai', payload: { sesi: sesi.token_url, identitas } });
  assert.strictEqual(r.error.code, 'JATAH_HABIS');
  const pid = gas.tabel('Hasil')[0].id_peserta;
  ok(gas.post({ action: 'peserta.resetJatah', token, payload: { id_peserta: pid, id_sesi: sesi.id } }));
  ok(gas.post({ action: 'kuis.mulai', payload: { sesi: sesi.token_url, identitas } }));
});
uji('sesi dinonaktifkan → info aktif:false, mulai & kirim ditolak', () => {
  const m = ok(gas.post({ action: 'kuis.mulai', payload: { sesi: sesi.token_url, identitas } }));
  ok(gas.post({ action: 'sesi.nonaktif', token, payload: { id: sesi.id } }));
  const info = ok(gas.post({ action: 'kuis.info', payload: { sesi: sesi.token_url } }));
  assert.strictEqual(info.aktif, false);
  assert.strictEqual(gas.post({ action: 'kuis.kirim', payload: { id_hasil: m.id_hasil, kunci: m.kunci, jawaban: {} } }).error.code, 'SESI_NONAKTIF');
  assert.strictEqual(gas.post({ action: 'kuis.mulai', payload: { sesi: sesi.token_url, identitas } }).error.code, 'SESI_NONAKTIF');
  ok(gas.post({ action: 'sesi.publikasi', token, payload: { id: sesi.id } }));
  const lagi = ok(gas.post({ action: 'sesi.list', token, payload: {} })).find((s) => s.id === sesi.id);
  assert.strictEqual(lagi.token_url, sesi.token_url, 'aktif lagi dengan tautan yang sama');
});
uji('kirim setelah waktu habis + toleransi → Kedaluwarsa', () => {
  const m = ok(gas.post({ action: 'kuis.mulai', payload: { sesi: sesi.token_url, identitas: Object.assign({}, identitas, { nik: '3507123456780002', email: 'sari@contoh.com', nama: 'Sari' }) } }));
  const sh = gas.db().getSheetByName('Hasil')._sh, head = sh.data[0], bi = head.indexOf('batas_ms');
  const row = sh.data.find((r) => r[0] === m.id_hasil);
  row[bi] = String(Date.now() - 5 * 60000);
  gas.run('bersihkanCache');
  const r = ok(gas.post({ action: 'kuis.kirim', payload: { id_hasil: m.id_hasil, kunci: m.kunci, jawaban: {} } }));
  assert.strictEqual(r.status, 'Kedaluwarsa');
});

console.log('\n6. Admin: hasil, dashboard, pengaturan, kelola admin');
uji('hasil.list: satu baris per peserta (percobaan terakhir), tanggal/jam tercatat, NIK utuh untuk superadmin', () => {
  const d = ok(gas.post({ action: 'hasil.list', token, payload: {} }));
  const budi = d.baris.filter((x) => x.email === 'budi@contoh.com');
  assert.strictEqual(budi.length, 1, 'Budi hanya muncul sekali');
  const b = budi[0];
  assert.notStrictEqual(b.id, mulai.id_hasil, 'bukan percobaan pertama');
  assert.ok(b.total_percobaan >= 4 && b.status === 'Selesai');
  assert.ok(b.tanggal && b.jam_mulai && b.jam_selesai);
  assert.strictEqual(b.nik, '3507123456780001');
});
let adminBaru;
uji('superadmin membuat admin; admin melihat NIK tersamar & tidak bisa buka Kelola Admin', () => {
  assert.strictEqual(gas.post({ action: 'auth.boot', token, payload: { _fresh: true } }).ok, true);
  adminBaru = ok(gas.post({ action: 'admin.simpan', token, payload: { admin: { username: 'hse', email: 'hse@contoh.com', nama: 'Admin HSE', peran: 'admin' } } }));
  assert.ok(adminBaru.sandiAwal && adminBaru.sandiAwal.length === 12);
  const t2 = ok(gas.post({ action: 'auth.login', payload: { username: 'hse', sandi: adminBaru.sandiAwal } })).token;
  const d = ok(gas.post({ action: 'hasil.list', token: t2, payload: {} }));
  assert.ok(/^3507•+0001$/.test(d.baris[0].nik), 'NIK tersamar: ' + d.baris[0].nik);
  assert.strictEqual(gas.post({ action: 'admin.list', token: t2, payload: {} }).error.code, 'FORBIDDEN');
  ok(gas.post({ action: 'admin.simpan', token, payload: { admin: { id: adminBaru.id, email: 'hse@contoh.com', nama: 'Admin HSE', peran: 'admin', aktif: false } } }));
  assert.strictEqual(gas.post({ action: 'hasil.list', token: t2, payload: { _fresh: true } }).error.code, 'AUTH_REQUIRED', 'token dicabut saat dinonaktifkan');
});
uji('superadmin terakhir tidak bisa menurunkan diri', () => {
  const r = gas.post({ action: 'admin.simpan', token, payload: { admin: { id: me.id, email: me.email, nama: 'Superadmin', peran: 'admin' } } });
  assert.strictEqual(r.error.code, 'VALIDATION');
});
uji('dashboard: KPI, tren, distribusi, soal sulit', () => {
  const d = ok(ukur('dash.data', () => gas.post({ action: 'dash.data', token, payload: {} })));
  assert.strictEqual(d.kpi.percobaan, 1, 'hasil akhir: 1 per peserta per sesi'); assert.strictEqual(d.kpi.peserta, 1); assert.strictEqual(d.tren.length, 30); assert.strictEqual(d.distribusi.length, 10);
  assert.ok(Array.isArray(d.soal_sulit) && d.per_kategori.length > 0); // soal_sulit butuh ≥3 jawaban per soal (acak)
});
uji('pengaturan: validasi + simpan', () => {
  const g = gas.post({ action: 'konfig.simpan', token, payload: { nilai: { nilai_lulus: '150' } } });
  assert.ok(g.error.fields.nilai_lulus);
  ok(gas.post({ action: 'konfig.simpan', token, payload: { nilai: { nilai_lulus: '75', nama_perusahaan: 'PT Contoh Energi' } } }));
  const k = ok(gas.post({ action: 'konfig.get', token, payload: {} }));
  assert.strictEqual(k.find((x) => x.kunci === 'nilai_lulus').nilai, '75');
});
uji('ganti sandi mencabut token lama dan memberi token baru', () => {
  const r = ok(gas.post({ action: 'auth.gantiSandi', token, payload: { lama: sandi, baru: 'SandiBaru2026' } }));
  assert.strictEqual(gas.post({ action: 'auth.boot', token, payload: { _fresh: true } }).error.code, 'AUTH_REQUIRED');
  token = r.token;
  ok(gas.post({ action: 'auth.boot', token, payload: {} }));
});
uji('brute force: 5x gagal → terkunci', () => {
  for (let i = 0; i < 4; i++) gas.post({ action: 'auth.login', payload: { username: 'superadmin', sandi: 'x' + i } });
  const r = gas.post({ action: 'auth.login', payload: { username: 'superadmin', sandi: 'xx' } });
  assert.strictEqual(r.error.code, 'LOCKED');
  assert.strictEqual(gas.post({ action: 'auth.login', payload: { username: 'superadmin', sandi: 'SandiBaru2026' } }).error.code, 'LOCKED');
  gas.run('resetSandiSuperadmin');
});
uji('log aktivitas tercatat tanpa rahasia', () => {
  const t = ok(gas.post({ action: 'auth.login', payload: { username: 'superadmin', sandi: /Sandi baru superadmin — username: \S+ · sandi: (\S+)/.exec(gas.logs.join('\n'))[1] } })).token;
  const l = ok(gas.post({ action: 'log.list', token: t, payload: {} }));
  assert.ok(l.length > 5);
  assert.ok(!JSON.stringify(l).includes(adminBaru.sandiAwal));
});

console.log('\n7. Migrasi dari spreadsheet lama');
uji('pindai (dry-run) lalu jalankan; ulang = tidak ada duplikat', () => {
  const t = ok(gas.post({ action: 'auth.login', payload: { username: 'superadmin', sandi: /Sandi baru superadmin — username: \S+ · sandi: (\S+)/.exec(gas.logs.join('\n'))[1] } })).token;
  const lama = gas.buatSpreadsheet('QInduction lama');
  const sh = lama.insertSheet('Peserta');
  sh.getRange(1, 1, 3, 4).setValues([['id', 'nama', 'email', 'jumlah_percobaan'], ['PLAMA1', 'Andi', 'andi@contoh.com', 2], ['PLAMA2', 'Rina', 'rina@contoh.com', 1]]);
  const p = ok(gas.post({ action: 'migrasi.pindai', token: t, payload: { sumber: lama.getUrl() } }));
  assert.strictEqual(p.laporan.Peserta.ditambah, 2);
  assert.ok(!gas.tabel('Peserta').some((x) => x.id === 'PLAMA1'));
  ok(gas.post({ action: 'migrasi.jalankan', token: t, payload: { sumber: lama.getId() } }));
  assert.ok(gas.tabel('Peserta').some((x) => x.id === 'PLAMA1'));
  const ulang = ok(gas.post({ action: 'migrasi.pindai', token: t, payload: { sumber: lama.getId() } }));
  assert.strictEqual(ulang.laporan.Peserta.ditambah, 0);
});

console.log('\n8. v1.1: hasil terakhir, kunci lulus, ganti email, opsi AI, gambar soal');
const sandiSA = /Sandi baru superadmin — username: \S+ · sandi: (\S+)/.exec(gas.logs.join('\n'))[1];
const tSA = ok(gas.post({ action: 'auth.login', payload: { username: 'superadmin', sandi: sandiSA } })).token;
const s2 = ok(gas.post({ action: 'sesi.simpan', token: tSA, payload: { sesi: { nama_sesi: 'Batch Lulus', kategori_soal: ['APD'], jumlah_soal: 5, mode_soal: 'acak', batas_waktu_menit: 0 }, publikasikan: true } }));
const rudi = { nama: 'Rudi Hartono', email: 'rudi@contoh.com', posisi: 'Rigger', nik: '3507123456780099', tempat_lahir: 'Kediri', tanggal_lahir: '1990-01-02', setuju: true };
function kerjakan(idt, benarSemua) {
  const m = ok(gas.post({ action: 'kuis.mulai', payload: { sesi: s2.token_url, identitas: idt } }));
  const snap = JSON.parse(gas.tabel('HasilDetail').find((x) => x.id === m.id_hasil).soal_json), jaw = {};
  snap.forEach((q) => { jaw[q.id] = benarSemua ? q.k : 'ABCD'.replace(q.k, '')[0]; });
  return ok(gas.post({ action: 'kuis.kirim', payload: { id_hasil: m.id_hasil, kunci: m.kunci, jawaban: jaw } }));
}
let lulusRudi;
uji('hasil & dashboard hanya memakai percobaan terakhir', () => {
  const a = kerjakan(rudi, false);
  assert.strictEqual(a.skor, 0); assert.strictEqual(a.sisa_percobaan, 2);
  lulusRudi = kerjakan(rudi, true);
  assert.strictEqual(lulusRudi.skor, 100); assert.strictEqual(lulusRudi.lulus, true);
  assert.strictEqual(lulusRudi.sisa_percobaan, 0, 'lulus → tidak ada sisa percobaan'); assert.strictEqual(lulusRudi.terkunci_lulus, true);
  const d = ok(gas.post({ action: 'hasil.list', token: tSA, payload: { id_sesi: s2.id } }));
  assert.strictEqual(d.baris.length, 1); assert.strictEqual(d.baris[0].skor, 100); assert.strictEqual(d.baris[0].total_percobaan, 2);
  assert.strictEqual(d.baris[0].terkunci_lulus, true);
  const dash = ok(gas.post({ action: 'dash.data', token: tSA, payload: { id_sesi: s2.id } }));
  assert.strictEqual(dash.kpi.percobaan, 1); assert.strictEqual(dash.kpi.rata_skor, 100); assert.strictEqual(dash.kpi.tingkat_lulus, 100);
  assert.strictEqual(dash.distribusi[9].jumlah, 1); assert.strictEqual(dash.distribusi[0].jumlah, 0, 'percobaan pertama (skor 0) tidak dihitung');
  assert.strictEqual(dash.per_kategori.reduce((s, x) => s + x.dijawab, 0), 5, 'statistik soal hanya dari percobaan terakhir');
  const det = ok(gas.post({ action: 'hasil.detail', token: tSA, payload: { id: d.baris[0].id } }));
  assert.strictEqual(det.riwayat.length, 2); assert.strictEqual(det.peserta.terkunci_lulus, true);
});
uji('peserta lulus terkunci: email sama, atau NIK sama dengan email lain', () => {
  const a = gas.post({ action: 'kuis.mulai', payload: { sesi: s2.token_url, identitas: rudi } });
  assert.strictEqual(a.error.code, 'SUDAH_LULUS'); assert.ok(/sudah lulus/.test(a.error.message) && /skor 100/.test(a.error.message));
  assert.strictEqual(gas.post({ action: 'kuis.mulai', payload: { sesi: s2.token_url, identitas: Object.assign({}, rudi, { email: 'rudi.lain@contoh.com' }) } }).error.code, 'SUDAH_LULUS');
  assert.strictEqual(gas.post({ action: 'kuis.mulai', payload: { sesi: s2.token_url, identitas: Object.assign({}, rudi, { nik: '3507123456780098' }) } }).error.code, 'SUDAH_LULUS');
  const lain = ok(gas.post({ action: 'kuis.mulai', payload: { sesi: s2.token_url, identitas: Object.assign({}, rudi, { nama: 'Orang Lain', email: 'lain@contoh.com', nik: '3507123456780097' }) } }));
  assert.ok(lain.id_hasil, 'peserta lain tetap bisa');
});
uji('reset jatah oleh admin membuka kunci lulus', () => {
  const pid = gas.tabel('Hasil').find((x) => x.email === 'rudi@contoh.com').id_peserta;
  const r = ok(gas.post({ action: 'peserta.resetJatah', token: tSA, payload: { id_peserta: pid, id_sesi: s2.id } }));
  assert.strictEqual(r.buka_kunci, true);
  ok(gas.post({ action: 'kuis.mulai', payload: { sesi: s2.token_url, identitas: rudi } }));
});
uji('soal format baru: jawaban benar + 3 pilihan salah, posisi kunci konsisten', () => {
  const g = gas.post({ action: 'soal.simpan', token: tSA, payload: { soal: { kategori: 'APD', kesulitan: 'mudah', pertanyaan: 'Helm pengaman melindungi bagian?', jawaban_benar: 'Kepala', opsi_salah: ['Kaki', 'kaki', ''] } } });
  assert.strictEqual(g.error.code, 'VALIDATION'); assert.ok(g.error.fields.opsi_salah_2 && g.error.fields.opsi_salah_3);
  const posisi = {};
  for (let i = 0; i < 8; i++) {
    const r = ok(gas.post({ action: 'soal.simpan', token: tSA, payload: { soal: { kategori: 'APD', kesulitan: 'mudah', pertanyaan: 'Helm pengaman melindungi bagian? ' + i, jawaban_benar: 'Kepala', opsi_salah: ['Kaki', 'Tangan', 'Mata'] } } }));
    const s = gas.tabel('Soal').find((x) => x.id === r.id);
    assert.strictEqual(s['opsi_' + s.kunci.toLowerCase()], 'Kepala');
    posisi[s.kunci] = 1;
  }
  assert.ok(Object.keys(posisi).length >= 2, 'posisi jawaban benar diacak');
  const s0 = gas.tabel('Soal').find((x) => x.pertanyaan === 'Helm pengaman melindungi bagian? 0');
  ok(gas.post({ action: 'soal.simpan', token: tSA, payload: { soal: { id: s0.id, kategori: 'APD', kesulitan: 'sedang', pertanyaan: s0.pertanyaan, jawaban_benar: 'Kepala pekerja', opsi_salah: ['Kaki', 'Tangan', 'Mata'] } } }));
  const s1 = gas.tabel('Soal').find((x) => x.id === s0.id);
  assert.strictEqual(s1.kunci, s0.kunci, 'ubah soal mempertahankan huruf kunci');
  assert.strictEqual(s1['opsi_' + s1.kunci.toLowerCase()], 'Kepala pekerja');
});
uji('opsi otomatis tanpa kunci AI → dari bank soal (3 berbeda, bukan jawaban benar)', () => {
  const r = ok(gas.post({ action: 'soal.opsiAI', token: tSA, payload: { pertanyaan: 'Alat pelindung untuk telinga di area bising adalah?', jawaban: 'Ear plug', kategori: 'APD', kesulitan: 'sedang' } }));
  assert.strictEqual(r.sumber, 'bank'); assert.strictEqual(r.opsi.length, 3);
  assert.strictEqual(new Set(r.opsi.map((x) => x.toLowerCase())).size, 3);
  assert.ok(!r.opsi.some((x) => x.toLowerCase() === 'ear plug')); assert.ok(/belum diatur/.test(r.pesan));
  assert.strictEqual(gas.post({ action: 'soal.opsiAI', token: tSA, payload: { pertanyaan: '', jawaban: '' } }).error.code, 'VALIDATION');
});
let tAdm;
uji('kunci Gemini: hanya superadmin, diuji dulu, tidak pernah bocor ke admin', () => {
  const adm = ok(gas.post({ action: 'admin.simpan', token: tSA, payload: { admin: { username: 'ops', email: 'ops@contoh.com', nama: 'Admin Ops', peran: 'admin' } } }));
  tAdm = ok(gas.post({ action: 'auth.login', payload: { username: 'ops', sandi: adm.sandiAwal } })).token;
  assert.strictEqual(gas.post({ action: 'ai.simpan', token: tAdm, payload: { kunci_api: 'AIzaSyD-contohcontohcontoh123' } }).error.code, 'FORBIDDEN');
  const pendek = ok(gas.post({ action: 'ai.simpan', token: tSA, payload: { kunci_api: 'x y' } }));
  assert.strictEqual(pendek.tersimpan, false); assert.ok(/bukan kunci API/.test(pendek.catatan.judul));
  gas.opts.fetch = (url) => ({ code: 400, body: '{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID"}]}}' });
  const salah = ok(gas.post({ action: 'ai.simpan', token: tSA, payload: { kunci_api: 'AIzaSyD-contohcontohcontoh123' } }));
  assert.strictEqual(salah.tersimpan, false); assert.ok(/tidak dikenali/.test(salah.catatan.judul) && salah.catatan.langkah.length && /API_KEY_INVALID/.test(salah.catatan.detail));
  gas.opts.fetch = (url) => ({ code: 403, body: '{"error":{"code":403,"message":"Generative Language API has not been used in project 123 before or it is disabled. Enable it by visiting https://console.developers.google.com/apis/api/generativelanguage.googleapis.com/overview?project=123 then retry.","status":"PERMISSION_DENIED","details":[{"reason":"SERVICE_DISABLED"}]}}' });
  const mati = ok(gas.post({ action: 'ai.simpan', token: tSA, payload: { kunci_api: 'AIzaSyD-contohcontohcontoh123' } }));
  assert.ok(/belum aktif/.test(mati.catatan.judul) && mati.catatan.langkah[0].includes('console.developers.google.com'));
  /* Kunci format baru "AQ." (memuat titik) diterima; header ditolak → otomatis dicoba lewat ?key= */
  gas.fetchLog.length = 0;
  gas.opts.fetch = (url, p) => {
    if (p.headers && p.headers['x-goog-api-key']) return { code: 401, body: '{"error":{"code":401,"status":"UNAUTHENTICATED","details":[{"reason":"ACCESS_TOKEN_TYPE_UNSUPPORTED"}]}}' };
    if (/:generateContent/.test(url)) return { code: 200, body: { candidates: [{ content: { parts: [{ text: 'OK' }] } }] } };
    return { code: 200, body: { models: [{ name: 'models/gemini-flash-lite-latest', supportedGenerationMethods: ['generateContent'] }] } };
  };
  const aq = ok(gas.post({ action: 'ai.simpan', token: tSA, payload: { kunci_api: '  "AQ.Ab8RN6Jx-contoh_kunci.baru123"\n' } }));
  assert.strictEqual(aq.tersimpan, true); assert.strictEqual(gas.props.GEMINI_API_KEY, 'AQ.Ab8RN6Jx-contoh_kunci.baru123');
  assert.strictEqual(gas.props.GEMINI_CARA, 'query'); assert.strictEqual(gas.props.GEMINI_MODEL, 'gemini-flash-lite-latest');
  gas.opts.fetch = (url) => (/:generateContent/.test(url) ? { code: 200, body: { candidates: [{ content: { parts: [{ text: 'OK' }] } }] } } : { code: 200, body: { models: [] } });
  const r = ok(gas.post({ action: 'ai.simpan', token: tSA, payload: { kunci_api: 'AIzaSyD-contohcontohcontoh123' } }));
  assert.strictEqual(r.aktif, true); assert.strictEqual(r.tersimpan, true); delete gas.props.GEMINI_CARA; assert.strictEqual(gas.props.GEMINI_API_KEY, 'AIzaSyD-contohcontohcontoh123');
  const st = ok(gas.post({ action: 'ai.status', token: tAdm, payload: {} }));
  assert.strictEqual(st.aktif, true); assert.ok(!('samaran' in st));
  assert.ok(!JSON.stringify(ok(gas.post({ action: 'log.list', token: tSA, payload: {} }))).includes('contohcontohcontoh123'), 'kunci tidak masuk log');
});
uji('opsi dari Gemini: model pertama 404 → model berikutnya, kunci di header bukan URL', () => {
  gas.fetchLog.length = 0;
  gas.opts.fetch = (url, p) => {
    if (/gemini-flash-lite-latest:generateContent/.test(url)) return { code: 404, body: '{}' };
    if (/gemini-flash-latest:generateContent/.test(url)) {
      const prompt = JSON.parse(p.payload).contents[0].parts[0].text;
      assert.ok(/Jawaban benar: Ear plug/.test(prompt));
      return { code: 200, body: { candidates: [{ content: { parts: [{ text: '```json\n{"opsi_salah": ["A. Kacamata las", "Sarung tangan karet", "Masker N95", "Ear plug"]}\n```' }] } }] } };
    }
    return { code: 500, body: '{}' };
  };
  const r = ok(gas.post({ action: 'soal.opsiAI', token: tAdm, payload: { pertanyaan: 'Alat pelindung untuk telinga di area bising adalah?', jawaban: 'Ear plug', kategori: 'APD', kesulitan: 'sedang' } }));
  assert.strictEqual(r.sumber, 'ai');
  assert.deepStrictEqual(r.opsi, ['Kacamata las', 'Sarung tangan karet', 'Masker N95']);
  assert.ok(gas.fetchLog.every((x) => !/key=/.test(x.url) && x.params.headers['x-goog-api-key']));
  assert.strictEqual(gas.props.GEMINI_MODEL, 'gemini-flash-latest', 'model yang berhasil diingat');
  gas.opts.fetch = () => ({ code: 429, body: '{}' });
  const q = ok(gas.post({ action: 'soal.opsiAI', token: tAdm, payload: { pertanyaan: 'Alat pelindung untuk telinga di area bising adalah?', jawaban: 'Ear plug', kategori: 'APD' } }));
  assert.strictEqual(q.sumber, 'bank'); assert.ok(/Kuota/.test(q.pesan));
});
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
uji('unggah gambar → Drive publik; soal bergambar tampil di kuis & pembahasan', () => {
  assert.strictEqual(gas.post({ action: 'soal.unggahGambar', token: tAdm, payload: { data: PNG, tipe: 'image/gif' } }).error.code, 'VALIDATION');
  const up = ok(gas.post({ action: 'soal.unggahGambar', token: tAdm, payload: { data: PNG, tipe: 'image/png' } }));
  assert.ok(/thumbnail\?id=/.test(up.url));
  const f = gas.drive.files[up.id];
  assert.strictEqual(f.akses, 'ANYONE_WITH_LINK:VIEW'); assert.ok(gas.props.GAMBAR_FOLDER_ID);
  const up2 = ok(gas.post({ action: 'soal.unggahGambar', token: tAdm, payload: { data: PNG, tipe: 'image/png' } }));
  assert.strictEqual(Object.keys(gas.drive.folders).length, 1, 'folder dipakai ulang');
  gas.drive.gagalBagikan = true;
  assert.ok(/dibagikan publik/.test(gas.post({ action: 'soal.unggahGambar', token: tAdm, payload: { data: PNG, tipe: 'image/png' } }).error.message));
  gas.drive.gagalBagikan = false;
  const id = ok(gas.post({ action: 'soal.simpan', token: tAdm, payload: { soal: { kategori: 'Rambu K3', kesulitan: 'mudah', pertanyaan: 'Arti rambu pada gambar adalah?', jawaban_benar: 'Wajib memakai helm', opsi_salah: ['Dilarang merokok', 'Jalur evakuasi', 'Awas listrik'], gambar: up.id } } })).id;
  assert.strictEqual(gas.post({ action: 'soal.simpan', token: tAdm, payload: { soal: { id, kategori: 'Rambu K3', kesulitan: 'mudah', pertanyaan: 'Arti rambu pada gambar adalah?', jawaban_benar: 'Wajib memakai helm', opsi_salah: ['Dilarang merokok', 'Jalur evakuasi', 'Awas listrik'], gambar: '../x' } } }).error.code, 'VALIDATION');
  const daftar = ok(gas.post({ action: 'soal.list', token: tAdm, payload: {} })).find((x) => x.id === id);
  assert.strictEqual(daftar.gambar, up.id); assert.ok(daftar.gambar_url);
  const s3 = ok(gas.post({ action: 'sesi.simpan', token: tSA, payload: { sesi: { nama_sesi: 'Rambu', kategori_soal: ['Rambu K3'], jumlah_soal: 1, mode_soal: 'urut', batas_waktu_menit: 0 }, publikasikan: true } }));
  const m = ok(gas.post({ action: 'kuis.mulai', payload: { sesi: s3.token_url, identitas: Object.assign({}, rudi, { nik: '3507123456780055', email: 'rambu@contoh.com' }) } }));
  assert.ok(m.soal[0].gambar && m.soal[0].gambar.indexOf(up.id) > 0);
  const k = ok(gas.post({ action: 'kuis.kirim', payload: { id_hasil: m.id_hasil, kunci: m.kunci, jawaban: {} } }));
  assert.ok(k.pembahasan[0].gambar);
  gas.run('pemicuBerkala');
  assert.ok(gas.stat.email.some((e) => e.to === 'rambu@contoh.com' && e.htmlBody.includes(up.id)), 'gambar ikut di email koreksi');
  const sAi = gas.fetchLog.length;
  gas.opts.fetch = (url, p) => {
    const parts = JSON.parse(p.payload).contents[0].parts;
    assert.ok(parts[1] && parts[1].inlineData && parts[1].inlineData.mimeType === 'image/png', 'gambar dikirim ke Gemini');
    return { code: 200, body: { candidates: [{ content: { parts: [{ text: '{"opsi_salah":["Dilarang merokok","Jalur evakuasi","Awas listrik"]}' }] } }] } };
  };
  const ai = ok(gas.post({ action: 'soal.opsiAI', token: tAdm, payload: { pertanyaan: 'Arti rambu pada gambar adalah?', jawaban: 'Wajib memakai helm', kategori: 'Rambu K3', gambar: up.id } }));
  assert.strictEqual(ai.sumber, 'ai'); assert.ok(gas.fetchLog.length > sAi);
});
uji('ganti email: hanya berlaku setelah tautan di email baru dibuka', () => {
  const ops = ok(gas.post({ action: 'admin.list', token: tSA, payload: {} })).find((a) => a.email === 'ops@contoh.com');
  const sa = ok(gas.post({ action: 'admin.list', token: tSA, payload: {} })).find((a) => a.peran === 'superadmin');
  assert.strictEqual(gas.post({ action: 'admin.mintaGantiEmail', token: tAdm, payload: { id: sa.id, email_baru: 'x@contoh.com', asal: 'https://qinduction.vercel.app/admin' } }).error.code, 'FORBIDDEN');
  assert.strictEqual(gas.post({ action: 'admin.simpan', token: tSA, payload: { admin: { id: ops.id, email: 'langsung@contoh.com', nama: 'Admin Ops', peran: 'admin' } } }).error.code, 'VALIDATION', 'email tidak bisa diganti langsung');
  assert.ok(gas.post({ action: 'admin.mintaGantiEmail', token: tAdm, payload: { email_baru: 'bagus@contoh.com', asal: 'https://qinduction.vercel.app/admin' } }).error.fields.email_baru, 'email admin lain ditolak');
  assert.strictEqual(gas.post({ action: 'admin.mintaGantiEmail', token: tAdm, payload: { email_baru: 'ops2@contoh.com', asal: 'javascript:alert(1)' } }).error.code, 'VALIDATION');
  const n0 = gas.stat.email.length;
  const r1 = ok(gas.post({ action: 'admin.mintaGantiEmail', token: tAdm, payload: { email_baru: 'ops.lama@contoh.com', asal: 'https://qinduction.vercel.app/admin' } }));
  const link1 = /href="([^"]+)"/.exec(gas.stat.email[n0].htmlBody)[1].replace(/&amp;/g, '&');
  const r2 = ok(gas.post({ action: 'admin.mintaGantiEmail', token: tAdm, payload: { email_baru: 'Ops.Baru@Contoh.com', asal: 'https://qinduction.vercel.app/admin?x=1#/dashboard' } }));
  assert.strictEqual(r2.email_baru, 'ops.baru@contoh.com');
  const m = gas.stat.email[gas.stat.email.length - 1];
  assert.strictEqual(m.to, 'ops.baru@contoh.com');
  const link = /href="([^"]+)"/.exec(m.htmlBody)[1].replace(/&amp;/g, '&');
  assert.ok(link.startsWith('https://qinduction.vercel.app/admin#verifikasi-email='), link);
  const t = link.split('#verifikasi-email=')[1], t1 = link1.split('#verifikasi-email=')[1];
  assert.deepStrictEqual(ok(gas.post({ action: 'auth.akun', token: tAdm, payload: {} })).email_tertunda.email, 'ops.baru@contoh.com');
  assert.strictEqual(ok(gas.post({ action: 'admin.list', token: tSA, payload: {} })).find((a) => a.id === ops.id).email_tertunda.email, 'ops.baru@contoh.com');
  assert.strictEqual(gas.tabel('Admin').find((a) => a.id === ops.id).email, 'ops@contoh.com', 'belum berubah sebelum verifikasi');
  assert.strictEqual(gas.post({ action: 'admin.verifikasiEmail', payload: { t: t.slice(0, -2) + 'xx' } }).error.code, 'TOKEN_TIDAK_VALID');
  assert.strictEqual(gas.post({ action: 'admin.verifikasiEmail', payload: { t: t1 } }).error.code, 'TOKEN_TIDAK_VALID', 'tautan lama tidak berlaku setelah ada permintaan baru');
  const v = ok(gas.post({ action: 'admin.verifikasiEmail', payload: { t } }));
  assert.strictEqual(v.email, 'ops.baru@contoh.com');
  assert.strictEqual(gas.tabel('Admin').find((a) => a.id === ops.id).email, 'ops.baru@contoh.com');
  assert.strictEqual(gas.post({ action: 'auth.akun', token: tAdm, payload: {} }).error.code, 'AUTH_REQUIRED', 'sesi lama dicabut');
  assert.ok(gas.stat.email.some((e) => e.to === 'ops@contoh.com' && /telah diganti/.test(e.subject)), 'email lama diberi tahu');
  assert.strictEqual(ok(gas.post({ action: 'admin.verifikasiEmail', payload: { t } })).sudah, true, 'klik ulang aman');
  assert.strictEqual(gas.post({ action: 'admin.verifikasiEmail', payload: { t: tokenSesiPalsu() } }).error.code, 'TOKEN_TIDAK_VALID', 'token sesi tidak bisa dipakai');
  function tokenSesiPalsu() { return tSA; }
});
uji('data lama dirapikan saat setup ulang (soal_ids v1.1, identitas di Hasil v1.2)', () => {
  gas.run('pemicuBerkala'); // tab Peserta diringkas dari Hasil
  assert.ok(gas.tabel('Peserta').some((x) => x.email === 'rudi@contoh.com' && String(x.skor_terbaik) === '100'), 'Peserta tersinkron');
  const sh = gas.db().getSheetByName('Hasil')._sh, head = sh.data[0], iS = head.indexOf('soal_ids'), iL = head.indexOf('salah_ids'), iE = head.indexOf('email'), iN = head.indexOf('nik');
  const baris = sh.data.find((r) => r && r[head.indexOf('status')] === 'Selesai' && r[head.indexOf('lulus')] === true);
  const id = baris[0], soalAsli = baris[iS], emailAsli = baris[iE];
  baris[iS] = ''; baris[iL] = ''; baris[iE] = ''; baris[iN] = '';
  gas.run('setupAppEnvironment');
  const h = gas.tabel('Hasil').find((x) => x.id === id);
  assert.strictEqual(h.soal_ids, soalAsli); assert.strictEqual(h.email, emailAsli); assert.ok(h.nik);
  assert.ok(/disesuaikan v1.2/.test(gas.logs.join('\n')));
});
uji('kategori: tambah, ganti nama (soal & sesi ikut), hapus dengan pindah / hapus soal', () => {
  assert.ok(gas.post({ action: 'kategori.simpan', token: tAdmLagi(), payload: { nama: 'A' } }).error.fields.nama);
  ok(gas.post({ action: 'kategori.simpan', token: tSA, payload: { nama: 'Ergonomi' } }));
  assert.ok(gas.post({ action: 'kategori.simpan', token: tSA, payload: { nama: 'ergonomi' } }).error.fields.nama, 'tidak boleh ganda');
  const daftar = ok(gas.post({ action: 'kategori.list', token: tSA, payload: {} }));
  assert.deepStrictEqual(daftar.find((k) => k.nama === 'Ergonomi'), { nama: 'Ergonomi', aktif: 0, jumlah: 0 }, 'kategori kosong ikut tampil');
  ok(gas.post({ action: 'soal.simpan', token: tSA, payload: { soal: { kategori: 'Ergonomi', kesulitan: 'mudah', pertanyaan: 'Posisi duduk yang baik saat bekerja di depan komputer?', jawaban_benar: 'Punggung tegak bersandar', opsi_salah: ['Membungkuk', 'Kaki menyilang lama', 'Leher menunduk'] } } }));
  const sx = ok(gas.post({ action: 'sesi.simpan', token: tSA, payload: { sesi: { nama_sesi: 'Ergo', kategori_soal: ['Ergonomi', 'APD'], jumlah_soal: 2, mode_soal: 'acak', batas_waktu_menit: 0 } } }));
  const ganti = ok(gas.post({ action: 'kategori.simpan', token: tSA, payload: { nama_lama: 'Ergonomi', nama: 'Ergonomi Kerja' } }));
  assert.strictEqual(ganti.soal_diubah, 1);
  assert.ok(gas.tabel('Soal').some((x) => x.kategori === 'Ergonomi Kerja') && !gas.tabel('Soal').some((x) => x.kategori === 'Ergonomi'));
  assert.strictEqual(gas.tabel('SesiKuis').find((x) => x.id === sx.id).kategori_soal, 'Ergonomi Kerja|APD');
  assert.strictEqual(gas.post({ action: 'kategori.hapus', token: tSA, payload: { nama: 'Ergonomi Kerja' } }).error.fields.pilihan, 'Pilih salah satu', 'berisi soal → harus memilih');
  const pindah = ok(gas.post({ action: 'kategori.hapus', token: tSA, payload: { nama: 'Ergonomi Kerja', pindah_ke: 'APD' } }));
  assert.strictEqual(pindah.dipindah, 1);
  assert.strictEqual(gas.tabel('SesiKuis').find((x) => x.id === sx.id).kategori_soal, 'APD');
  assert.ok(!ok(gas.post({ action: 'kategori.list', token: tSA, payload: {} })).some((k) => k.nama === 'Ergonomi Kerja'));
  ok(gas.post({ action: 'kategori.simpan', token: tSA, payload: { nama: 'Sementara' } }));
  ok(gas.post({ action: 'soal.simpan', token: tSA, payload: { soal: { kategori: 'Sementara', kesulitan: 'mudah', pertanyaan: 'Soal sementara untuk dihapus?', jawaban_benar: 'Ya', opsi_salah: ['Tidak', 'Mungkin', 'Entah'] } } }));
  const n0 = gas.tabel('Soal').length;
  assert.strictEqual(ok(gas.post({ action: 'kategori.hapus', token: tSA, payload: { nama: 'Sementara', hapus_soal: true } })).dihapus, 1);
  assert.strictEqual(gas.tabel('Soal').length, n0 - 1);
  const s4 = ok(gas.post({ action: 'sesi.simpan', token: tSA, payload: { sesi: { nama_sesi: 'Khusus Rambu', kategori_soal: ['Rambu K3'], jumlah_soal: 1, mode_soal: 'urut', batas_waktu_menit: 0 }, publikasikan: true } }));
  assert.ok(/satu-satunya kategori/.test(gas.post({ action: 'kategori.hapus', token: tSA, payload: { nama: 'Rambu K3', hapus_soal: true } }).error.message), 'sesi tidak boleh kehilangan semua kategorinya');
  function tAdmLagi() { return tSA; }
});
uji('login pakai username (bukan email); ganti username dikonfirmasi lewat email admin', () => {
  assert.strictEqual(gas.post({ action: 'auth.login', payload: { username: 'bagus@contoh.com', sandi: sandiSA } }).error.code, 'AUTH_FAILED', 'email tidak bisa dipakai login');
  assert.ok(gas.post({ action: 'admin.simpan', token: tSA, payload: { admin: { username: 'Ada Spasi', email: 'x1@contoh.com', nama: 'Admin X', peran: 'admin' } } }).error.fields.username);
  assert.ok(gas.post({ action: 'admin.simpan', token: tSA, payload: { admin: { username: 'superadmin', email: 'x2@contoh.com', nama: 'Admin X', peran: 'admin' } } }).error.fields.username, 'username unik');
  const b = ok(gas.post({ action: 'admin.simpan', token: tSA, payload: { admin: { username: 'Budi.K3', email: 'budi@contoh.com', nama: 'Budi', peran: 'admin' } } }));
  assert.strictEqual(b.username, 'budi.k3');
  const tB = ok(gas.post({ action: 'auth.login', payload: { username: 'budi.k3', sandi: b.sandiAwal } })).token;
  assert.strictEqual(ok(gas.post({ action: 'auth.boot', token: tB, payload: {} })).me.username, 'budi.k3');
  assert.ok(gas.post({ action: 'admin.simpan', token: tSA, payload: { admin: { id: b.id, username: 'budi.baru', email: 'budi@contoh.com', nama: 'Budi', peran: 'admin' } } }).error.fields.username, 'ubah langsung ditolak');
  const n0 = gas.stat.email.length;
  const r = ok(gas.post({ action: 'admin.mintaGantiUsername', token: tB, payload: { username_baru: 'budi.hse', asal: 'https://qinduction.vercel.app/admin.html' } }));
  assert.strictEqual(r.username_baru, 'budi.hse');
  const m = gas.stat.email[n0];
  assert.strictEqual(m.to, 'budi@contoh.com', 'tautan dikirim ke email admin');
  assert.ok(ok(gas.post({ action: 'auth.akun', token: tB, payload: {} })).username_tertunda.username === 'budi.hse');
  assert.ok(ok(gas.post({ action: 'auth.login', payload: { username: 'budi.k3', sandi: b.sandiAwal } })).token, 'sebelum konfirmasi, username lama tetap berlaku');
  const tk = /#verifikasi-username=([\w.-]+)/.exec(m.htmlBody)[1];
  assert.strictEqual(ok(gas.post({ action: 'admin.verifikasiUsername', payload: { t: tk } })).username, 'budi.hse');
  assert.strictEqual(gas.post({ action: 'auth.login', payload: { username: 'budi.k3', sandi: b.sandiAwal } }).error.code, 'AUTH_FAILED');
  ok(gas.post({ action: 'auth.login', payload: { username: 'budi.hse', sandi: b.sandiAwal } }));
  assert.strictEqual(gas.post({ action: 'auth.boot', token: tB, payload: {} }).error.code, 'AUTH_REQUIRED', 'sesi lama dicabut');
  assert.strictEqual(gas.post({ action: 'admin.verifikasiUsername', payload: { t: tk + 'x' } }).error.code, 'TOKEN_TIDAK_VALID');
  /* admin lama tanpa username diberi username otomatis saat setup */
  const sh = gas.db().getSheetByName('Admin')._sh, iU = sh.data[0].indexOf('username');
  const baris = sh.data.find((x) => x && x[sh.data[0].indexOf('email')] === 'budi@contoh.com');
  baris[iU] = '';
  gas.run('setupAppEnvironment');
  assert.ok(/Username login untuk Budi \(budi@contoh.com\): budi/.test(gas.logs.join('\n')));
  ok(gas.post({ action: 'auth.login', payload: { username: 'budi', sandi: b.sandiAwal } }));
});
uji('patokan soal: admin mengubah-ubah soal, superadmin memulihkan kapan saja', () => {
  const st0 = ok(gas.post({ action: 'patokan.status', token: tSA, payload: {} }));
  assert.strictEqual(st0.ada, true, 'patokan pertama dibuat saat setup');
  ok(gas.post({ action: 'patokan.simpan', token: tSA, payload: {} }));
  const asli = JSON.stringify(gas.tabel('Soal').map((x) => [x.id, x.pertanyaan, x.kunci, String(x.aktif), x.kategori]));
  const katAsli = ok(gas.post({ action: 'kategori.list', token: tSA, payload: {} })).map((k) => k.nama).join('|');
  assert.strictEqual(ok(gas.post({ action: 'patokan.status', token: tSA, payload: {} })).sama, true);
  /* "admin demo" mengacak-acak bank soal */
  const b = ok(gas.post({ action: 'admin.simpan', token: tSA, payload: { admin: { username: 'demo', email: 'demo@contoh.com', nama: 'Demo', peran: 'admin' } } }));
  const tD = ok(gas.post({ action: 'auth.login', payload: { username: 'demo', sandi: b.sandiAwal } })).token;
  const s0 = gas.tabel('Soal')[0];
  ok(gas.post({ action: 'soal.simpan', token: tD, payload: { soal: { id: s0.id, kategori: s0.kategori, kesulitan: 'sulit', pertanyaan: 'DIUBAH OLEH DEMO?', jawaban_benar: 'Ya', opsi_salah: ['A1', 'B1', 'C1'] } } }));
  ok(gas.post({ action: 'soal.hapus', token: tD, payload: { ids: gas.tabel('Soal').slice(1, 4).map((x) => x.id) } }));
  ok(gas.post({ action: 'soal.simpan', token: tD, payload: { soal: { kategori: 'APD', kesulitan: 'mudah', pertanyaan: 'Soal tambahan demo?', jawaban_benar: 'Ya', opsi_salah: ['Tidak', 'Mungkin', 'Entah'] } } }));
  ok(gas.post({ action: 'kategori.simpan', token: tD, payload: { nama: 'Kategori Iseng' } }));
  const st = ok(gas.post({ action: 'patokan.status', token: tSA, payload: {} }));
  assert.deepStrictEqual(st.beda, { ditambah: 1, diubah: 1, dihapus: 3 }); assert.strictEqual(st.kategori_beda, true);
  assert.strictEqual(gas.post({ action: 'patokan.pulihkan', token: tD, payload: {} }).error.code, 'FORBIDDEN', 'admin biasa tidak bisa memulihkan');
  const r = ok(gas.post({ action: 'patokan.pulihkan', token: tSA, payload: {} }));
  assert.strictEqual(JSON.stringify(gas.tabel('Soal').map((x) => [x.id, x.pertanyaan, x.kunci, String(x.aktif), x.kategori])), asli, 'bank soal kembali persis');
  assert.strictEqual(ok(gas.post({ action: 'kategori.list', token: tD, payload: {} })).map((k) => k.nama).join('|'), katAsli, 'daftar kategori kembali');
  assert.ok(!ok(gas.post({ action: 'soal.list', token: tD, payload: {} })).some((x) => /DEMO/.test(x.pertanyaan)), 'cache ikut segar');
  assert.strictEqual(ok(gas.post({ action: 'patokan.status', token: tSA, payload: {} })).sama, true);
  assert.ok(r.jumlah > 0);
});
uji('hasil peserta: ubah data peserta, hapus (jatah terbuka lagi), pulihkan oleh superadmin', () => {
  const s6 = ok(gas.post({ action: 'sesi.simpan', token: tSA, payload: { sesi: { nama_sesi: 'Sesi Hapus', kategori_soal: ['APD'], jumlah_soal: 3, mode_soal: 'acak', batas_waktu_menit: 0 }, publikasikan: true } }));
  const idt = { nama: 'Siti Typo', email: 'siti@contoh.com', posisi: 'Operator', nik: '3507123499990001', tempat_lahir: 'Gresik', tanggal_lahir: '1996-02-02', setuju: true };
  const ids = [];
  for (let i = 0; i < 2; i++) {
    const m = ok(gas.post({ action: 'kuis.mulai', payload: { sesi: s6.token_url, identitas: idt, id_klien: 'hapus-' + i } }));
    ok(gas.post({ action: 'kuis.kirim', payload: { id_hasil: m.id_hasil, kunci: m.kunci, jawaban: {} } })); ids.push(m.id_hasil);
  }
  let d = ok(gas.post({ action: 'hasil.list', token: tSA, payload: { id_sesi: s6.id } }));
  assert.strictEqual(d.baris.length, 1); assert.strictEqual(d.baris[0].total_percobaan, 2);
  /* ubah data: nama & email diperbaiki di semua percobaan */
  const bAdmin = ok(gas.post({ action: 'admin.simpan', token: tSA, payload: { admin: { username: 'hasiladm', email: 'hasiladm@contoh.com', nama: 'Admin Hasil', peran: 'admin' } } }));
  const tA = ok(gas.post({ action: 'auth.login', payload: { username: 'hasiladm', sandi: bAdmin.sandiAwal } })).token;
  const det = ok(gas.post({ action: 'hasil.detail', token: tA, payload: { id: ids[1] } }));
  assert.ok(/•/.test(det.peserta.nik), 'admin melihat NIK tersamar');
  assert.ok(gas.post({ action: 'hasil.ubahPeserta', token: tA, payload: { id: ids[1], data: Object.assign({}, idt, { nik: det.peserta.nik, email: 'bukan-email' }) } }).error.fields.email);
  const u = ok(gas.post({ action: 'hasil.ubahPeserta', token: tA, payload: { id: ids[1], data: Object.assign({}, idt, { nik: det.peserta.nik, nama: 'Siti Aminah', email: 'siti.aminah@contoh.com' }) } }));
  assert.strictEqual(u.baris, 2); assert.deepStrictEqual(u.diubah, ['nama', 'email']);
  const rows = gas.tabel('Hasil').filter((x) => ids.includes(x.id));
  assert.ok(rows.every((x) => x.nama === 'Siti Aminah' && x.email === 'siti.aminah@contoh.com' && x.nik === '3507123499990001'), 'NIK asli tetap, nama & email berubah di semua percobaan');
  assert.strictEqual(ok(gas.post({ action: 'hasil.list', token: tSA, payload: { id_sesi: s6.id } })).baris[0].nama, 'Siti Aminah');
  /* hapus semua percobaan peserta di sesi ini */
  assert.strictEqual(ok(gas.post({ action: 'hasil.hapus', token: tA, payload: { ids: [ids[1]], semua_percobaan: true } })).dihapus, 2);
  assert.strictEqual(ok(gas.post({ action: 'hasil.list', token: tSA, payload: { id_sesi: s6.id } })).baris.length, 0, 'hilang dari laporan');
  assert.strictEqual(gas.post({ action: 'hasil.detail', token: tA, payload: { id: ids[0] } }).error.code, 'NOT_FOUND');
  assert.strictEqual(gas.tabel('Hasil').filter((x) => ids.includes(x.id)).length, 2, 'baris tetap ada di Sheets (bisa dipulihkan)');
  const m3 = ok(gas.post({ action: 'kuis.mulai', payload: { sesi: s6.token_url, identitas: Object.assign({}, idt, { nama: 'Siti Aminah', email: 'siti.aminah@contoh.com' }), id_klien: 'hapus-2' } }));
  assert.strictEqual(m3.percobaan_ke, 1, 'jatah dihitung ulang dari nol setelah hasil dihapus');
  /* superadmin melihat yang terhapus & memulihkan; admin biasa tidak bisa */
  assert.strictEqual(gas.post({ action: 'hasil.pulihkan', token: tA, payload: { ids: ids } }).error.code, 'FORBIDDEN');
  const th = ok(gas.post({ action: 'hasil.list', token: tSA, payload: { id_sesi: s6.id, terhapus: true } }));
  assert.strictEqual(th.baris.length, 2); assert.ok(th.baris[0].dihapus.oleh === 'hasiladm');
  assert.strictEqual(ok(gas.post({ action: 'hasil.list', token: tA, payload: { id_sesi: s6.id, terhapus: true } })).baris.some((x) => x.dihapus), false, 'admin biasa tidak bisa melihat yang terhapus');
  assert.strictEqual(ok(gas.post({ action: 'hasil.pulihkan', token: tSA, payload: { ids: ids } })).dipulihkan, 2);
  const pulih = ok(gas.post({ action: 'hasil.list', token: tSA, payload: { id_sesi: s6.id } })).baris;
  assert.strictEqual(pulih.length, 1, 'data yang diperbaiki admin tetap satu peserta'); assert.strictEqual(pulih[0].total_percobaan, 3);
});
uji('jalur cepat kuis: mulai & kirim tanpa lock skrip; id_klien mencegah percobaan ganda', () => {
  const s5 = ok(gas.post({ action: 'sesi.simpan', token: tSA, payload: { sesi: { nama_sesi: 'Batch 200', kategori_soal: ['APD'], jumlah_soal: 5, mode_soal: 'acak', batas_waktu_menit: 10 }, publikasikan: true } }));
  gas.stat.kunci = 0;
  const idt = (i) => ({ nama: 'Peserta ' + i, email: 'p' + i + '@contoh.com', posisi: 'Operator', nik: '35071234' + String(10000000 + i), tempat_lahir: 'Gresik', tanggal_lahir: '1995-01-01', setuju: true });
  const awal = gas.tabel('Hasil').length;
  for (let i = 0; i < 30; i++) {
    const m = ok(gas.post({ action: 'kuis.mulai', payload: { sesi: s5.token_url, identitas: idt(i), id_klien: 'klien-' + i } }));
    if (i % 3 === 0) { const ulang = ok(gas.post({ action: 'kuis.mulai', payload: { sesi: s5.token_url, identitas: idt(i), id_klien: 'klien-' + i } })); assert.strictEqual(ulang.id_hasil, m.id_hasil, 'permintaan ulang = percobaan yang sama'); }
    ok(gas.post({ action: 'kuis.kirim', payload: { id_hasil: m.id_hasil, kunci: m.kunci, jawaban: {} } }));
  }
  assert.strictEqual(gas.tabel('Hasil').length - awal, 30, 'tidak ada percobaan ganda');
  assert.strictEqual(gas.stat.kunci, 0, '60 mulai/kirim tanpa satu pun lock skrip');
  const d = ok(gas.post({ action: 'hasil.list', token: tSA, payload: { id_sesi: s5.id } }));
  assert.strictEqual(d.baris.length, 30); assert.ok(d.baris.every((x) => x.email && x.terpakai === 1));
  gas.stat.kunci = 0;
  for (let i = 0; i < 5; i++) ok(gas.post({ action: 'email.kuras', payload: {} }));
  assert.ok(gas.stat.kunci <= 2, 'banyak permintaan kuras → hanya satu yang memproses');
});

console.log('\nUkuran Sheets per aksi (simulator):');
console.table(tabelUkur);
console.log('\nHasil: ' + lulusUji + ' uji lulus' + (process.exitCode ? ' — ADA YANG GAGAL' : ''));
const galat = gas.logs.filter((l) => /^ERROR/.test(l));
if (galat.length) { console.log('Log ERROR server:\n' + galat.join('\n')); process.exitCode = 1; }
