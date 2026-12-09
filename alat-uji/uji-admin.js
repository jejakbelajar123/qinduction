/* uji-admin.js — Uji browser portal admin dengan latensi buatan: login 1 panggilan, navigasi menu
 * (kembali ke menu = 0 panggilan), sesi + QR, bank soal, hasil + detail + ekspor, pengaturan, admin, log.
 * Butuh server-sim.js berjalan. Jalankan: node tools/uji-admin.js [lebar] */
'use strict';
const path = require('path'), fs = require('fs');
let pw; for (const m of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { pw = require(m); break; } catch (e) { } }
const { chromium } = pw;
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((x) => fs.existsSync(x));
const info = JSON.parse(fs.readFileSync(path.join(__dirname, 'sim-info.json'), 'utf8'));
const OUT = path.join(__dirname, 'tangkapan'), LEBAR = +(process.argv[2] || 1366), HP = LEBAR < 600;
fs.mkdirSync(OUT, { recursive: true });
const awal = HP ? 'hp' : 'pc';

(async () => {
  const b = await chromium.launch(CHROME ? { executablePath: CHROME } : {});
  const ctx = await b.newContext({ viewport: { width: LEBAR, height: HP ? 844 : 860 }, deviceScaleFactor: HP ? 2 : 1, isMobile: HP, hasTouch: HP, acceptDownloads: true });
  const page = await ctx.newPage();
  const galat = [], hasil = {};
  page.on('pageerror', (e) => galat.push('pageerror: ' + e.message + ' @ ' + String(e.stack).split('\n').slice(1, 3).join(' | ')));
  page.on('console', (m) => { if (m.type() === 'error') galat.push('console: ' + m.text()); });
  await page.route('**/js/config.js*', (r) => r.fulfill({ contentType: 'application/javascript', body: "window.CONFIG={GAS_API_URL:'http://localhost:8099/exec'};" }));
  const catatan = async () => (await (await fetch('http://localhost:8099/_catatan')).json()).map((x) => x.aksi);
  await catatan();
  const ukur = async (label, aksi, tunggu) => {
    await catatan();
    const t = Date.now();
    await aksi();
    await page.waitForSelector(tunggu);
    const ms = Date.now() - t;
    await page.waitForTimeout(250);
    hasil[label] = { ms, panggilan: await catatan() };
  };
  const nav = async (id) => { if (HP && !(await page.isVisible('.nav-bawah a[data-nav="' + id + '"]'))) { await page.click('#navLainnya'); await page.click('.lembar a[data-nav="' + id + '"]'); } else await page.click((HP ? '.nav-bawah' : '.sisi') + ' a[data-nav="' + id + '"]'); };

  await page.goto('http://localhost:8098/admin.html');
  await page.waitForSelector('#formMasuk');
  await page.screenshot({ path: path.join(OUT, awal + '-a1-login.png') });
  await page.fill('#email', info.email);
  await page.fill('#sandi', info.sandi);
  await ukur('login → dashboard', () => page.click('#tombolMasuk'), '#gTren svg');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, awal + '-a2-dashboard.png'), fullPage: true });

  await ukur('buka Sesi (baru)', () => nav('sesi'), '.kartu-sesi');
  await page.screenshot({ path: path.join(OUT, awal + '-a3-sesi.png'), fullPage: true });
  await ukur('kembali ke Dashboard (pernah dibuka)', () => nav('dashboard'), '#gTren svg');
  await ukur('Sesi lagi', () => nav('sesi'), '.kartu-sesi');

  /* Buat sesi baru + publikasikan → QR */
  await page.click('[data-aksi="baru"]');
  await page.fill('#sNama', 'Induction Visitor 10 Des');
  await page.click('[data-kat="APD"]');
  await page.click('[data-kat="Kebakaran & Evakuasi"]');
  await page.fill('#sJumlah', '10');
  await page.fill('#sBatas', '12');
  await page.screenshot({ path: path.join(OUT, awal + '-a4-form-sesi.png') });
  await ukur('simpan & publikasikan sesi', () => page.click('[data-pub="1"]'), '.qr-besar canvas');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, awal + '-a5-qr.png') });
  const [unduhQr] = await Promise.all([page.waitForEvent('download'), page.click('#qrUnduh')]);
  await unduhQr.saveAs(path.join(OUT, 'kartu-qr.png'));
  await page.keyboard.press('Escape');

  /* Bank soal: cari, toggle aktif, tambah soal */
  await ukur('buka Bank Soal', () => nav('soal'), '.soal-baris');
  await page.fill('#cariSoal', 'harness');
  await page.waitForTimeout(400);
  hasil['cari "harness" (tanpa server)'] = { baris: await page.locator('.soal-baris').count(), panggilan: await catatan() };
  await page.fill('#cariSoal', '');
  await page.waitForTimeout(300);
  await ukur('nonaktifkan 1 soal (optimistis + 1 panggilan)', () => page.locator('[data-aktif]').first().setChecked(false, { force: true }), '.soal-baris.nonaktif');
  await page.click('[data-aksi="tambah"]');
  await page.fill('#qKat', 'APD');
  await page.fill('#qTanya', 'Warna helm untuk tamu di area proyek umumnya?');
  await page.fill('#qOa', 'Hitam'); await page.fill('#qOb', 'Putih'); await page.fill('#qOc', 'Ungu'); await page.fill('#qOd', 'Merah muda');
  await page.click('[data-kunci="B"]');
  await page.fill('#qJelas', 'Tamu biasanya memakai helm putih atau sesuai ketentuan site.');
  await page.screenshot({ path: path.join(OUT, awal + '-a6-form-soal.png') });
  await ukur('simpan soal baru', () => page.click('#qSimpan'), '.toast.sukses');
  await page.screenshot({ path: path.join(OUT, awal + '-a7-soal.png') });

  /* Hasil: detail + ekspor */
  await ukur('buka Hasil', () => nav('hasil'), '[data-hasil]');
  await page.screenshot({ path: path.join(OUT, awal + '-a8-hasil.png'), fullPage: true });
  await page.locator('[data-hasil]').first().click();
  await page.waitForSelector('#dIsi .kv');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, awal + '-a9-detail.png') });
  await page.keyboard.press('Escape');
  const [xl] = await Promise.all([page.waitForEvent('download'), page.click('[data-ekspor="xlsx"]')]);
  await xl.saveAs(path.join(OUT, 'hasil.xlsx'));
  const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-ekspor="pdf"]')]);
  await pdf.saveAs(path.join(OUT, 'hasil.pdf'));

  await ukur('buka Pengaturan', () => nav('pengaturan'), '#formK');
  await page.screenshot({ path: path.join(OUT, awal + '-a10-pengaturan.png') });
  await ukur('buka Kelola Admin', () => nav('admin'), '.kartu-sesi');
  await page.click('[data-aksi="baru"]');
  await page.fill('#aNama', 'Rina HSE');
  await page.fill('#aEmail', 'rina@contoh.com');
  await page.click('#aSimpan');
  await page.waitForSelector('.sandi-tampil');
  await page.screenshot({ path: path.join(OUT, awal + '-a11-sandi-admin.png') });
  await page.click('.lembar [data-tutup]');
  await ukur('buka Log', () => nav('log'), '#badanLog tr');
  await page.screenshot({ path: path.join(OUT, awal + '-a12-log.png') });

  /* F5 dengan sesi aktif: tampil tanpa menunggu server */
  await catatan();
  const t5 = Date.now();
  await page.reload();
  await page.waitForSelector('#badanLog tr');
  hasil['F5 di halaman Log'] = { ms: Date.now() - t5, panggilanSebelumTampil: 'lihat di bawah' };
  await page.waitForTimeout(1500);
  hasil['F5 di halaman Log'].panggilan = await catatan();

  /* Tema gelap */
  await page.evaluate(() => { localStorage.setItem('qi_tema', 'gelap'); });
  await page.goto('http://localhost:8098/admin.html#/dashboard');
  await page.waitForSelector('#gTren svg');
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, awal + '-a13-gelap.png'), fullPage: true });
  const geser = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(JSON.stringify({ lebar: LEBAR, geserHorizontal: geser, hasil, galat }, null, 1));
  await b.close();
})();
