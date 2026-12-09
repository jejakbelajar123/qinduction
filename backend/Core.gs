/* Core.gs — Pintu masuk REST API (doGet/doPost), registry aksi, RBAC, batch & _sesudah.
 * Kontrak: POST text/plain { action, token, payload }
 *   → { ok, data, error:{code,message,fields}, ms, v, cached?, tokenBaru?, nq?, sesudah? } */

var _AKSI = null;
function aksiSemua_() {
  if (!_AKSI) {
    _AKSI = {};
    [aksiAuth_(), aksiPengaturan_(), aksiSoal_(), aksiSesi_(), aksiKuis_(), aksiHasil_(), aksiLaporan_(), aksiAdmin_(), aksiEmail_(), aksiMigrasi_(), aksiAi_(), aksiPatokan_()]
      .forEach(function (m) { Object.keys(m).forEach(function (k) { _AKSI[k] = m[k]; }); });
  }
  return _AKSI;
}

/* Aksi baca yang hasilnya di-cache 5 menit per pengguna (kunci memuat versi 'data') */
var CACHE_AKSI = {
  'auth.boot': 1, 'dash.data': 1, 'soal.list': 1, 'sesi.list': 1, 'hasil.list': 1,
  'konfig.get': 1, 'admin.list': 1, 'log.list': 1, 'kuis.info': 1
};

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.w) {
    try { return json_({ ok: true, data: hangatkan_(String(p.w).slice(0, 10)) }); }
    catch (err) { return json_({ ok: false, error: { code: err.code || 'SERVER', message: err.message } }); }
  }
  return json_({ ok: true, data: { app: APP_NAMA, versi: APP_VERSION, siap: !!prop_('SPREADSHEET_ID'), waktu: new Date().toISOString() } });
}

function doPost(e) {
  var t0 = Date.now(), req, res;
  try { req = JSON.parse(e.postData.contents); }
  catch (x) { return json_({ ok: false, error: { code: 'VALIDATION', message: 'Format permintaan tidak valid.' }, v: APP_VERSION }); }
  req.payload = req.payload || {};
  try {
    if (req.action === 'batch') {
      var calls = (req.payload.calls || []).slice(0, 10);
      res = {
        ok: true, data: calls.map(function (c) {
          var a = aksiSemua_()[c.action];
          if (!a || a.tulis) return { ok: false, error: { code: 'VALIDATION', message: 'Batch hanya untuk aksi baca.' } };
          return jalankan_({ action: c.action, token: req.token, payload: c.payload || {} });
        })
      };
    } else {
      var sesudah = req.payload._sesudah;
      if (sesudah) delete req.payload._sesudah;
      res = jalankan_(req);
      if (res.ok && sesudah) res.sesudah = bacaSesudah_(sesudah, res, req.token);
    }
  } catch (err) {
    console.error('doPost ' + req.action + ': ' + (err.stack || err.message));
    res = { ok: false, error: { code: 'SERVER', message: 'Terjadi kesalahan di server. Coba lagi.' } };
  }
  res.ms = Date.now() - t0;
  res.v = APP_VERSION;
  if (_NQ > 0) res.nq = _NQ;
  if (res.ms > 5000) console.warn('LAMBAT ' + req.action + ' ' + res.ms + ' ms');
  return json_(res);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function galat_(code, message, fields) {
  var e = new Error(message);
  e.code = code;
  if (fields) e.fields = fields;
  return e;
}

function jalankan_(req) {
  var a = aksiSemua_()[req.action], p = req.payload || {}, kunci = null, sesi = {};
  if (!a) return { ok: false, error: { code: 'VALIDATION', message: 'Aksi tidak dikenal: ' + req.action } };
  var segar = !!p._fresh;
  delete p._fresh;
  if (!a.tulis && CACHE_AKSI[req.action] && !segar) {
    var uid = 'publik';
    if (!a.publik) {
      var u = verifikasiToken_(req.token, sesi);
      if (!u) return { ok: false, error: { code: 'AUTH_REQUIRED', message: 'Sesi berakhir. Silakan masuk lagi.' } };
      uid = u.id + '_' + u.r;
    }
    kunci = 'r_' + versi_('data') + '_' + uid + '_' + req.action + '_' + hashPendek_(JSON.stringify(p));
    var hit = CacheX.get(kunci);
    if (hit) {
      hit.cached = true;
      if (sesi.tokenBaru) hit.tokenBaru = sesi.tokenBaru;
      return hit;
    }
  }
  var res = tangani_(req.action, a, req.token, p);
  if (kunci && res.ok) {
    var simpan = {};
    Object.keys(res).forEach(function (k) { if (k !== 'tokenBaru') simpan[k] = res[k]; });
    CacheX.put(kunci, simpan, 300);
  }
  if (adaTertunda_()) kunciDanFlush_();
  return res;
}

function tangani_(nama, a, token, p) {
  var sesi = {}, u = null;
  try {
    if (!a.publik) {
      u = verifikasiToken_(token, sesi);
      if (!u) return { ok: false, error: { code: 'AUTH_REQUIRED', message: 'Sesi berakhir. Silakan masuk lagi.' } };
      if (a.peran && a.peran.indexOf(u.r) < 0) throw galat_('FORBIDDEN', 'Anda tidak punya akses ke fitur ini.');
    }
    var ctx = { user: u, aksi: nama, sekarang: new Date() };
    var data;
    if (a.tulis && !a.kunciSendiri) data = kunci_(function () { return a.fn(ctx, p); });
    else data = a.fn(ctx, p);
    var res = { ok: true, data: data === undefined ? null : data };
    if (sesi.tokenBaru) res.tokenBaru = sesi.tokenBaru;
    return res;
  } catch (e) {
    var code = e.code || 'SERVER';
    if (code === 'SERVER') console.error(nama + ': ' + (e.stack || e.message));
    return { ok: false, error: { code: code, message: code === 'SERVER' ? 'Terjadi kesalahan di server: ' + e.message : e.message, fields: e.fields || null } };
  }
}

/* Tulis + baca dalam satu eksekusi: klien menyertakan daftar baca di payload._sesudah */
function bacaSesudah_(daftar, res, tokenAwal) {
  var token = res.tokenBaru || (res.data && res.data.token) || tokenAwal;
  return (daftar || []).slice(0, 6).map(function (c) {
    var a = aksiSemua_()[c[0]];
    if (!a || a.tulis) return { ok: false, error: { code: 'VALIDATION', message: '_sesudah hanya untuk aksi baca.' } };
    return jalankan_({ action: c[0], token: token, payload: c[1] || {} });
  });
}

/* ---------- Pembantu umum ---------- */
function teks_(v, maks) {
  var s = v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim();
  return maks ? s.slice(0, maks) : s;
}
function angka_(v, def) { var n = Number(v); return isFinite(n) ? n : (def === undefined ? 0 : def); }
function bool_(v) { return v === true || String(v).toUpperCase() === 'TRUE' || v === 1 || v === '1'; }
function tz_() { return Session.getScriptTimeZone() || 'Asia/Jakarta'; }
function fmt_(d, f) { return Utilities.formatDate(d, tz_(), f); }
function sekarangIso_() { return fmt_(new Date(), "yyyy-MM-dd'T'HH:mm:ss"); }
/* Kebalikan sekarangIso_: teks waktu (zona waktu skrip) → milidetik */
function msDariIso_(s) {
  s = String(s || '');
  if (!s) return 0;
  try {
    if (typeof Utilities.parseDate === 'function' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) return Utilities.parseDate(s, Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ss").getTime();
  } catch (e) { }
  var t = Date.parse(s);
  return isFinite(t) ? t : 0;
}
function uuid_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 16); }

function catatLog_(ctx, aksi, objek, detail) {
  LT.tambah('Log', {
    id: uuid_(), waktu: sekarangIso_(), email_admin: ctx.user ? ctx.user.e : 'publik',
    aksi: aksi, objek: objek || '', detail: typeof detail === 'string' ? detail : JSON.stringify(redaksi_(detail || {}))
  });
}
