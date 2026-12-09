/* Ai.gs — Asisten pembuat 3 pilihan jawaban salah (pengecoh) dengan Google Gemini.
 * Kunci API hanya di Script Properties (GEMINI_API_KEY), tidak pernah dikirim ke browser.
 * Bila kunci belum diatur / Gemini gagal, pengecoh diambil dari bank soal kategori yang sama. */

function aksiAi_() {
  return {
    'soal.opsiAI': { peran: SEMUA_ADMIN, fn: soalOpsiAI_ },
    'ai.status': { peran: SEMUA_ADMIN, fn: aiStatus_ },
    'ai.simpan': { peran: ['superadmin'], tulis: true, kunciSendiri: true, fn: aiSimpan_ }
  };
}

var GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/';

function aiStatus_(ctx) {
  var k = prop_('GEMINI_API_KEY'), o = { aktif: !!k, model: prop_('GEMINI_MODEL') || AI.model[0] };
  if (ctx.user.r === 'superadmin') o.samaran = samarkan_(k);
  return o;
}

/* Simpan / hapus kunci. Kunci diuji dulu ke Gemini (di luar lock) sebelum disimpan. */
function aiSimpan_(ctx, p) {
  var k = String(p.kunci_api || '').trim();
  if (k === '__HAPUS__') {
    delProp_('GEMINI_API_KEY'); delProp_('GEMINI_MODEL');
    catatLog_(ctx, 'ubah_ai', 'Gemini', 'kunci dihapus');
    return { aktif: false };
  }
  if (!/^[A-Za-z0-9_\-]{20,120}$/.test(k)) throw galat_('VALIDATION', 'Kunci API tidak valid.', { kunci_api: 'Tempel kunci API dari Google AI Studio (biasanya diawali AIza)' });
  var r = UrlFetchApp.fetch(GEMINI_URL + 'models?pageSize=50', { method: 'get', headers: { 'x-goog-api-key': k }, muteHttpExceptions: true });
  var code = r.getResponseCode();
  if (code === 400 || code === 401 || code === 403) throw galat_('VALIDATION', 'Kunci API ditolak Gemini. Periksa lagi kuncinya.', { kunci_api: 'Kunci ditolak Gemini (' + code + ')' });
  if (code !== 200) throw galat_('VALIDATION', 'Gemini belum bisa dihubungi (HTTP ' + code + '). Coba lagi sebentar.');
  setProp_('GEMINI_API_KEY', k);
  delProp_('GEMINI_MODEL');
  catatLog_(ctx, 'ubah_ai', 'Gemini', 'kunci diganti ' + samarkan_(k));
  return { aktif: true, samaran: samarkan_(k) };
}

function soalOpsiAI_(ctx, p) {
  var tanya = teks_(p.pertanyaan, 600), benar = teks_(p.jawaban, 300), kat = teks_(p.kategori, 60);
  var kes = KESULITAN.indexOf(String(p.kesulitan)) >= 0 ? String(p.kesulitan) : 'sedang';
  var g = {};
  if (tanya.length < 5) g.pertanyaan = 'Tulis pertanyaannya dulu';
  if (!benar) g.jawaban_benar = 'Tulis jawaban benarnya dulu';
  if (Object.keys(g).length) throw galat_('VALIDATION', 'Isi pertanyaan dan jawaban benar dulu.', g);
  var hindari = (p.hindari || []).slice(0, 9).map(function (x) { return teks_(x, 300); }).filter(String);

  /* Batas pemakaian per admin agar kuota tidak habis karena klik berulang */
  var c = CacheService.getScriptCache(), kc = 'ai_n_' + ctx.user.id, n = Number(c.get(kc) || 0);
  if (n >= AI.batasPerAdmin) throw galat_('LIMIT', 'Terlalu sering membuat pilihan otomatis. Tunggu beberapa menit.');
  c.put(kc, String(n + 1), 600);

  var kunci = prop_('GEMINI_API_KEY'), pesan = '';
  if (kunci) {
    try {
      var opsi = panggilGemini_(kunci, tanya, benar, kat, kes, hindari, teks_(p.gambar, 100));
      var bersih = saringOpsi_(opsi, benar, hindari);
      if (bersih.length >= 3) return { opsi: bersih.slice(0, 3), sumber: 'ai' };
      var tambahan = opsiDariBank_(kat, benar, bersih.concat(hindari), tanya).slice(0, 3 - bersih.length);
      return { opsi: bersih.concat(tambahan), sumber: 'ai', pesan: 'Sebagian pilihan diambil dari bank soal.' };
    } catch (e) {
      console.warn('Gemini: ' + e.message);
      pesan = e.pesanUntukAdmin || 'AI sedang tidak tersedia, pilihan diambil dari bank soal.';
    }
  } else {
    pesan = 'Asisten AI belum diatur (Pengaturan → Asisten AI). Pilihan diambil dari bank soal, mohon diperiksa.';
  }
  var dariBank = opsiDariBank_(kat, benar, hindari, tanya);
  if (dariBank.length < 3) throw galat_('VALIDATION', pesan + ' Bank soal belum cukup, isi pilihan salah secara manual.');
  return { opsi: dariBank.slice(0, 3), sumber: 'bank', pesan: pesan };
}

function teksPrompt_(tanya, benar, kat, kes, hindari, adaGambar) {
  var tingkat = { mudah: 'mudah: pengecoh cukup berbeda dari jawaban benar', sedang: 'sedang: pengecoh terdengar meyakinkan', sulit: 'sulit: pengecoh sangat mirip dan menjebak, namun tetap pasti salah' }[kes];
  return [
    'Kamu penyusun soal pilihan ganda K3 (Keselamatan dan Kesehatan Kerja) untuk induction pekerja di Indonesia.',
    'Buat TEPAT 3 pilihan jawaban SALAH (pengecoh) untuk soal di bawah.',
    'Aturan:',
    '- Masuk akal dan relevan dengan konteks K3 di tempat kerja, tetapi jelas salah bagi orang yang memahami materi.',
    '- Bentuk, gaya bahasa, dan panjang mirip jawaban benar.',
    '- Bukan sinonim, parafrase, atau sebagian dari jawaban benar; tidak boleh bisa diperdebatkan sebagai benar.',
    '- Jangan memakai "semua benar", "semua salah", "tidak ada jawaban", atau gabungan pilihan.',
    '- Bahasa Indonesia baku, tanpa huruf/nomor di depan, tanpa tanda kutip.',
    adaGambar ? '- Soal ini memakai gambar terlampir; sesuaikan pengecoh dengan isi gambar.' : '',
    '',
    'Kategori: ' + (kat || '-'),
    'Tingkat kesulitan: ' + tingkat,
    'Pertanyaan: ' + tanya,
    'Jawaban benar: ' + benar,
    hindari.length ? 'Jangan ulangi pilihan berikut: ' + hindari.join(' | ') : '',
    '',
    'Balas hanya JSON dengan bentuk {"opsi_salah": ["...", "...", "..."]}'
  ].filter(function (x) { return x !== ''; }).join('\n');
}

function panggilGemini_(kunci, tanya, benar, kat, kes, hindari, idGambar) {
  var parts = [{ text: teksPrompt_(tanya, benar, kat, kes, hindari, !!idGambar) }];
  if (idGambar && /^[\w-]{20,100}$/.test(idGambar)) {
    try {
      var blob = DriveApp.getFileById(idGambar).getBlob();
      if (blob.getBytes().length < 3500000) parts.push({ inlineData: { mimeType: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) } });
    } catch (e) { /* gambar tidak terbaca: lanjut tanpa gambar */ }
  }
  var badan = JSON.stringify({ contents: [{ role: 'user', parts: parts }], generationConfig: { responseMimeType: 'application/json' } });
  var daftar = [prop_('GEMINI_MODEL')].concat(AI.model).filter(function (m, i, a) { return m && a.indexOf(m) === i; });
  var terakhir = null;
  for (var i = 0; i < daftar.length + 1; i++) {
    var model = i < daftar.length ? daftar[i] : modelFlashTersedia_(kunci, daftar);
    if (!model) break;
    var r = UrlFetchApp.fetch(GEMINI_URL + 'models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': kunci }, payload: badan, muteHttpExceptions: true
    });
    var code = r.getResponseCode();
    if (code === 404) { terakhir = galatAi_('Model ' + model + ' tidak tersedia'); continue; }
    if (code === 400 || code === 401 || code === 403) {
      var e = galatAi_('HTTP ' + code + ' ' + r.getContentText().slice(0, 200));
      e.pesanUntukAdmin = /API key|API_KEY|permission|PERMISSION/i.test(r.getContentText()) ? 'Kunci API Gemini ditolak. Superadmin perlu memperbarui kunci di Pengaturan. Pilihan diambil dari bank soal.' : 'Gemini menolak permintaan ini. Pilihan diambil dari bank soal.';
      throw e;
    }
    if (code === 429) { var q = galatAi_('kuota'); q.pesanUntukAdmin = 'Kuota gratis Gemini sedang habis. Pilihan diambil dari bank soal; coba AI lagi nanti.'; throw q; }
    if (code !== 200) { terakhir = galatAi_('HTTP ' + code); continue; }
    if (model !== prop_('GEMINI_MODEL')) setProp_('GEMINI_MODEL', model);
    return bacaJawabanGemini_(r.getContentText());
  }
  throw terakhir || galatAi_('Tidak ada model Gemini yang bisa dipakai');
}
function galatAi_(m) { var e = new Error(m); e.code = 'AI'; return e; }

/* Cadangan bila nama model berubah: pilih model "flash" teks yang mendukung generateContent */
function modelFlashTersedia_(kunci, sudah) {
  try {
    var r = UrlFetchApp.fetch(GEMINI_URL + 'models?pageSize=100', { method: 'get', headers: { 'x-goog-api-key': kunci }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return '';
    var ms = (JSON.parse(r.getContentText()).models || []).filter(function (m) {
      var n = String(m.name || '').replace(/^models\//, '');
      return /flash/.test(n) && !/(image|tts|audio|live|embedding|vision|exp|robotics)/.test(n) && (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0 && sudah.indexOf(n) < 0;
    }).map(function (m) { return String(m.name).replace(/^models\//, ''); });
    ms.sort(function (a, b) { return (/lite/.test(b) ? 1 : 0) - (/lite/.test(a) ? 1 : 0) || b.localeCompare(a); });
    return ms[0] || '';
  } catch (e) { return ''; }
}

function bacaJawabanGemini_(teks) {
  var d = JSON.parse(teks), c = (d.candidates || [])[0];
  var isi = c && c.content && c.content.parts ? c.content.parts.map(function (x) { return x.text || ''; }).join('') : '';
  if (!isi) throw galatAi_('Jawaban Gemini kosong');
  isi = isi.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  var j;
  try { j = JSON.parse(isi); } catch (e) {
    var m = /\{[\s\S]*\}/.exec(isi);
    if (!m) throw galatAi_('Format jawaban Gemini tidak dikenali');
    j = JSON.parse(m[0]);
  }
  var arr = Array.isArray(j) ? j : (j.opsi_salah || j.pilihan_salah || j.options || []);
  return arr.map(function (x) { return teks_(typeof x === 'string' ? x : (x && (x.teks || x.text)) || '', 300); });
}

/* Buang yang kosong, sama dengan jawaban benar, ganda, atau berawalan huruf pilihan */
function saringOpsi_(opsi, benar, hindari) {
  var lihat = {}, b = benar.toLowerCase();
  (hindari || []).forEach(function (x) { lihat[String(x).toLowerCase()] = 1; });
  return (opsi || []).map(function (x) { return teks_(String(x).replace(/^\s*[A-Da-d1-4][.)]\s+/, '').replace(/^["'“]|["'”]$/g, ''), 300); })
    .filter(function (x) {
      var k = x.toLowerCase();
      if (!x || k === b || lihat[k] || /^(semua|tidak ada)\b.*(benar|salah|jawaban)/i.test(x)) return false;
      lihat[k] = 1;
      return true;
    });
}

/* Pengecoh dari bank soal: pilihan jawaban soal lain (kategori sama), diutamakan dari soal yang
 * kata-katanya mirip dengan pertanyaan ini dan panjangnya mirip jawaban benar */
function kataKunci_(t) {
  var buang = { yang: 1, dan: 1, atau: 1, di: 1, ke: 1, dari: 1, untuk: 1, pada: 1, adalah: 1, dengan: 1, ini: 1, itu: 1, saat: 1, harus: 1, apa: 1, bila: 1, jika: 1, sebuah: 1, dalam: 1, oleh: 1, tidak: 1, umumnya: 1, utama: 1 };
  var m = {};
  String(t || '').toLowerCase().replace(/[^a-z0-9à-ÿ\s]/g, ' ').split(/\s+/).forEach(function (w) { if (w.length > 2 && !buang[w]) m[w] = 1; });
  return m;
}
function opsiDariBank_(kat, benar, hindari, tanya) {
  var b = benar.toLowerCase(), lihat = {}, kandidat = [], kq = kataKunci_(tanya), awal = b.split(/\s+/)[0], adaAngka = /\d/.test(b);
  (hindari || []).forEach(function (x) { lihat[String(x).toLowerCase()] = 1; });
  lihat[b] = 1;
  var semua = DB.all('Soal'), sama = semua.filter(function (s) { return s.kategori === kat; });
  var mirip = function (s) { var k = kataKunci_(s.pertanyaan), n = 0; Object.keys(kq).forEach(function (w) { if (k[w]) n++; }); return n; };
  semua.forEach(function (s) {
    var skorSoal = mirip(s) * 3 + (s.kategori === kat ? 2 : 0);
    if (!skorSoal && sama.length >= 3 && s.kategori !== kat) return;
    ['opsi_a', 'opsi_b', 'opsi_c', 'opsi_d'].forEach(function (k) {
      var x = teks_(s[k], 300), kx = x.toLowerCase();
      if (!x || lihat[kx]) return;
      lihat[kx] = 1;
      var selisih = Math.abs(x.length - benar.length) / Math.max(4, benar.length);
      var bentuk = (kx.split(/\s+/)[0] === awal ? 2.5 : 0) + (adaAngka === /\d/.test(x) ? 1.5 : 0);
      kandidat.push({ x: x, skor: skorSoal + bentuk - Math.min(3, selisih * 2) + Math.random() * 0.8 });
    });
  });
  return kandidat.sort(function (a, c) { return c.skor - a.skor; }).slice(0, 3).map(function (k) { return k.x; });
}
