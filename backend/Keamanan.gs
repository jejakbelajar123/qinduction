/* Keamanan.gs — Kriptografi, hash sandi, token sesi HMAC tanpa penyimpanan, pencabutan sesi,
 * redaksi log, penyamaran NIK, dan validasi input. Rahasia hanya di Script Properties. */

/* String acak dari SHA-256 atas UUID (bukan Math.random) */
function acak_(n, huruf) {
  huruf = huruf || 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  var s = '';
  while (s.length < n) {
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid())
      .forEach(function (b) { if (s.length < n) s += huruf[(b & 0xff) % huruf.length]; });
  }
  return s;
}
function sandiAcak_(n) {
  var s = acak_(n || 12);
  return /\d/.test(s) && /[A-Za-z]/.test(s) ? s : sandiAcak_(n);
}
/* Hash iteratif HMAC-SHA256 + salt */
function hashPass_(pass, salt) {
  var h = String(pass);
  for (var i = 0; i < 300; i++) h = Utilities.base64Encode(Utilities.computeHmacSha256Signature(h + salt, salt));
  return h;
}
/* Perbandingan waktu-konstan */
function samaAman_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var r = 0;
  for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/* Sandi admin disimpan di Script Properties: PW_<id_admin> = salt$hash */
function simpanSandi_(idAdmin, sandi) {
  var salt = Utilities.getUuid();
  setProp_('PW_' + idAdmin, salt + '$' + hashPass_(sandi, salt));
}
function cekSandi_(idAdmin, sandi) {
  var v = prop_('PW_' + idAdmin);
  if (!v || v.indexOf('$') < 0) return false;
  var i = v.indexOf('$');
  return samaAman_(hashPass_(sandi, v.slice(0, i)), v.slice(i + 1));
}
function validasiSandiBaru_(s) {
  s = String(s || '');
  if (s.length < 8 || !/[A-Za-z]/.test(s) || !/\d/.test(s)) {
    throw galat_('VALIDATION', 'Sandi minimal 8 karakter dan memuat huruf serta angka.', { sandi: 'Minimal 8 karakter, huruf + angka' });
  }
}

/* ---------- Token sesi HMAC tanpa penyimpanan ---------- */
function secret_() {
  var s = prop_('SESSION_SECRET');
  if (!s) { s = acak_(64); setProp_('SESSION_SECRET', s); flushProp_(); }
  return s;
}
function hmac_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, secret_())).replace(/=+$/, '');
}
function signToken_(p) {
  var body = Utilities.base64EncodeWebSafe(JSON.stringify(p)).replace(/=+$/, '');
  return body + '.' + hmac_(body);
}
function buatToken_(admin) {
  var now = Date.now();
  return signToken_({ id: admin.id, e: admin.email, u: admin.username || '', r: admin.peran, n: admin.nama || '', i: now, x: now + BATAS.sesiJam * 3600e3 });
}
/* Kembalikan { id, e, r, n } atau null. Bila umur token > separuh masa berlaku, sesi.tokenBaru diisi (sliding). */
function verifikasiToken_(t, sesi) {
  try {
    var parts = String(t || '').split('.');
    if (parts.length !== 2 || !samaAman_(hmac_(parts[0]), parts[1])) return null;
    var b = parts[0];
    while (b.length % 4) b += '=';
    var p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(b)).getDataAsString());
    if (!p.x || p.x < Date.now()) return null;
    var rev = Number(CacheService.getScriptCache().get('rev_' + p.id) || prop_('REV_' + p.id) || 0);
    if (p.i < rev) return null;
    var u = { id: p.id, e: p.e, u: p.u || '', r: p.r, n: p.n || '' };
    if (sesi && Date.now() - p.i > BATAS.sesiJam * 3600e3 / 2) {
      sesi.tokenBaru = signToken_({ id: p.id, e: p.e, r: p.r, n: p.n, i: Date.now(), x: Date.now() + BATAS.sesiJam * 3600e3 });
    }
    return u;
  } catch (e) { return null; }
}
/* Cabut semua sesi milik satu admin (dipakai saat sandi diganti/admin dinonaktifkan) */
function cabutSesi_(idAdmin) {
  var t = String(Date.now() - 1);
  setProp_('REV_' + idAdmin, t);
  CacheService.getScriptCache().put('rev_' + idAdmin, t, 21600);
}
function rotasiSecretSesi() {
  PROPS.setProperty('SESSION_SECRET', acak_(64));
  Logger.log('✅ SESSION_SECRET dirotasi. Semua sesi admin aktif berakhir.');
}

/* Token sekali pakai untuk keperluan khusus (mis. verifikasi email). Tanda tangan diberi awalan jenis
 * sehingga tidak pernah tertukar dengan token sesi admin. */
function tokenKhusus_(jenis, p) {
  var body = Utilities.base64EncodeWebSafe(JSON.stringify(p)).replace(/=+$/, '');
  return body + '.' + hmac_(jenis + '|' + body);
}
function bacaTokenKhusus_(jenis, t) {
  try {
    var parts = String(t || '').split('.');
    if (parts.length !== 2 || !samaAman_(hmac_(jenis + '|' + parts[0]), parts[1])) return null;
    var b = parts[0];
    while (b.length % 4) b += '=';
    var p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(b)).getDataAsString());
    return p && p.x && p.x > Date.now() ? p : null;
  } catch (e) { return null; }
}
function samarkan_(v) { v = String(v || ''); return !v ? '' : v.length <= 8 ? '••••••' : v.slice(0, 4) + '••••••' + v.slice(-3); }

/* Kunci percobaan kuis: mencegah orang lain mengirim jawaban untuk percobaan milik peserta lain */
function kunciPercobaan_(idHasil) { return hmac_('kuis|' + idHasil).slice(0, 24); }

/* ---------- Redaksi & penyamaran ---------- */
var POLA_RAHASIA = /(token|password|passwd|sandi|secret|rahasia|credential|kredensial|api[_-]?key|apikey|hash|salt|authorization|otp|pin|kunci_percobaan|kunci_api)/i;
function redaksi_(o, depth) {
  depth = depth || 0;
  if (o === null || typeof o !== 'object' || depth > 4) return o;
  if (Array.isArray(o)) return o.map(function (x) { return redaksi_(x, depth + 1); });
  var out = {};
  Object.keys(o).forEach(function (k) { out[k] = POLA_RAHASIA.test(k) ? '[DISAMARKAN]' : redaksi_(o[k], depth + 1); });
  return out;
}
function samarkanNik_(nik) {
  nik = String(nik || '');
  return nik.length < 8 ? '••••' : nik.slice(0, 4) + '••••••••' + nik.slice(-4);
}
function nikUntuk_(ctx, nik) { return ctx.user && ctx.user.r === 'superadmin' ? String(nik || '') : samarkanNik_(nik); }

/* ---------- Validasi ---------- */
function validEmail_(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || '')); }
function escHtml_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
