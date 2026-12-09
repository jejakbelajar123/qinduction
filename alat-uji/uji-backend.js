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
  const r = gas.post({ action: 'auth.login', payload: { email: 'bagus@contoh.com', sandi: 'salah123' } });
  assert.ok(!r.ok && r.error.code === 'AUTH_FAILED' && /Sisa percobaan: 4/.test(r.error.message));
});
uji('login benar + _sesudah boot dalam 1 panggilan', () => {
  const r = ukur('login + boot (1 panggilan)', () => gas.post({ action: 'auth.login', payload: { email: 'BAGUS@contoh.com ', sandi, _sesudah: [['auth.boot', {}]] } }));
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
  assert.strictEqual(gas.tabel('Peserta')[0].nik, '3507123456780001', 'NIK utuh (teks)');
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
  assert.strictEqual(gas.tabel('StatSoal').reduce((s, x) => s + x.dijawab, 0), 10);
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
  const pid = gas.tabel('Peserta')[0].id;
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
uji('hasil.list: tanggal/jam tercatat, NIK utuh untuk superadmin', () => {
  const d = ok(gas.post({ action: 'hasil.list', token, payload: {} }));
  const b = d.baris.find((x) => x.id === mulai.id_hasil);
  assert.ok(b.tanggal && b.jam_mulai && b.jam_selesai);
  assert.strictEqual(b.nik, '3507123456780001');
});
let adminBaru;
uji('superadmin membuat admin; admin melihat NIK tersamar & tidak bisa buka Kelola Admin', () => {
  adminBaru = ok(gas.post({ action: 'admin.simpan', token, payload: { admin: { email: 'hse@contoh.com', nama: 'Admin HSE', peran: 'admin' } } }));
  assert.ok(adminBaru.sandiAwal && adminBaru.sandiAwal.length === 12);
  const t2 = ok(gas.post({ action: 'auth.login', payload: { email: 'hse@contoh.com', sandi: adminBaru.sandiAwal } })).token;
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
  assert.strictEqual(d.kpi.percobaan, 3); assert.strictEqual(d.kpi.peserta, 1); assert.strictEqual(d.tren.length, 30); assert.strictEqual(d.distribusi.length, 10);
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
  for (let i = 0; i < 4; i++) gas.post({ action: 'auth.login', payload: { email: 'bagus@contoh.com', sandi: 'x' + i } });
  const r = gas.post({ action: 'auth.login', payload: { email: 'bagus@contoh.com', sandi: 'xx' } });
  assert.strictEqual(r.error.code, 'LOCKED');
  assert.strictEqual(gas.post({ action: 'auth.login', payload: { email: 'bagus@contoh.com', sandi: 'SandiBaru2026' } }).error.code, 'LOCKED');
  gas.run('resetSandiSuperadmin');
});
uji('log aktivitas tercatat tanpa rahasia', () => {
  const t = ok(gas.post({ action: 'auth.login', payload: { email: 'bagus@contoh.com', sandi: /Sandi baru superadmin \S+ : (\S+)/.exec(gas.logs.join('\n'))[1] } })).token;
  const l = ok(gas.post({ action: 'log.list', token: t, payload: {} }));
  assert.ok(l.length > 5);
  assert.ok(!JSON.stringify(l).includes(adminBaru.sandiAwal));
});

console.log('\n7. Migrasi dari spreadsheet lama');
uji('pindai (dry-run) lalu jalankan; ulang = tidak ada duplikat', () => {
  const t = ok(gas.post({ action: 'auth.login', payload: { email: 'bagus@contoh.com', sandi: /Sandi baru superadmin \S+ : (\S+)/.exec(gas.logs.join('\n'))[1] } })).token;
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

console.log('\nUkuran Sheets per aksi (simulator):');
console.table(tabelUkur);
console.log('\nHasil: ' + lulusUji + ' uji lulus' + (process.exitCode ? ' — ADA YANG GAGAL' : ''));
const galat = gas.logs.filter((l) => /^ERROR/.test(l));
if (galat.length) { console.log('Log ERROR server:\n' + galat.join('\n')); process.exitCode = 1; }
