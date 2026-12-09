/* Db.gs — Mesin data: Script Properties sekali baca, CacheX (nilai besar dipecah), versi cache,
 * tabel di memori + unit-of-work (flush sekali per eksekusi), tabel log per baris, dan lock pendek. */

/* ---------- Script Properties: baca sekali, tulis sekali ---------- */
var PROPS = PropertiesService.getScriptProperties();
var _PROP = null, _PROP_UBAH = {}, _PROP_HAPUS = {};
function prop_(k, def) {
  if (!_PROP) _PROP = PROPS.getProperties();
  var v = _PROP[k];
  return v === undefined || v === null || v === '' ? (def === undefined ? '' : def) : v;
}
function setProp_(k, v) { if (!_PROP) _PROP = PROPS.getProperties(); _PROP[k] = String(v); _PROP_UBAH[k] = String(v); delete _PROP_HAPUS[k]; }
function delProp_(k) { if (!_PROP) _PROP = PROPS.getProperties(); delete _PROP[k]; delete _PROP_UBAH[k]; _PROP_HAPUS[k] = 1; }
function flushProp_() {
  if (Object.keys(_PROP_UBAH).length) { PROPS.setProperties(_PROP_UBAH); _PROP_UBAH = {}; }
  Object.keys(_PROP_HAPUS).forEach(function (k) { PROPS.deleteProperty(k); });
  _PROP_HAPUS = {};
}

/* ---------- CacheX: nilai > 90 KB dipecah; kepala ditulis terakhir ---------- */
var CacheX = {
  SZ: 90000,
  c: function () { return CacheService.getScriptCache(); },
  get: function (key) {
    try {
      var c = this.c(), head = c.get(key);
      if (head == null) return null;
      if (head.indexOf('__chunks:') !== 0) return JSON.parse(head);
      var n = +head.slice(9), keys = [];
      for (var i = 0; i < n; i++) keys.push(key + '#' + i);
      var parts = c.getAll(keys), s = '';
      for (var j = 0; j < n; j++) { if (parts[keys[j]] == null) return null; s += parts[keys[j]]; }
      return JSON.parse(s);
    } catch (e) { return null; }
  },
  put: function (key, val, ttl) {
    try {
      var s = JSON.stringify(val), c = this.c();
      if (s.length <= this.SZ) { c.put(key, s, ttl); return true; }
      var n = Math.ceil(s.length / this.SZ);
      if (n > 30) return false; // > ±2,7 MB: tidak di-cache, dibaca langsung dari Sheets
      var m = {};
      for (var i = 0; i < n; i++) m[key + '#' + i] = s.substr(i * this.SZ, this.SZ);
      c.putAll(m, ttl);
      c.put(key, '__chunks:' + n, ttl);
      return true;
    } catch (e) { return false; }
  }
};

/* ---------- Versi cache per lingkup ('tab_<nama>', 'data', 'skema') ----------
 * Pembaca tidak pernah menulis versi (nilai hilang = '0'); hanya penulis yang menaikkan versi. */
var _VERS = null;
function versi_(lingkup) {
  if (!_VERS) {
    var kunci = Object.keys(TAB).map(function (t) { return 'v_tab_' + t; }).concat(['v_data', 'v_skema']);
    var raw = CacheService.getScriptCache().getAll(kunci) || {};
    _VERS = {};
    Object.keys(raw).forEach(function (k) { _VERS[k.slice(2)] = raw[k]; });
  }
  return _VERS[lingkup] || '0';
}
function naikkanVersi_(daftar) {
  versi_('data');
  var m = {};
  daftar.forEach(function (s) { var v = Utilities.getUuid().slice(0, 8); _VERS[s] = v; m['v_' + s] = v; });
  CacheService.getScriptCache().putAll(m, 21600);
}
function hashPendek_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s)).slice(0, 16);
}

/* ---------- Spreadsheet & tabel ---------- */
var _SS = null, _DB = {}, _PEND = {}, _PEND_LOG = {}, _HEAD = {}, _NQ = 0;
function ss_() {
  if (!_SS) {
    var id = prop_('SPREADSHEET_ID');
    if (!id) throw galat_('SETUP', 'Aplikasi belum di-setup. Jalankan setupAppEnvironment() di editor Apps Script.');
    _SS = SpreadsheetApp.openById(id);
  }
  return _SS;
}
function sheet_(t) {
  var sh = ss_().getSheetByName(t);
  if (!sh) throw galat_('SETUP', 'Tab "' + t + '" tidak ada. Jalankan setupAppEnvironment() atau migrasiSkema().');
  return sh;
}
function keString_(v) {
  if (v instanceof Date) {
    var jam = fmt_(v, 'HH:mm');
    return v.getFullYear() < 1901 ? jam : fmt_(v, jam === '00:00' ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm:ss");
  }
  return v;
}
/* Header tab, di-cache per versi skema (berubah hanya saat setup/migrasi) */
function headTab_(t) {
  if (_DB[t]) return _DB[t].head;
  if (_HEAD[t]) return _HEAD[t];
  var key = 'h_' + t + '_' + versi_('skema'), hit = CacheX.get(key);
  if (!hit) {
    var sh = sheet_(t);
    hit = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
    CacheX.put(key, hit, 21600);
  }
  _HEAD[t] = hit;
  return hit;
}
function muatTabel_(t) {
  if (_DB[t]) return _DB[t];
  var key = 't_' + t + '_' + versi_('tab_' + t), hit = CacheX.get(key);
  if (hit) { _DB[t] = { head: hit.head, rows: hit.rows, n0: hit.rows.length, idx: null }; return _DB[t]; }
  var sh = sheet_(t), last = sh.getLastRow(), lastCol = Math.max(1, sh.getLastColumn());
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  var vals = last > 1 ? sh.getRange(2, 1, last - 1, head.length).getValues() : [];
  var rows = vals.map(function (r) {
    var o = {}, kosong = true;
    head.forEach(function (h, j) { if (h) { o[h] = keString_(r[j]); if (o[h] !== '') kosong = false; } });
    if (kosong) o.__kosong = true; // baris kosong tetap disimpan agar indeks = nomor baris
    return o;
  });
  _DB[t] = { head: head, rows: rows, n0: rows.length, idx: null };
  CacheX.put(key, { head: head, rows: rows }, 3600);
  return _DB[t];
}
function indeks_(t) {
  var d = muatTabel_(t);
  if (!d.idx || d.idxN !== d.rows.length) {
    var k0 = d.head[0];
    d.idx = {};
    d.rows.forEach(function (r, i) { if (!r.__kosong && r[k0] !== '') d.idx[String(r[k0])] = i; });
    d.idxN = d.rows.length;
  }
  return d.idx;
}
/* Nilai sel aman: anti formula injection, objek → JSON */
function sel_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') v = JSON.stringify(v);
  if (typeof v === 'string' && /^[=+\-@]/.test(v) && !/^-?\d/.test(v)) v = "'" + v;
  return v;
}

/* Tabel memori */
var DB = {
  all: function (t) { return muatTabel_(t).rows.filter(function (r) { return !r.__kosong; }); },
  get: function (t, id) { var i = indeks_(t)[String(id)]; return i === undefined ? null : muatTabel_(t).rows[i]; },
  insert: function (t, rows) {
    var d = muatTabel_(t), p = _PEND[t] = _PEND[t] || { tambah: [], ubah: {}, tulisUlang: false };
    rows.forEach(function (r) { d.rows.push(r); if (!p.tulisUlang) p.tambah.push(r); });
  },
  update: function (t, id, patch) {
    var d = muatTabel_(t), i = indeks_(t)[String(id)];
    if (i === undefined) throw galat_('NOT_FOUND', 'Data ' + id + ' tidak ditemukan di ' + t + '.');
    Object.keys(patch).forEach(function (k) { d.rows[i][k] = patch[k]; });
    var p = _PEND[t] = _PEND[t] || { tambah: [], ubah: {}, tulisUlang: false };
    if (i < d.n0) p.ubah[i] = 1;
    return d.rows[i];
  },
  /* Hapus = tulis ulang seluruh tab dalam 1 setValues (hanya untuk tabel memori kecil) */
  remove: function (t, ids) {
    var d = muatTabel_(t), k0 = d.head[0], buang = {};
    ids.forEach(function (id) { buang[String(id)] = 1; });
    var sebelum = d.rows.length;
    d.rows = d.rows.filter(function (r) { return !r.__kosong && !buang[String(r[k0])]; });
    d.idx = null;
    var p = _PEND[t] = _PEND[t] || { tambah: [], ubah: {}, tulisUlang: false };
    p.tulisUlang = true; p.barisLama = Math.max(p.barisLama || 0, sebelum);
    return sebelum - d.rows.length;
  }
};

/* Tabel log: tambah & ubah per baris tanpa memuat seluruh tab */
var LT = {
  tambah: function (t, obj) { var p = _PEND_LOG[t] = _PEND_LOG[t] || { tambah: [], ubah: {} }; p.tambah.push(obj); },
  baris: function (t, id) {
    var sh = sheet_(t), last = sh.getLastRow();
    if (last < 2) return -1;
    var c = sh.getRange(2, 1, last - 1, 1).createTextFinder(String(id)).matchEntireCell(true).findNext();
    return c ? c.getRow() : -1;
  },
  ambil: function (t, id) {
    var r = this.baris(t, id);
    if (r < 0) return null;
    var h = headTab_(t), v = sheet_(t).getRange(r, 1, 1, h.length).getValues()[0], o = { __baris: r };
    h.forEach(function (k, i) { if (k) o[k] = keString_(v[i]); });
    return o;
  },
  ubah: function (t, obj) { var p = _PEND_LOG[t] = _PEND_LOG[t] || { tambah: [], ubah: {} }; p.ubah[obj.__baris] = obj; },
  /* Cari baris berdasarkan nilai persis di satu kolom (mis. status 'Antri'), maks n baris */
  cari: function (t, kolom, nilai, n) {
    var sh = sheet_(t), last = sh.getLastRow(), h = headTab_(t), ci = h.indexOf(kolom);
    if (last < 2 || ci < 0) return [];
    var sel = sh.getRange(2, ci + 1, last - 1, 1).createTextFinder(String(nilai)).matchEntireCell(true).findAll() || [];
    return sel.slice(0, n || 50).map(function (c) {
      var r = c.getRow(), v = sh.getRange(r, 1, 1, h.length).getValues()[0], o = { __baris: r };
      h.forEach(function (k, i) { if (k) o[k] = keString_(v[i]); });
      return o;
    });
  }
};

function adaTertunda_() {
  return Object.keys(_PEND).length || Object.keys(_PEND_LOG).length || Object.keys(_PROP_UBAH).length || Object.keys(_PROP_HAPUS).length;
}

/* Flush: tulis blok bersebelahan sekali, naikkan versi, write-through tabel memori ke cache */
function flush_() {
  var ubahTab = [];
  Object.keys(_PEND).forEach(function (t) {
    var p = _PEND[t], d = _DB[t], sh = sheet_(t), head = d.head;
    var baris = function (r) { return head.map(function (c) { return c ? sel_(r[c]) : ''; }); };
    if (p.tulisUlang) {
      var lama = Math.max(p.barisLama || 0, d.n0);
      if (lama > 0) sh.getRange(2, 1, lama, head.length).clearContent();
      if (d.rows.length) {
        if (d.rows.length + 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), d.rows.length + 1 - sh.getMaxRows() + 200);
        sh.getRange(2, 1, d.rows.length, head.length).setValues(d.rows.map(baris));
      }
      d.n0 = d.rows.length;
    } else {
      var idx = Object.keys(p.ubah).map(Number).sort(function (a, b) { return a - b; }), i = 0;
      while (i < idx.length) {
        var a = idx[i], b = a;
        while (i + 1 < idx.length && idx[i + 1] - b <= 1) { i++; b = idx[i]; }
        sh.getRange(a + 2, 1, b - a + 1, head.length).setValues(d.rows.slice(a, b + 1).map(baris));
        i++;
      }
      if (p.tambah.length) {
        var mulai = d.n0 + 2, perlu = mulai + p.tambah.length - 1, maks = sh.getMaxRows();
        if (perlu > maks) sh.insertRowsAfter(maks, perlu - maks + 500);
        sh.getRange(mulai, 1, p.tambah.length, head.length).setValues(p.tambah.map(baris));
        d.n0 = d.rows.length;
      }
    }
    ubahTab.push(t);
  });
  var ubahLog = [];
  Object.keys(_PEND_LOG).forEach(function (t) {
    var p = _PEND_LOG[t], sh = sheet_(t), h = headTab_(t);
    var baris = function (r) { return h.map(function (c) { return c ? sel_(r[c]) : ''; }); };
    Object.keys(p.ubah).forEach(function (r) { sh.getRange(+r, 1, 1, h.length).setValues([baris(p.ubah[r])]); });
    if (p.tambah.length) {
      if (TAB_CEPAT[t] && p.tambah.length <= 50) {
        /* Tab yang juga ditulis peserta tanpa lock: tambah baris dengan appendRow (atomik), jangan menebak nomor baris */
        p.tambah.forEach(function (r) { sh.appendRow(baris(r)); });
      } else {
        var mulai = sh.getLastRow() + 1, perlu = mulai + p.tambah.length - 1, maks = sh.getMaxRows();
        if (perlu > maks) sh.insertRowsAfter(maks, perlu - maks + 500);
        sh.getRange(mulai, 1, p.tambah.length, h.length).setValues(p.tambah.map(baris));
      }
    }
    delete _DB[t];
    ubahLog.push(t);
  });
  if (ubahTab.length || ubahLog.length) {
    naikkanVersi_(ubahTab.concat(ubahLog).map(function (t) { return 'tab_' + t; }).concat(['data']));
    ubahTab.forEach(function (t) {
      var d = _DB[t];
      CacheX.put('t_' + t + '_' + versi_('tab_' + t), { head: d.head, rows: d.rows }, 3600);
    });
  }
  _PEND = {};
  _PEND_LOG = {};
  flushProp_();
}

/* ---------- Jalur cepat peserta (tanpa lock) ----------
 * Ratusan peserta bisa mulai/kirim bersamaan. Mereka hanya MENAMBAH baris (appendRow, atomik di Sheets)
 * atau mengubah baris milik percobaannya sendiri, sehingga tidak perlu antre lock skrip. */
var TAB_CEPAT = { Hasil: 1, HasilDetail: 1, AntreanEmail: 1 };
function tambahLangsung_(t, obj) {
  var h = headTab_(t);
  sheet_(t).appendRow(h.map(function (c) { return c ? sel_(obj[c]) : ''; }));
}
function ubahLangsung_(t, obj) {
  var h = headTab_(t);
  sheet_(t).getRange(obj.__baris, 1, 1, h.length).setValues([h.map(function (c) { return c ? sel_(obj[c]) : ''; })]);
}
function tandaiBerubah_(tabs) {
  try { naikkanVersi_(tabs.map(function (t) { return 'tab_' + t; }).concat(['data'])); } catch (e) { }
}

/* Lock pendek hanya untuk tulis. Gagal = tidak ada yang tertulis. */
function kunci_(fn, tungguMs) {
  var l = LockService.getScriptLock();
  if (!l.tryLock(tungguMs || 20000)) throw galat_('SERVER_BUSY', 'Server sedang sibuk. Mencoba ulang otomatis…');
  try {
    _DB = {}; _VERS = null;
    var r = fn();
    flush_();
    return r;
  } catch (e) {
    _PEND = {}; _PEND_LOG = {}; _DB = {}; _PROP_UBAH = {}; _PROP_HAPUS = {}; _PROP = null;
    throw e;
  } finally {
    l.releaseLock();
  }
}
function kunciDanFlush_() {
  var l = LockService.getScriptLock();
  if (!l.tryLock(15000)) return;
  try { flush_(); } finally { l.releaseLock(); }
}

/* Jalankan manual setelah mengedit langsung di Google Sheets agar perubahan langsung terlihat */
function bersihkanCache() {
  var m = {};
  Object.keys(TAB).forEach(function (t) { m['v_tab_' + t] = Utilities.getUuid().slice(0, 8); });
  m.v_data = Utilities.getUuid().slice(0, 8);
  m.v_skema = Utilities.getUuid().slice(0, 8);
  CacheService.getScriptCache().putAll(m, 21600);
  _VERS = null; _DB = {}; _HEAD = {};
  Logger.log('✅ Cache dibersihkan. Perubahan langsung di Sheets kini terlihat di aplikasi.');
}
