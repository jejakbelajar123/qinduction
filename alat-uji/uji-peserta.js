/* uji-peserta.js — Uji browser laman peserta (HP 390px): sambutan → identitas → 5 soal → skor → koreksi.
 * Butuh server-sim.js berjalan. Jalankan: node tools/uji-peserta.js */
'use strict';
const path = require('path'), fs = require('fs');
let pw; for (const m of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { pw = require(m); break; } catch (e) { } }
const { chromium } = pw;
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((x) => fs.existsSync(x));
const info = JSON.parse(fs.readFileSync(path.join(__dirname, 'sim-info.json'), 'utf8'));
const OUT = path.join(__dirname, 'tangkapan');
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const b = await chromium.launch(CHROME ? { executablePath: CHROME } : {});
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const galat = [];
  page.on('pageerror', (e) => galat.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') galat.push('console: ' + m.text()); });
  await page.route('**/js/config.js*', (r) => r.fulfill({ contentType: 'application/javascript', body: "window.CONFIG={GAS_API_URL:'http://localhost:8099/exec'};" }));
  const RAMBU = fs.readFileSync(path.join(__dirname, 'contoh-rambu.png'));
  await ctx.route('https://drive.google.com/thumbnail*', (r) => r.fulfill({ contentType: 'image/png', body: RAMBU }));
  await fetch('http://localhost:8099/_catatan');
  const waktu = {};
  let t = Date.now();
  await page.goto('http://localhost:8098/?sesi=' + info.sesi);
  await page.waitForSelector('#mulaiIsi');
  waktu.sambutan = Date.now() - t;
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, 'p1-sambutan.png') });

  await page.click('#mulaiIsi');
  await page.waitForSelector('#formId');
  await page.click('#tombolMulai');
  await page.waitForSelector('.isian.salah');
  await page.screenshot({ path: path.join(OUT, 'p2-validasi.png') });
  await page.fill('#f-nama', 'Budi Santoso');
  await page.fill('#f-email', 'budi@contoh.com');
  await page.fill('#f-posisi', 'Operator Crane');
  await page.fill('#f-nik', '35071234567800019999');
  const nik = await page.inputValue('#f-nik');
  await page.fill('#f-tempat_lahir', 'Malang');
  await page.fill('#f-tanggal_lahir', '1995-04-12');
  await page.check('#f-setuju');
  await page.screenshot({ path: path.join(OUT, 'p3-identitas.png'), fullPage: true });
  t = Date.now();
  await page.click('#tombolMulai');
  await page.waitForSelector('.opsi');
  waktu.mulai = Date.now() - t;
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, 'p4-soal1.png') });
  const jumlah = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('qi_p_')))).soal.length);
  for (let i = 0; i < jumlah; i++) {
    await page.click('.opsi >> nth=' + (i % 4));
    if (i === 1) await page.screenshot({ path: path.join(OUT, 'p5-terpilih.png') });
    await page.click('#lanjut');
    await page.waitForTimeout(350);
  }
  await page.screenshot({ path: path.join(OUT, 'p6-konfirmasi.png') });
  t = Date.now();
  await page.click('[data-jawab="1"]');
  await page.waitForSelector('#angkaSkor');
  waktu.kirim = Date.now() - t;
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(OUT, 'p7-skor.png'), fullPage: true });
  const skor = await page.textContent('#angkaSkor');
  if (await page.$('#lihatKoreksi')) {
    await page.click('#lihatKoreksi');
    await page.waitForSelector('.saringan');
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, 'p8-koreksi.png'), fullPage: true });
  }
  const koreksiOk = await page.evaluate(() => {
    const salah = document.querySelectorAll('.bahas.salah');
    return Array.from(salah).every((a) => a.querySelector('li.kunci') && (a.querySelector('li.jawab-salah') || /Tidak dijawab/.test(a.textContent)));
  });
  /* v1.1: peserta yang sudah lulus tidak bisa mengerjakan lagi */
  const isi = async (idt) => {
    await page.waitForSelector('#formId');
    for (const [k, v] of [['nama', idt.nama], ['email', idt.email], ['posisi', idt.posisi], ['nik', idt.nik], ['tempat_lahir', idt.tempat_lahir], ['tanggal_lahir', idt.tanggal_lahir]]) await page.fill('#f-' + k, v);
    await page.check('#f-setuju');
  };
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto('http://localhost:8098/?sesi=' + info.sesi);
  await page.click('#mulaiIsi');
  await isi(info.lulusDulu);
  await page.click('#tombolMulai');
  await page.waitForSelector('text=Kamu sudah lulus!').catch(async (e) => { await page.screenshot({ path: path.join(OUT, 'gagal-lulus.png') }); console.log('BODY:', (await page.textContent('body')).slice(0, 300)); throw e; });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, 'p9-sudah-lulus.png') });
  const pesanLulus = await page.textContent('.pahlawan .sub');
  /* v1.1: soal bergambar — tampil, bisa diperbesar, ikut di koreksi */
  await page.goto('http://localhost:8098/?sesi=' + info.sesiGambar);
  await page.click('#mulaiIsi');
  await isi({ nama: 'Sari Gambar', email: 'sari.g@contoh.com', posisi: 'Welder', nik: '3507111122223333', tempat_lahir: 'Tuban', tanggal_lahir: '1996-06-06' });
  await page.click('#tombolMulai');
  await page.waitForSelector('.gambar-soal img');
  await page.waitForFunction(() => document.querySelector('.gambar-soal img').naturalWidth > 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'p10-soal-gambar.png') });
  await page.click('#perbesar');
  await page.waitForSelector('.gambar-besar');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, 'p11-gambar-besar.png') });
  await page.click('.lembar [data-tutup]');
  await page.click('.opsi >> nth=0');
  await page.click('#lanjut');
  await page.click('[data-jawab="1"]');
  await page.waitForSelector('#angkaSkor');
  await page.waitForTimeout(1600);
  if (await page.$('#lihatKoreksi')) { await page.click('#lihatKoreksi'); await page.click('[data-s="semua"]'); }
  await page.waitForSelector('.bahas .gambar-bahas');
  await page.screenshot({ path: path.join(OUT, 'p12-koreksi-gambar.png'), fullPage: true });
  const gambarOk = await page.evaluate(() => !!document.querySelector('.bahas .gambar-bahas'));
  await page.waitForTimeout(1500);
  const log = await (await fetch('http://localhost:8099/_catatan')).json();
  console.log(JSON.stringify({ waktu, skor, nikDibatasi16: nik.length === 16, koreksiOk, pesanLulus, gambarOk, permintaan: log.map((x) => x.aksi), preflight: log.filter((x) => /OPTIONS/.test(x.aksi)).length, tipe: [...new Set(log.map((x) => x.tipe).filter(Boolean))], galat }, null, 2));
  await b.close();
})();
