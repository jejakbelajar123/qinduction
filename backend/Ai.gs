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
  if (ctx.user.r === 'superadmin') {
    o.samaran = samarkan_(k);
    try { var c = JSON.parse(prop_('GEMINI_CATATAN') || 'null'); if (c) o.catatan_terakhir = c; } catch (e) { }
  }
  return o;
}
/* Catatan percobaan terakhir disimpan agar tetap terlihat setelah halaman dimuat ulang (tanpa kunci API di dalamnya) */
function ingatCatatan_(hasil) {
  if (hasil && hasil.catatan) setProp_('GEMINI_CATATAN', JSON.stringify(Object.assign({ waktu: sekarangIso_(), tersimpan: !!hasil.tersimpan }, hasil.catatan)).slice(0, 8000));
  else delProp_('GEMINI_CATATAN');
  return hasil;
}

/* Bersihkan kunci tempelan: spasi/enter, tanda kutip, awalan "GEMINI_API_KEY=" atau "key=" */
function bersihkanKunci_(k) {
  k = String(k || '').replace(/[\s​-‍﻿]+/g, '');
  k = k.replace(/^(GEMINI_API_KEY|GOOGLE_API_KEY|API_KEY|key)[=:]/i, '').replace(/^["'`]+|["'`,;]+$/g, '');
  return k;
}

/* Panggil Gemini. Kunci format lama (AIza…) dan baru (AQ.…) dikirim lewat header x-goog-api-key;
 * bila ditolak sebagai jenis kredensial, diulang lewat parameter ?key= lalu cara yang berhasil diingat. */
function mintaGemini_(kunci, jalur, opsi) {
  opsi = opsi || {};
  var cara = prop_('GEMINI_CARA') === 'query' ? ['query', 'header'] : ['header', 'query'], r = null;
  for (var i = 0; i < cara.length; i++) {
    var url = GEMINI_URL + jalur, param = { method: opsi.method || 'get', muteHttpExceptions: true, headers: {} };
    if (opsi.payload) { param.contentType = 'application/json'; param.payload = opsi.payload; }
    if (cara[i] === 'header') param.headers['x-goog-api-key'] = kunci;
    else url += (url.indexOf('?') < 0 ? '?' : '&') + 'key=' + encodeURIComponent(kunci);
    try { r = UrlFetchApp.fetch(url, param); }
    catch (e) { return { code: 0, teks: '', jaringan: String(e.message || e) }; }
    var code = r.getResponseCode(), teks = r.getContentText();
    if ((code === 401 || code === 400) && i === 0 && /ACCESS_TOKEN_TYPE_UNSUPPORTED|UNAUTHENTICATED|invalid authentication credentials|Expected OAuth/i.test(teks)) continue;
    if (code < 400 && cara[i] !== (prop_('GEMINI_CARA') || 'header')) setProp_('GEMINI_CARA', cara[i]);
    return { code: code, teks: teks };
  }
  return { code: r ? r.getResponseCode() : 0, teks: r ? r.getContentText() : '' };
}

/* Terjemahkan jawaban galat Google menjadi catatan yang bisa ditindaklanjuti admin */
function catatanGemini_(res) {
  var t = String(res.teks || ''), j = {};
  try { j = (JSON.parse(t).error) || {}; } catch (e) { }
  var pesanGoogle = String(j.message || t || res.jaringan || '').slice(0, 300), status = String(j.status || ''), alasan = '';
  (j.details || []).forEach(function (d) { if (d.reason) alasan = d.reason; });
  var link = (/(https:\/\/console\.(developers|cloud)\.google\.com\/[^\s"]+)/.exec(t) || [])[1] || '';
  var c = { judul: '', penyebab: '', langkah: [], detail: (res.code ? 'HTTP ' + res.code + ' ' : '') + [status, alasan].filter(String).join(' / ') + (pesanGoogle ? ' — ' + pesanGoogle : '') };
  if (!res.code) {
    c.judul = 'Server Google tidak bisa dihubungi';
    c.penyebab = 'Koneksi dari Apps Script ke Gemini terputus atau izin "akses internet" skrip belum disetujui.';
    c.langkah = ['Coba simpan lagi dalam 1 menit.', 'Bila tetap gagal: buka editor Apps Script, jalankan setupAppEnvironment, lalu setujui semua izin.'];
  } else if (alasan === 'API_KEY_INVALID' || /API key not valid|API_KEY_INVALID/i.test(t)) {
    c.judul = 'Kunci API tidak dikenali Google';
    c.penyebab = 'Kunci salah salin (terpotong/ada karakter lebih), sudah dihapus, atau berasal dari proyek lain.';
    c.langkah = ['Buka aistudio.google.com/apikey, klik ikon salin di samping kunci (jangan blok manual).', 'Tempel lagi di sini lalu Simpan & uji kunci.', 'Bila masih gagal, klik Create API key untuk membuat kunci baru.'];
  } else if (alasan === 'SERVICE_DISABLED' || /has not been used in project|is disabled/i.test(t)) {
    c.judul = 'Generative Language API belum aktif di proyek kunci ini';
    c.penyebab = 'Kunci dibuat di proyek Google Cloud yang belum mengaktifkan Gemini API.';
    c.langkah = [link ? 'Buka tautan ini lalu klik Aktifkan/Enable: ' + link : 'Buka console.cloud.google.com → APIs & Services → Library → cari "Generative Language API" → Enable.', 'Tunggu 1–3 menit, lalu Simpan & uji kunci lagi.', 'Cara paling mudah: buat kunci baru langsung di aistudio.google.com/apikey (otomatis aktif).'];
  } else if (/API_KEY_HTTP_REFERRER_BLOCKED|API_KEY_IP_ADDRESS_BLOCKED|API_KEY_SERVICE_BLOCKED|referer|referrer|are blocked/i.test(t + alasan)) {
    c.judul = 'Kunci API dibatasi sehingga server Apps Script ditolak';
    c.penyebab = 'Kunci punya pembatasan (Website/HTTP referrer, alamat IP, atau API tertentu). Gemini dipanggil dari server Google Apps Script, bukan dari situs Anda.';
    c.langkah = ['Buka console.cloud.google.com → APIs & Services → Credentials → klik kunci tersebut.', 'Application restrictions: pilih None. API restrictions: izinkan "Generative Language API".', 'Simpan, tunggu ±5 menit, lalu uji lagi.'];
  } else if (/ACCESS_TOKEN_TYPE_UNSUPPORTED|UNAUTHENTICATED|invalid authentication credentials/i.test(t) || res.code === 401) {
    c.judul = 'Jenis kunci ditolak Gemini';
    c.penyebab = 'Kunci format baru (AQ.…) kadang belum diterima untuk proyek/akun tertentu.';
    c.langkah = ['Buat kunci baru di aistudio.google.com/apikey lalu coba lagi.', 'Atau buat kunci klasik (AIza…): console.cloud.google.com → APIs & Services → Credentials → Create credentials → API key, lalu batasi ke "Generative Language API".'];
  } else if (/location is not supported|FAILED_PRECONDITION/i.test(t)) {
    c.judul = 'Gemini menolak lokasi server';
    c.penyebab = 'Google menolak permintaan dari lokasi/akun ini (' + pesanGoogle.slice(0, 120) + ').';
    c.langkah = ['Pastikan akun Google AI Studio aktif dan sudah menyetujui ketentuan penggunaan di aistudio.google.com.', 'Coba lagi beberapa saat kemudian.'];
  } else if (res.code === 429) {
    c.judul = 'Kuota gratis Gemini sedang habis';
    c.penyebab = 'Terlalu banyak permintaan dalam waktu singkat atau kuota harian habis.';
    c.langkah = ['Kunci kemungkinan sudah benar; coba lagi beberapa menit lagi atau besok.', 'Cek kuota di aistudio.google.com → Usage.'];
  } else if (res.code === 403 || res.code === 404) {
    c.judul = 'Kunci tidak punya akses ke model Gemini';
    c.penyebab = 'Proyek kunci ini belum mendapat akses model yang tersedia, atau izin ditolak.';
    c.langkah = ['Buat kunci baru di aistudio.google.com/apikey (pilih proyek bawaan).', 'Lalu Simpan & uji kunci lagi.'];
  } else {
    c.judul = 'Gemini sedang bermasalah';
    c.penyebab = 'Server Google membalas galat ' + res.code + '.';
    c.langkah = ['Coba lagi dalam beberapa menit.'];
  }
  return c;
}

/* Simpan / hapus kunci. Kunci diuji dengan permintaan nyata ke Gemini (di luar lock).
 * Gagal tidak melempar galat: balasan membawa catatan penyebab & langkah perbaikan untuk ditampilkan di layar. */
function aiSimpan_(ctx, p) { return ingatCatatan_(aiSimpanInti_(ctx, p)); }
function aiSimpanInti_(ctx, p) {
  if (String(p.kunci_api || '').trim() === '__HAPUS__') {
    delProp_('GEMINI_API_KEY'); delProp_('GEMINI_MODEL'); delProp_('GEMINI_CARA'); delProp_('GEMINI_CATATAN');
    catatLog_(ctx, 'ubah_ai', 'Gemini', 'kunci dihapus');
    return { aktif: false, tersimpan: true };
  }
  var k = bersihkanKunci_(p.kunci_api);
  if (!k) throw galat_('VALIDATION', 'Kunci API belum diisi.', { kunci_api: 'Tempel kunci API dari Google AI Studio' });
  if (k.length < 20 || k.length > 400 || !/^[A-Za-z0-9._~+\/=\-]+$/.test(k)) {
    return { tersimpan: false, catatan: {
      judul: 'Teks yang ditempel bukan kunci API', penyebab: 'Kunci Gemini berupa satu baris tanpa spasi, diawali "AIza" (format lama) atau "AQ." (format baru). Yang ditempel ' + k.length + ' karakter' + (/[^A-Za-z0-9._~+\/=\-]/.test(k) ? ' dan memuat karakter yang tidak dikenal' : '') + '.',
      langkah: ['Buka aistudio.google.com/apikey.', 'Klik ikon salin di samping kunci, lalu tempel di sini.'], detail: ''
    } };
  }
  /* Uji 1: daftar model (kunci dikenal?) */
  var r = mintaGemini_(k, 'models?pageSize=100');
  if (r.code !== 200) return { tersimpan: false, catatan: catatanGemini_(r) };
  /* Uji 2: permintaan nyata kecil → memastikan ada model yang bisa dipakai, lalu model itu diingat */
  var tersedia = [];
  try { tersedia = (JSON.parse(r.teks).models || []).map(function (m) { return String(m.name || '').replace(/^models\//, ''); }); } catch (e) { }
  var calon = AI.model.concat(pilihModelFlash_(r.teks)).filter(function (m, i, a) { return m && a.indexOf(m) === i; }), pakai = '', galatTerakhir = null;
  for (var i = 0; i < calon.length && i < 5; i++) {
    var g = mintaGemini_(k, 'models/' + encodeURIComponent(calon[i]) + ':generateContent', {
      method: 'post', payload: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Balas satu kata: OK' }] }] })
    });
    if (g.code === 200) { pakai = calon[i]; break; }
    galatTerakhir = g;
    if (g.code === 429) break;
  }
  if (!pakai && galatTerakhir && galatTerakhir.code !== 429) return { tersimpan: false, catatan: catatanGemini_(galatTerakhir) };
  var simpan = function () {
    setProp_('GEMINI_API_KEY', k);
    if (pakai) setProp_('GEMINI_MODEL', pakai); else delProp_('GEMINI_MODEL');
    catatLog_(ctx, 'ubah_ai', 'Gemini', 'kunci diganti ' + samarkan_(k) + (pakai ? ' · model ' + pakai : ' · belum diuji (kuota)'));
  };
  simpan();
  var hasil = { aktif: true, tersimpan: true, samaran: samarkan_(k), model: pakai || '' , jumlah_model: tersedia.length };
  if (!pakai) hasil.catatan = catatanGemini_(galatTerakhir); // tersimpan, tetapi kuota habis saat diuji
  return hasil;
}

/* Model "flash" teks yang mendukung generateContent dari daftar models (cadangan bila nama model berubah) */
function pilihModelFlash_(teksDaftar) {
  try {
    var ms = (JSON.parse(teksDaftar).models || []).filter(function (m) {
      var n = String(m.name || '').replace(/^models\//, '');
      return /flash/.test(n) && !/(image|tts|audio|live|embedding|vision|exp|robotics|preview)/.test(n) && (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0;
    }).map(function (m) { return String(m.name).replace(/^models\//, ''); });
    ms.sort(function (a, b) { return (/lite/.test(b) ? 1 : 0) - (/lite/.test(a) ? 1 : 0) || b.localeCompare(a, 'en', { numeric: true }); });
    return ms.slice(0, 3);
  } catch (e) { return []; }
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
  var terakhir = null, sudahDaftar = false;
  for (var i = 0; i < daftar.length && i < 6; i++) {
    var r = mintaGemini_(kunci, 'models/' + encodeURIComponent(daftar[i]) + ':generateContent', { method: 'post', payload: badan });
    if (r.code === 200) {
      if (daftar[i] !== prop_('GEMINI_MODEL')) setProp_('GEMINI_MODEL', daftar[i]);
      return bacaJawabanGemini_(r.teks);
    }
    terakhir = r;
    var modelBermasalah = r.code === 404 || (r.code === 403 && !/API_KEY|SERVICE_DISABLED|referer|referrer/i.test(r.teks)) || r.code >= 500;
    if (!modelBermasalah) break;
    if (!sudahDaftar && i === daftar.length - 1) {
      sudahDaftar = true;
      var dl = mintaGemini_(kunci, 'models?pageSize=100');
      if (dl.code === 200) pilihModelFlash_(dl.teks).forEach(function (m) { if (daftar.indexOf(m) < 0) daftar.push(m); });
    }
  }
  var c = catatanGemini_(terakhir || { code: 0 }), e = galatAi_(c.judul + ': ' + c.detail);
  e.pesanUntukAdmin = c.judul + '. ' + (c.langkah[0] || '') + ' Pilihan diambil dari bank soal.';
  throw e;
}
function galatAi_(m) { var e = new Error(m); e.code = 'AI'; return e; }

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
