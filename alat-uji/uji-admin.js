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
  const RAMBU = fs.readFileSync(path.join(__dirname, 'contoh-rambu.png'));
  await page.route('https://drive.google.com/thumbnail*', (r) => r.fulfill({ contentType: 'image/png', body: RAMBU }));
  const catatan = async () => (await (await fetch('http://localhost:8099/_catatan')).json()).map((x) => x.aksi);
  await catatan();
  const ukur = async (label, aksi, tunggu) => {
    await catatan();
    const t = Date.now();
    await aksi();
    await page.waitForSelector(tunggu).catch(async (e) => { console.log('GAGAL', label, 'toast:', await page.evaluate(() => Array.from(document.querySelectorAll('.toast, .galat')).map((x) => x.textContent).filter(String).join(' | ')), 'galat:', galat, 'panggilan:', await catatan()); throw e; });
    const ms = Date.now() - t;
    await page.waitForTimeout(250);
    hasil[label] = { ms, panggilan: await catatan() };
  };
  const nav = async (id) => { if (HP && !(await page.isVisible('.nav-bawah a[data-nav="' + id + '"]'))) { await page.click('#navLainnya'); await page.click('.lembar a[data-nav="' + id + '"]'); } else await page.click((HP ? '.nav-bawah' : '.sisi') + ' a[data-nav="' + id + '"]'); };

  await page.goto('http://localhost:8098/admin.html');
  await page.waitForSelector('#formMasuk');
  await page.screenshot({ path: path.join(OUT, awal + '-a1-login.png') });
  await page.fill('#username', 'superadmin');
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
  await page.waitForTimeout(1500);   // tunggu render ulang Bank Soal setelah aksi optimistis selesai
  await page.fill('#qKat', 'APD');
  await page.fill('#qTanya', 'Warna helm untuk tamu di area proyek umumnya?');
  await page.screenshot({ path: path.join(OUT, awal + '-a6a-form-soal-kosong.png') });
  await page.setInputFiles('#qBerkas', { name: 'rambu.png', mimeType: 'image/png', buffer: RAMBU });
  await page.waitForSelector('.pratinjau-gambar:not(.sibuk) img', { timeout: 15000 });
  await page.fill('#qBenar', 'Putih');
  await page.locator('#qJelas').click();   // blur → pilihan salah dibuat otomatis
  await page.waitForFunction(() => ['#qSalah0', '#qSalah1', '#qSalah2'].every((x) => document.querySelector(x).value.trim()), null, { timeout: 15000 });
  hasil['pilihan salah otomatis'] = { opsi: await page.evaluate(() => [0, 1, 2].map((i) => document.querySelector('#qSalah' + i).value)), ket: await page.textContent('#qAiKet') };
  await page.fill('#qJelas', 'Tamu biasanya memakai helm putih atau sesuai ketentuan site.');
  await page.screenshot({ path: path.join(OUT, awal + '-a6-form-soal.png'), fullPage: true });
  await ukur('simpan soal baru', () => page.click('#qSimpan'), '.toast.sukses');
  await page.screenshot({ path: path.join(OUT, awal + '-a7-soal.png') });
  /* v1.2: kelola kategori — tambah, ganti nama, hapus */
  await page.waitForTimeout(1200);
  await page.click('[data-aksi="kategori"]');
  await page.fill('#katBaru', 'Ergonomi');
  await page.click('#katTambah');
  await page.waitForSelector('#daftarKat >> text=Ergonomi');
  await page.screenshot({ path: path.join(OUT, awal + '-a7b-kategori.png') });
  await page.click('[data-ganti="Ergonomi"]');
  await page.fill('#katNama', 'Ergonomi Kerja');
  await page.click('#katGantiOk');
  await page.waitForSelector('#daftarKat >> text=Ergonomi Kerja');
  await page.click('[data-hapus-kat="Ergonomi Kerja"]');
  await page.click('[data-jawab="1"]');
  await page.waitForFunction(() => !/Ergonomi Kerja/.test(document.querySelector('#daftarKat').textContent));
  const katApd = await page.locator('[data-hapus-kat]').first().getAttribute('data-hapus-kat');
  await page.click('[data-hapus-kat="' + katApd + '"]');
  await page.waitForSelector('#katHapusOk');
  await page.screenshot({ path: path.join(OUT, awal + '-a7c-hapus-kategori.png') });
  hasil['hapus kategori berisi soal → pilihan'] = (await page.textContent('.pilih-hapus')).replace(/\s+/g, ' ').slice(0, 120);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  /* v1.4: patokan soal — superadmin mengembalikan bank soal yang diubah-ubah */
  await page.click('[data-aksi="patokan"]');
  await page.waitForSelector('#isiPatokan .kotak-pesan');
  hasil['patokan: status'] = (await page.textContent('#isiPatokan')).replace(/\s+/g, ' ').slice(0, 200);
  await page.screenshot({ path: path.join(OUT, awal + '-a7d-patokan.png') });
  await page.click('#pPulihkan');
  await page.click('[data-jawab="1"]');
  await page.waitForSelector('#isiPatokan .kotak-pesan.ok');
  hasil['patokan: setelah dikembalikan'] = (await page.textContent('#isiPatokan .kotak-pesan')).trim();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.waitForTimeout(400);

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
  await page.waitForSelector('#aiStatus .kotak-pesan');
  await page.locator('#panelAi').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, awal + '-a10-pengaturan.png') });
  await page.fill('#aiKunci', 'bukan-kunci');
  await page.click('#aiSimpan');
  await page.waitForSelector('.catatan-ai.gagal');
  hasil['kunci AI tidak valid → catatan'] = (await page.textContent('.catatan-ai')).replace(/\s+/g, ' ').slice(0, 160);
  await page.screenshot({ path: path.join(OUT, awal + '-ai-catatan.png'), fullPage: false });
  await ukur('buka Kelola Admin', () => nav('admin'), '.kartu-sesi');
  await page.click('[data-aksi="baru"]');
  await page.fill('#aNama', 'Rina HSE');
  await page.fill('#aUser', 'rina.hse');
  await page.fill('#aEmail', 'rina@contoh.com');
  await page.click('#aSimpan');
  await page.waitForSelector('.sandi-tampil');
  await page.screenshot({ path: path.join(OUT, awal + '-a11-sandi-admin.png') });
  await page.click('.lembar [data-tutup]');
  /* Ganti username admin: tautan konfirmasi dikirim ke email admin */
  await page.waitForTimeout(1500);
  await page.locator('.kartu-sesi', { hasText: 'Rina HSE' }).locator('[data-aksi="username"]').click();
  await page.fill('#uBaru', 'rina.k3');
  await page.click('#tUsername');
  await page.waitForSelector('#usernameTertunda .kotak-pesan');
  await page.screenshot({ path: path.join(OUT, awal + '-a11b-ganti-username.png') });
  await page.click('.lembar [data-tutup]');
  await page.waitForSelector('.chip.kuning');
  const surat = (await (await fetch('http://localhost:8099/_email')).json()).filter((m) => m.to === 'rina@contoh.com' && /username/i.test(m.subject)).pop();
  const tautan = /href="([^"]+)"/.exec(surat.html)[1].replace(/&amp;/g, '&');
  hasil['tautan konfirmasi'] = tautan.slice(0, 60) + '…';
  const ctx2 = await b.newContext({ viewport: { width: 420, height: 860 } });
  const hal2 = await ctx2.newPage();   // perangkat lain (belum masuk), seperti membuka tautan dari HP
  await hal2.route('**/js/config.js*', (r) => r.fulfill({ contentType: 'application/javascript', body: "window.CONFIG={GAS_API_URL:'http://localhost:8099/exec'};" }));
  await hal2.goto(tautan);
  await hal2.waitForSelector('.kotak-pesan.ok');
  hasil['konfirmasi username'] = { pesan: await hal2.textContent('.kotak-pesan.ok'), usernameTerisi: await hal2.inputValue('#username'), hashBersih: !/verifikasi/.test(hal2.url()) };
  await hal2.screenshot({ path: path.join(OUT, awal + '-a11c-username-terkonfirmasi.png') });
  await ctx2.close();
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
