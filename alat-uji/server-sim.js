/* server-sim.js — Server uji lokal: backend (simulator GAS) di :8099/exec dengan latensi buatan,
 * frontend statis di :8098 (lintas asal, seperti GitHub Pages ↔ script.google.com).
 * Jalankan: TZ=Asia/Jakarta LATENSI=1000 node tools/server-sim.js */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { createGas } = require('./gas-sim');
const LATENSI = +(process.env.LATENSI || 800), PORT_API = 8099, PORT_WEB = 8098;
const gas = createGas({ owner: 'bagus@contoh.com' });
const catatan = [];

/* Data awal uji: setup, login, satu sesi aktif */
gas.run('setupAppEnvironment');
const sandi = /Sandi : (\S+)/.exec(gas.logs.join('\n'))[1];
const token = gas.post({ action: 'auth.login', payload: { username: 'superadmin', sandi } }).data.token;
const s = gas.post({ action: 'sesi.simpan', token, payload: { sesi: { nama_sesi: 'Induction Batch Desember', kategori_soal: [], jumlah_soal: 5, mode_soal: 'acak', batas_waktu_menit: 10 }, publikasikan: true } }).data;
gas.post({ action: 'sesi.simpan', token, payload: { sesi: { nama_sesi: 'Induction Kontraktor (draft)', kategori_soal: ['APD', 'Kerja di Ketinggian'], jumlah_soal: 15, mode_soal: 'urut', batas_waktu_menit: 20 } } });
/* Data contoh: 36 peserta dengan skor bervariasi, tersebar 20 hari terakhir */
const POSISI = ['Operator Crane', 'Rigger', 'Welder', 'Electrician', 'Scaffolder', 'Staf Admin', 'Driver', 'Supervisor'];
for (let i = 0; i < 36; i++) {
  const nik = '3507' + String(100000000000 + i * 7919).slice(0, 12);
  const idt = { nama: ['Andi', 'Budi', 'Citra', 'Dewi', 'Eko', 'Fajar', 'Gita', 'Hadi', 'Indah'][i % 9] + ' ' + ['Saputra', 'Wijaya', 'Lestari', 'Pratama'][i % 4], email: 'peserta' + i + '@contoh.com', posisi: POSISI[i % POSISI.length], nik, tempat_lahir: 'Surabaya', tanggal_lahir: '199' + (i % 10) + '-0' + (1 + i % 9) + '-1' + (i % 9), setuju: true };
  const m = gas.post({ action: 'kuis.mulai', payload: { sesi: s.token_url, identitas: idt } }).data;
  const snap = JSON.parse(gas.tabel('HasilDetail').find((x) => x.id === m.id_hasil).soal_json);
  const pintar = 0.45 + (i % 7) / 10 + (POSISI.indexOf(idt.posisi) === 5 ? -0.2 : 0);
  const jaw = {};
  snap.forEach((q) => { jaw[q.id] = Math.random() < pintar ? q.k : 'ABCD'.replace(q.k, '')[i % 3]; });
  gas.post({ action: 'kuis.kirim', payload: { id_hasil: m.id_hasil, kunci: m.kunci, jawaban: jaw } });
}
/* v1.1: peserta yang sudah lulus (untuk uji layar "sudah lulus") */
const lulusDulu = { nama: 'Lulus Dulu', email: 'lulus@contoh.com', posisi: 'Supervisor', nik: '3507999988887777', tempat_lahir: 'Gresik', tanggal_lahir: '1988-08-08', setuju: true };
(function () {
  const m = gas.post({ action: 'kuis.mulai', payload: { sesi: s.token_url, identitas: lulusDulu } }).data;
  const snap = JSON.parse(gas.tabel('HasilDetail').find((x) => x.id === m.id_hasil).soal_json), jaw = {};
  snap.forEach((q) => { jaw[q.id] = q.k; });
  gas.post({ action: 'kuis.kirim', payload: { id_hasil: m.id_hasil, kunci: m.kunci, jawaban: jaw } });
})();
/* v1.1: soal bergambar + sesi khusus gambar */
const png = fs.readFileSync(path.join(__dirname, 'contoh-rambu.png')).toString('base64');
const up = gas.post({ action: 'soal.unggahGambar', token, payload: { data: png, tipe: 'image/png' } }).data;
gas.post({ action: 'soal.simpan', token, payload: { soal: { kategori: 'Rambu K3', kesulitan: 'mudah', pertanyaan: 'Rambu biru bergambar helm seperti di atas artinya?', jawaban_benar: 'Wajib memakai helm pengaman', opsi_salah: ['Dilarang memakai helm', 'Area penyimpanan helm', 'Hati-hati benda jatuh'], penjelasan: 'Rambu lingkaran biru adalah rambu wajib (mandatory).', gambar: up.id } } });
const sg = gas.post({ action: 'sesi.simpan', token, payload: { sesi: { nama_sesi: 'Pengenalan Rambu', kategori_soal: ['Rambu K3'], jumlah_soal: 1, mode_soal: 'urut', batas_waktu_menit: 0 }, publikasikan: true } }).data;
gas.post({ action: 'email.kuras', payload: {} });
const shH = gas.db().getSheetByName('Hasil')._sh, kol = shH.data[0].indexOf('tanggal_mengerjakan');
shH.data.slice(1).forEach((r, i) => { if (r && r[0]) { const d = new Date(Date.now() - (i % 20) * 864e5); r[kol] = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); } });
gas.run('bersihkanCache');
fs.writeFileSync(path.join(__dirname, 'sim-info.json'), JSON.stringify({ sandi, username: 'superadmin', email: 'bagus@contoh.com', sesi: s.token_url, id_sesi: s.id, sesiGambar: sg.token_url, lulusDulu }, null, 2));

http.createServer((req, res) => {
  const kirim = (code, body, tipe) => { res.writeHead(code, { 'Content-Type': tipe || 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(body); };
  if (req.method === 'OPTIONS') { catatan.push({ t: Date.now(), aksi: 'OPTIONS (preflight!)' }); return kirim(405, '{}'); }
  if (req.url.startsWith('/_catatan')) return kirim(200, JSON.stringify(catatan.splice(0)));
  if (req.url.startsWith('/_email')) return kirim(200, JSON.stringify(gas.stat.email.map((m) => ({ to: m.to, subject: m.subject, html: m.htmlBody || '' }))));
  if (!req.url.startsWith('/exec')) return kirim(404, '{}');
  if (req.method === 'GET') {
    const q = Object.fromEntries(new URL(req.url, 'http://x').searchParams);
    return setTimeout(() => kirim(200, JSON.stringify(gas.get(q))), LATENSI / 2);
  }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const b0 = gas.stat.baca;
    let out;
    try { out = gas.run('doPost', { postData: { contents: body } }).getContent(); }
    catch (e) { out = JSON.stringify({ ok: false, error: { code: 'SERVER', message: e.message } }); }
    let aksi = '?';
    try { const j = JSON.parse(body); aksi = j.action === 'batch' ? 'batch[' + j.payload.calls.map((c) => c.action).join(',') + ']' : j.action; } catch (e) { }
    catatan.push({ t: Date.now(), aksi, baca: gas.stat.baca - b0, tipe: req.headers['content-type'] });
    setTimeout(() => kirim(200, out), LATENSI);
  });
}).listen(PORT_API, () => console.log('API simulator  http://localhost:' + PORT_API + '/exec (latensi ' + LATENSI + ' ms)'));

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const ROOT = path.join(__dirname, '..', 'frontend');
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(PORT_WEB, () => console.log('Frontend       http://localhost:' + PORT_WEB + '/?sesi=' + s.token_url));
