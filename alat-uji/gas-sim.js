/* gas-sim.js — Simulator Google Apps Script untuk uji backend QInduction di Node.
 * Menjalankan semua berkas *.gs apa adanya di vm, satu konteks baru per eksekusi (seperti GAS),
 * dengan tiruan SpreadsheetApp / CacheService (batas 100 KB) / PropertiesService / LockService /
 * Utilities / MailApp / ScriptApp yang MENGHITUNG getValues & setValues. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

function createGas(opts) {
  opts = opts || {};
  const backend = opts.backend || path.join(__dirname, '..', 'backend');
  const files = fs.readdirSync(backend).filter((f) => f.endsWith('.gs')).sort();
  const source = files.map((f) => '/* ==== ' + f + ' ==== */\n' + fs.readFileSync(path.join(backend, f), 'utf8')).join('\n');
  const script = new vm.Script(source, { filename: 'backend.gs' });
  const stat = { baca: 0, tulis: 0, eksekusi: 0, email: [], lockHeld: false };
  const TZ = 'Asia/Jakarta';

  /* ---------- Sheets ---------- */
  let ssSeq = 0;
  const spreadsheets = {};
  function isEmpty(v) { return v === '' || v === null || v === undefined; }
  function coerce(v, teks) {
    if (typeof v === 'string' && v.startsWith("'")) return v.slice(1);
    if (teks) return v === null || v === undefined ? '' : (typeof v === 'string' ? v : String(v));
    if (typeof v !== 'string') return v;
    if (v === 'TRUE') return true;
    if (v === 'FALSE') return false;
    if (/^-?\d+(\.\d+)?$/.test(v) && v.length < 15) return Number(v);
    let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(v);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    m = /^(\d{2}):(\d{2})(:(\d{2}))?$/.exec(v);
    if (m) return new Date(1899, 11, 30, +m[1], +m[2], +(m[4] || 0));
    return v;
  }
  function makeSheet(ss, name) {
    const sh = { name, data: [], maxRows: 1000, maxCols: 26, fmt: {}, frozen: 0 };
    const api = {
      _sh: sh,
      getName: () => sh.name,
      getParent: () => ss.api,
      getLastRow: () => { for (let r = sh.data.length - 1; r >= 0; r--) if ((sh.data[r] || []).some((v) => !isEmpty(v))) return r + 1; return 0; },
      getLastColumn: () => { let m = 0; sh.data.forEach((row) => { for (let c = (row || []).length - 1; c >= 0; c--) if (!isEmpty(row[c])) { m = Math.max(m, c + 1); break; } }); return m; },
      getMaxRows: () => sh.maxRows,
      getMaxColumns: () => sh.maxCols,
      insertRowsAfter: (after, n) => { sh.maxRows += n; return api; },
      insertColumnsAfter: (after, n) => { sh.maxCols += n; return api; },
      setFrozenRows: (n) => { sh.frozen = n; return api; },
      clearContents: () => { sh.data = []; return api; },
      hideSheet: () => { sh.hidden = true; return api; },
      getDataRange: () => api.getRange(1, 1, Math.max(1, api.getLastRow()), Math.max(1, api.getLastColumn())),
      getRange: (r, c, nr, nc) => makeRange(sh, r, c, nr || 1, nc || 1),
      appendRow: (vals) => { stat.tulis++; stat.append = (stat.append || 0) + 1; const r = api.getLastRow() + 1; makeRange(sh, r, 1, 1, vals.length).setValues([vals]); stat.tulis--; return api; }
    };
    return api;
  }
  function makeRange(sh, r, c, nr, nc) {
    if (r < 1 || c < 1 || nr < 1 || nc < 1) throw new Error('Rentang tidak valid ' + [r, c, nr, nc]);
    const rg = {
      getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc,
      getValues: () => {
        stat.baca++;
        const out = [];
        for (let i = 0; i < nr; i++) {
          const row = sh.data[r - 1 + i] || [];
          const o = [];
          for (let j = 0; j < nc; j++) { const v = row[c - 1 + j]; o.push(isEmpty(v) ? '' : v instanceof Date ? new Date(v.getTime()) : v); }
          out.push(o);
        }
        return out;
      },
      setValues: (vals) => {
        stat.tulis++;
        if (vals.length !== nr || vals.some((x) => x.length !== nc)) throw new Error('Ukuran data tidak cocok dengan rentang: data ' + vals.length + 'x' + (vals[0] || []).length + ', rentang ' + nr + 'x' + nc);
        if (r - 1 + nr > sh.maxRows) throw new Error('Melebihi jumlah baris sheet ' + sh.name + ' (' + (r - 1 + nr) + ' > ' + sh.maxRows + ')');
        for (let i = 0; i < nr; i++) {
          sh.data[r - 1 + i] = sh.data[r - 1 + i] || [];
          for (let j = 0; j < nc; j++) {
            const v = vals[i][j];
            if (typeof v === 'string' && v.length > 50000) throw new Error('Sel melebihi 50.000 karakter');
            sh.data[r - 1 + i][c - 1 + j] = coerce(v, sh.fmt[c + j] === '@');
          }
        }
        return rg;
      },
      setValue: (v) => rg.setValues([[v]]),
      clearContent: () => { for (let i = 0; i < nr; i++) { const row = sh.data[r - 1 + i]; if (row) for (let j = 0; j < nc; j++) row[c - 1 + j] = ''; } return rg; },
      setNumberFormat: (f) => { for (let j = 0; j < nc; j++) sh.fmt[c + j] = f; return rg; },
      setFontWeight: () => rg, setBackground: () => rg,
      createTextFinder: (text) => {
        let entire = false;
        const tf = {
          matchEntireCell: (b) => { entire = b; return tf; },
          findAll: () => {
            stat.baca++;
            const res = [];
            for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) {
              const v = (sh.data[r - 1 + i] || [])[c - 1 + j];
              const s = isEmpty(v) ? '' : String(v);
              if (entire ? s === text : s.indexOf(text) >= 0) res.push(makeRange(sh, r + i, c + j, 1, 1));
            }
            return res;
          },
          findNext: () => { const a = tf.findAll(); return a.length ? a[0] : null; }
        };
        return tf;
      }
    };
    return rg;
  }
  function makeSpreadsheet(name) {
    const id = 'SS' + (++ssSeq) + crypto.randomBytes(12).toString('hex');
    const ss = { id, name, sheets: [] };
    ss.api = {
      getId: () => id, getName: () => ss.name, getUrl: () => 'https://docs.google.com/spreadsheets/d/' + id + '/edit',
      getSheets: () => ss.sheets.slice(),
      getActiveSheet: () => ss.sheets[0],
      getSheetByName: (n) => ss.sheets.find((s) => s.getName() === n) || null,
      insertSheet: (n) => { if (ss.api.getSheetByName(n)) throw new Error('Sheet sudah ada'); const s = makeSheet(ss, n); ss.sheets.push(s); return s; },
      deleteSheet: (s) => { ss.sheets = ss.sheets.filter((x) => x !== s); },
      setSpreadsheetTimeZone: () => { }
    };
    ss.sheets.push(makeSheet(ss, 'Sheet1'));
    spreadsheets[id] = ss;
    return ss.api;
  }
  const SpreadsheetApp = {
    create: (n) => makeSpreadsheet(n),
    openById: (id) => { if (!spreadsheets[id]) throw new Error('Spreadsheet tidak ditemukan: ' + id); return spreadsheets[id].api; }
  };

  /* ---------- Cache (100 KB per nilai, TTL) ---------- */
  const cacheStore = {};
  const cache = {
    get: (k) => { const e = cacheStore[k]; if (!e || e.x < Date.now()) return null; return e.v; },
    getAll: (keys) => { const o = {}; keys.forEach((k) => { const v = cache.get(k); if (v !== null) o[k] = v; }); return o; },
    put: (k, v, ttl) => { if (String(v).length > 100 * 1024) throw new Error('Argument too large: value'); cacheStore[k] = { v: String(v), x: Date.now() + (ttl || 600) * 1000 }; },
    putAll: (m, ttl) => { Object.keys(m).forEach((k) => cache.put(k, m[k], ttl)); },
    remove: (k) => { delete cacheStore[k]; }
  };
  const CacheService = { getScriptCache: () => cache };

  /* ---------- Properties ---------- */
  const props = {};
  const propApi = {
    getProperties: () => Object.assign({}, props),
    getProperty: (k) => (k in props ? props[k] : null),
    setProperty: (k, v) => { props[k] = String(v); return propApi; },
    setProperties: (m) => { Object.keys(m).forEach((k) => { props[k] = String(m[k]); }); return propApi; },
    deleteProperty: (k) => { delete props[k]; return propApi; }
  };
  const PropertiesService = { getScriptProperties: () => propApi };

  /* ---------- Lock (tidak re-entrant: menangkap kunci bersarang) ---------- */
  const lock = {
    tryLock: () => { if (stat.lockHeld) throw new Error('KUNCI BERSARANG terdeteksi'); stat.lockHeld = true; stat.kunci = (stat.kunci || 0) + 1; return true; },
    waitLock: () => { lock.tryLock(); },
    releaseLock: () => { stat.lockHeld = false; }
  };
  const LockService = { getScriptLock: () => lock };

  /* ---------- Utilities ---------- */
  const toSigned = (buf) => Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
  const toBuf = (x) => (typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(x.map((b) => b & 0xff)));
  function formatDate(d, tz, f) {
    const p = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: tz || TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(d).forEach((x) => { p[x.type] = x.value; });
    return f.replace(/'([^']*)'|yyyy|MM|dd|HH|mm|ss/g, (m, lit) => (lit !== undefined ? lit : { yyyy: p.year, MM: p.month, dd: p.day, HH: p.hour, mm: p.minute, ss: p.second }[m]));
  }
  const Utilities = {
    sleep: () => {},
    DigestAlgorithm: { MD5: 'md5', SHA_256: 'sha256' },
    getUuid: () => crypto.randomUUID(),
    computeDigest: (alg, s) => toSigned(crypto.createHash(alg).update(toBuf(s)).digest()),
    computeHmacSha256Signature: (v, k) => toSigned(crypto.createHmac('sha256', toBuf(k)).update(toBuf(v)).digest()),
    base64Encode: (x) => toBuf(x).toString('base64'),
    base64EncodeWebSafe: (x) => toBuf(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    base64DecodeWebSafe: (s) => toSigned(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
    base64Decode: (s) => { if (!/^[A-Za-z0-9+/=\s]*$/.test(s)) throw new Error('Invalid base64'); return toSigned(Buffer.from(s, 'base64')); },
    newBlob: (bytes, tipe, nama) => {
      const b = { _bytes: bytes, _tipe: tipe || 'application/octet-stream', _nama: nama || '' };
      b.getDataAsString = () => toBuf(bytes).toString('utf8');
      b.getBytes = () => bytes;
      b.getContentType = () => b._tipe;
      b.getName = () => b._nama;
      b.setName = (n) => { b._nama = n; return b; };
      return b;
    },
    formatDate
  };

  /* ---------- Drive (tiruan) ---------- */
  const drive = { folders: {}, files: {}, seq: 0, gagalBagikan: false };
  function idDrive(awalan) { drive.seq++; return awalan + String(drive.seq).padStart(4, '0') + 'xxxxxxxxxxxxxxxxxxxxxxxx'; }
  function makeFile(blob) {
    const f = { id: idDrive('F'), blob, akses: 'PRIVATE', trashed: false };
    drive.files[f.id] = f;
    return {
      getId: () => f.id, getName: () => blob.getName(), getBlob: () => blob,
      setSharing: (a, p) => { if (drive.gagalBagikan) throw new Error('Sharing dibatasi domain'); f.akses = a + ':' + p; },
      setTrashed: (t) => { f.trashed = t; }
    };
  }
  const DriveApp = {
    Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' },
    createFolder: (nama) => {
      const fo = { id: idDrive('D'), nama, trashed: false, isi: [] };
      drive.folders[fo.id] = fo;
      return folderApi(fo);
    },
    getFolderById: (id) => { const fo = drive.folders[id]; if (!fo) throw new Error('Folder tidak ada'); return folderApi(fo); },
    getFileById: (id) => { const f = drive.files[id]; if (!f) throw new Error('Berkas tidak ada'); return { getBlob: () => f.blob, getId: () => f.id }; }
  };
  function folderApi(fo) {
    return {
      getId: () => fo.id, isTrashed: () => fo.trashed, setDescription: () => { },
      createFile: (blob) => { const f = makeFile(blob); fo.isi.push(f.getId()); return f; }
    };
  }

  /* ---------- UrlFetchApp (tiruan): opts.fetch(url, params) → { code, body } ---------- */
  const fetchLog = [];
  const UrlFetchApp = {
    fetch: (url, params) => {
      fetchLog.push({ url, params });
      const r = opts.fetch ? opts.fetch(url, params || {}) : { code: 500, body: '{}' };
      return { getResponseCode: () => r.code, getContentText: () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body)) };
    }
  };

  /* ---------- Lain-lain ---------- */
  const logs = [];
  const triggers = [];
  const sandbox = {
    SpreadsheetApp, CacheService, PropertiesService, LockService, Utilities, DriveApp, UrlFetchApp,
    Session: { getScriptTimeZone: () => TZ, getEffectiveUser: () => ({ getEmail: () => opts.owner || 'pemilik@contoh.com' }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ setMimeType() { return this; }, getContent: () => s }) },
    MailApp: {
      getRemainingDailyQuota: () => (opts.kuotaEmail === undefined ? 100 : opts.kuotaEmail) - stat.email.length,
      sendEmail: (o) => { if (opts.emailGagal) throw new Error('Gagal kirim (simulasi)'); stat.email.push(o); }
    },
    ScriptApp: {
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => { const i = triggers.indexOf(t); if (i >= 0) triggers.splice(i, 1); },
      newTrigger: (fn) => { const b = { timeBased: () => b, everyMinutes: () => b, create: () => { const t = { getHandlerFunction: () => fn }; triggers.push(t); return t; } }; return b; }
    },
    Logger: { log: (s) => logs.push(String(s)) },
    console: { log: () => { }, warn: (s) => logs.push('WARN ' + s), error: (s) => logs.push('ERROR ' + s) },
    Date, JSON, Math, Object, Array, String, Number, Boolean, RegExp, Error, isFinite, isNaN, parseInt, parseFloat
  };

  /* Satu eksekusi = konteks baru (global direset seperti GAS) */
  function eks(fn) {
    stat.eksekusi++;
    const ctx = vm.createContext(Object.assign({}, sandbox));
    script.runInContext(ctx);
    stat.lockHeld = false;
    return fn(ctx);
  }
  function run(name, ...args) { return eks((ctx) => ctx[name](...args)); }
  function post(body) {
    return eks((ctx) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent()));
  }
  function get(param) { return eks((ctx) => JSON.parse(ctx.doGet({ parameter: param || {} }).getContent())); }
  function ukur(label, fn) {
    const b0 = stat.baca, t0 = stat.tulis, e0 = stat.eksekusi, res = fn();
    const r = { label, eksekusi: stat.eksekusi - e0, baca: stat.baca - b0, tulis: stat.tulis - t0, cached: !!(res && res.cached) };
    return { res, ukur: r };
  }
  function db() { const id = props.SPREADSHEET_ID; return spreadsheets[id] && spreadsheets[id].api; }
  function tabel(nama) {
    const sh = db().getSheetByName(nama)._sh, head = sh.data[0] || [];
    return sh.data.slice(1).filter((r) => r && r.some((v) => !isEmpty(v))).map((r) => { const o = {}; head.forEach((h, i) => { o[h] = r[i]; }); return o; });
  }
  return { run, post, get, ukur, stat, logs, props, cacheStore, triggers, db, tabel, SpreadsheetApp, buatSpreadsheet: makeSpreadsheet, drive, fetchLog, opts };
}

module.exports = { createGas };
