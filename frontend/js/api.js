/* api.js — Klien REST GAS (POST text/plain tanpa preflight CORS), lapisan data SWR + dedupe + epoch
 * + penggabung batch per tik + prefetch, dan utilitas UI bersama (toast, lembar, format). */
(function (w) {
  'use strict';
  var CFG = w.CONFIG || {};
  var VERSI = '1.4.1';

  function debounce(fn, ms) { var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); }; }
  function jeda(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  var BACA = {};
  function aksiBaca(daftar) { daftar.split(/\s+/).forEach(function (a) { if (a) BACA[a] = 1; }); }
  function ApiError(code, message, fields) { this.code = code || 'SERVER'; this.message = message || 'Terjadi kesalahan.'; this.fields = fields || null; }
  ApiError.prototype = Object.create(Error.prototype);

  function urlSiap() { return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(CFG.GAS_API_URL || '') || /^http:\/\/localhost:\d+\/exec$/.test(CFG.GAS_API_URL || ''); }

  /* Bilah progres atas: hanya untuk panggilan yang terlihat */
  var Muat = {
    n: 0,
    el: function () { return document.getElementById('muat-bar'); },
    mulai: function () { var e = this.el(); this.n++; if (e && this.n === 1) { e.className = ''; void e.offsetWidth; e.className = 'jalan'; } },
    selesai: function () { var e = this.el(); this.n = Math.max(0, this.n - 1); if (e && !this.n) e.className = 'selesai'; }
  };

  var API = {
    token: '', putus: false, lastMs: 0, versiServer: '', onToken: null, onAuthHabis: null, onNq: null,
    panggil: function (action, payload, o) {
      o = o || {};
      var self = this, req = { action: action, token: this.token, payload: payload || {} };
      if (o.sesudah) req.payload._sesudah = o.sesudah;
      if (!urlSiap()) return Promise.reject(new ApiError('KONFIG', 'Alamat server (GAS_API_URL) di js/config.js belum diisi.'));
      if (!o.diam) Muat.mulai();
      return this._kirim(req, o, 0).then(function (res) {
        if (!o.diam) Muat.selesai();
        if (res.tokenBaru) { self.token = res.tokenBaru; if (self.onToken) self.onToken(res.tokenBaru); }
        if (res.ms != null) self.lastMs = res.ms;
        if (res.v) self.versiServer = res.v;
        if (res.nq > 0 && self.onNq) self.onNq();
        if (!res.ok) {
          var er = res.error || {};
          if (er.code === 'AUTH_REQUIRED' && self.onAuthHabis) self.onAuthHabis(er.message);
          throw new ApiError(er.code, er.message, er.fields);
        }
        if (!BACA[action] && action !== 'batch') Data.setelahTulis(o.sesudah, res.sesudah);
        return o.lengkap ? res : res.data;
      }, function (err) {
        if (!o.diam) Muat.selesai();
        throw err instanceof ApiError ? err : new ApiError('JARINGAN', (err && err.message) || 'Koneksi gagal.');
      });
    },
    _kirim: function (req, o, coba) {
      var self = this, ctrl = w.AbortController ? new AbortController() : null;
      var batas = setTimeout(function () { if (ctrl) ctrl.abort(); }, o.batasMs || 45000);
      var bolehUlang = BACA[req.action] || req.action === 'batch' || o.bolehUlang;
      /* Aksi idempoten penting (mulai/kirim kuis) boleh diulang lebih banyak, dengan jeda acak (jitter)
       * agar 200 peserta yang menekan tombol bersamaan tidak menyerbu server di detik yang sama. */
      var maks = o.ulangMaks != null ? o.ulangMaks : 2;
      var jedaUlang = function () {
        var dasar = o.ulangMaks ? Math.min(8000, 900 * Math.pow(2, coba)) : 650 * (coba + 1);
        if (o.saatUlang) try { o.saatUlang(coba + 1, maks); } catch (e) { }
        return jeda(Math.round(dasar * (0.6 + Math.random() * 0.8)));
      };
      return fetch(CFG.GAS_API_URL, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(req), redirect: 'follow', signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) { clearTimeout(batas); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
        .then(function (t) { try { return JSON.parse(t); } catch (e) { throw new Error('Server membalas tidak valid. Periksa URL /exec dan akses "Siapa saja".'); } })
        .then(function (res) {
          self.putus = false;
          if (!res.ok && res.error && res.error.code === 'SERVER_BUSY' && coba < maks) return jedaUlang().then(function () { return self._kirim(req, o, coba + 1); });
          return res;
        }, function (err) {
          clearTimeout(batas);
          if (bolehUlang && coba < maks) return jedaUlang().then(function () { return self._kirim(req, o, coba + 1); });
          self.putus = true;
          throw new ApiError('JARINGAN', err && err.name === 'AbortError' ? 'Server tidak merespons. Periksa koneksi lalu coba lagi.' : (err && /Server membalas/.test(err.message) ? err.message : 'Tidak dapat terhubung ke server. Periksa koneksi internet.'));
        });
    },
    /* Ping no-cors untuk membangunkan GAS & mengisi cache, maks 1x/4 menit per lingkup */
    hangatkan: function (lingkup) {
      try {
        if (!urlSiap()) return;
        var k = 'warm_' + lingkup, t = +sessionStorage.getItem(k) || 0;
        if (Date.now() - t < 240000) return;
        sessionStorage.setItem(k, Date.now());
        fetch(CFG.GAS_API_URL + '?w=' + lingkup, { mode: 'no-cors' }).catch(function () { });
      } catch (e) { }
    }
  };

  function hashData(d) { var s = JSON.stringify(d), h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h; }

  /* Lapisan data: tampilkan cache seketika (SWR), segarkan di latar; setelah tulis wajib ambil baru */
  var Data = {
    c: {}, inflight: {}, epoch: 0, dipakai: {}, antre: null, SEGAR: 30000, uid: 'anon', onBerubah: null, onAuthHabis: null,
    kunci: function (a, p) { return a + '|' + JSON.stringify(p || {}); },
    ambil: function (a, p, o) {
      o = o || {};
      var k = this.kunci(a, p), e = this.c[k], segar = o.ttl == null ? this.SEGAR : o.ttl;
      this.dipakai[k] = 1;
      if (e && !o.paksa && !e.tulis) {
        if (e.basi || Date.now() - e.t > segar) this._jaringan(a, p, k, true);
        return Promise.resolve(e.d);
      }
      return this._jaringan(a, p, k, false);
    },
    intip: function (a, p) { var e = this.c[this.kunci(a, p)]; return e && !e.tulis ? e.d : undefined; },
    pasang: function (a, p, d) { this.c[this.kunci(a, p)] = { d: d, t: Date.now(), h: hashData(d) }; this.simpanSesi(); },
    _jaringan: function (a, p, k, latar) {
      var self = this, ep = this.epoch;
      if (this.inflight[k]) return this.inflight[k];
      var pr = this._antre(a, p, latar).then(function (d) {
        delete self.inflight[k];
        if (ep !== self.epoch && latar) return d;
        var lama = self.c[k], h = hashData(d);
        self.c[k] = { d: d, t: Date.now(), h: h };
        self.simpanSesi();
        if (latar && lama && lama.h !== h && self.dipakai[k] && self.onBerubah) self.onBerubah(k);
        return d;
      }, function (er) { delete self.inflight[k]; if (latar) return null; throw er; });
      this.inflight[k] = pr;
      return pr;
    },
    _antre: function (a, p, diam) {
      var self = this;
      return new Promise(function (ok, gagal) {
        if (!self.antre) { self.antre = []; setTimeout(function () { self._kirimAntre(); }, 0); }
        self.antre.push({ a: a, p: p, ok: ok, gagal: gagal, diam: diam });
      });
    },
    _kirimAntre: function () {
      var q = this.antre, self = this;
      this.antre = null;
      while (q && q.length) {
        var paket = q.splice(0, 10);
        if (paket.length === 1) { var j = paket[0]; API.panggil(j.a, j.p, { diam: j.diam }).then(j.ok, j.gagal); continue; }
        (function (paket) {
          API.panggil('batch', { calls: paket.map(function (j) { return { action: j.a, payload: j.p }; }) }, { diam: paket.every(function (j) { return j.diam; }) })
            .then(function (hasil) {
              paket.forEach(function (j, i) {
                var r = hasil[i] || {};
                if (r.tokenBaru) { API.token = r.tokenBaru; if (API.onToken) API.onToken(r.tokenBaru); }
                if (r.ok) j.ok(r.data);
                else {
                  if (r.error && r.error.code === 'AUTH_REQUIRED' && API.onAuthHabis) API.onAuthHabis(r.error.message);
                  j.gagal(new ApiError((r.error || {}).code, (r.error || {}).message, (r.error || {}).fields));
                }
              });
            }, function (er) { paket.forEach(function (j) { j.gagal(er); }); });
        })(paket);
      }
    },
    setelahTulis: function (minta, hasil) {
      this.epoch++;
      var c = this.c, self = this;
      Object.keys(c).forEach(function (k) { c[k].basi = true; c[k].tulis = true; });
      (hasil || []).forEach(function (r, i) {
        var q = minta && minta[i];
        if (r && r.ok && q) self.c[self.kunci(q[0], q[1])] = { d: r.data, t: Date.now(), h: hashData(r.data) };
      });
      this.simpanSesi();
    },
    hapusSemua: function () { this.c = {}; this.inflight = {}; this.epoch++; try { localStorage.removeItem('swr_' + this.uid); } catch (e) { } },
    prefetch: function (daftar, segera) {
      var self = this, f = function () {
        daftar.forEach(function (x) { var k = self.kunci(x[0], x[1]); if ((!self.c[k] || self.c[k].tulis) && !self.inflight[k]) self._jaringan(x[0], x[1] || {}, k, true); });
      };
      if (segera) f(); else if (w.requestIdleCallback) requestIdleCallback(f, { timeout: 2500 }); else setTimeout(f, 900);
    },
    simpanSesi: debounce(function () {
      try {
        var o = {}, c = Data.c;
        Object.keys(c).filter(function (k) { return !c[k].tulis; }).sort(function (a, b) { return c[b].t - c[a].t; }).slice(0, 30).forEach(function (k) { o[k] = c[k]; });
        localStorage.setItem('swr_' + Data.uid, JSON.stringify(o));
      } catch (e) { }
    }, 1200),
    pulihkanSesi: function () {
      try { var o = JSON.parse(localStorage.getItem('swr_' + this.uid) || '{}'), self = this; Object.keys(o).forEach(function (k) { o[k].basi = true; self.c[k] = o[k]; }); } catch (e) { }
    }
  };
  function Q(a, p, o) { return Data.ambil(a, p, o); }
  function T(a, p, o) { return API.panggil(a, p, o); }

  /* ---------- Utilitas UI ---------- */
  var PETA_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return PETA_ESC[c]; }); }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function gerakKurang() { return w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  function toast(pesan, jenis, ms) {
    var wadah = document.getElementById('toast-wadah');
    if (!wadah) { wadah = document.createElement('div'); wadah.id = 'toast-wadah'; document.body.appendChild(wadah); }
    var t = document.createElement('div');
    t.className = 'toast ' + (jenis || '');
    t.setAttribute('role', jenis === 'galat' ? 'alert' : 'status');
    t.textContent = pesan;
    wadah.appendChild(t);
    var hapus = function () { if (!t.parentNode) return; t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(function () { t.remove(); }, 300); };
    setTimeout(hapus, ms || 2600);
    return { hapus: hapus };
  }

  /* Lembar: bukaLembar(htmlIsi, {tutupLuar}) → { el, tutup }. Fokus dikunci di dalam, Esc menutup. */
  var TUMPUKAN = [], ABAIKAN_POP = 0;
  w.addEventListener('popstate', function () {
    if (ABAIKAN_POP > 0) { ABAIKAN_POP--; return; }
    var atas = TUMPUKAN[TUMPUKAN.length - 1];
    if (atas && !(history.state && history.state.lembar === atas.id)) atas.tutup();
  });
  function bukaLembar(html, opsi) {
    opsi = opsi || {};
    var asal = document.activeElement, lapis = document.createElement('div');
    lapis.className = 'lapis';
    lapis.innerHTML = '<div class="lembar" role="dialog" aria-modal="true"' + (opsi.label ? ' aria-label="' + esc(opsi.label) + '"' : '') + '>' +
      (opsi.tanpaX ? '' : '<button class="lembar-x" type="button" data-tutup aria-label="Tutup" title="Tutup"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" fill="none"/></svg></button>') +
      '<div class="pegangan"></div>' + html + '</div>';
    document.body.appendChild(lapis);
    document.body.style.overflow = 'hidden';
    var lembar = lapis.firstChild, tertutup = false;
    /* Tombol "kembali" di HP/browser menutup lembar paling atas, bukan meninggalkan halaman */
    var idRiwayat = 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), adaRiwayat = false;
    try { history.pushState({ lembar: idRiwayat }, ''); adaRiwayat = true; } catch (e) { }
    TUMPUKAN.push({ id: idRiwayat, tutup: function () { tutup(undefined, true); } });
    function tutup(nilai, dariRiwayat) {
      if (tertutup) return; tertutup = true;
      for (var i = TUMPUKAN.length - 1; i >= 0; i--) if (TUMPUKAN[i].id === idRiwayat) TUMPUKAN.splice(i, 1);
      if (adaRiwayat && !dariRiwayat && history.state && history.state.lembar === idRiwayat) { ABAIKAN_POP++; try { history.back(); } catch (e) { ABAIKAN_POP--; } }
      document.removeEventListener('keydown', kunciTombol, true);
      lapis.remove();
      if (!document.querySelector('.lapis')) document.body.style.overflow = '';
      if (asal && asal.focus) try { asal.focus(); } catch (e) { }
      if (opsi.saatTutup) opsi.saatTutup(nilai);
    }
    function kunciTombol(e) {
      if (e.key === 'Escape' && opsi.tutupLuar !== false) { e.stopPropagation(); tutup(); }
      if (e.key === 'Tab') {
        var f = $$('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])', lembar).filter(function (x) { return x.offsetParent !== null; });
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    }
    document.addEventListener('keydown', kunciTombol, true);
    lapis.addEventListener('click', function (e) { if (e.target === lapis && opsi.tutupLuar !== false) tutup(); });
    $$('[data-tutup]', lembar).forEach(function (b) { b.addEventListener('click', function () { tutup(); }); });
    setTimeout(function () { var f = $('[autofocus]', lembar) || $('input:not([type=hidden]), select, textarea', lembar) || $('button:not(.lembar-x)', lembar) || $('.lembar-x', lembar); if (f) try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }, 30);
    return { el: lembar, tutup: tutup };
  }
  /* konfirmasi({judul, pesan, ya, tidak, bahaya}) → Promise<boolean> */
  function konfirmasi(o) {
    return new Promise(function (ok) {
      var l = bukaLembar('<h3>' + esc(o.judul) + '</h3>' + (o.pesan ? '<p>' + esc(o.pesan) + '</p>' : '') +
        '<div class="aksi"><button class="tombol putih kecil" data-jawab="0" type="button">' + esc(o.tidak || 'Batal') + '</button>' +
        '<button class="tombol kecil ' + (o.bahaya ? 'merah' : '') + '" data-jawab="1" type="button" autofocus>' + esc(o.ya || 'Ya') + '</button></div>',
        { label: o.judul, saatTutup: function (v) { ok(v === true); } });
      $$('[data-jawab]', l.el).forEach(function (b) { b.addEventListener('click', function () { l.tutup(b.getAttribute('data-jawab') === '1'); }); });
    });
  }

  /* ---------- Format ---------- */
  var BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  function tglIndo(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : (iso || '-'); }
  function tglPanjang(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[3]) + ' ' + BULAN[+m[2] - 1] + ' ' + m[1] : (iso || '-'); }
  function durasi(det) { det = Math.max(0, Math.round(det || 0)); var m = Math.floor(det / 60), s = det % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function durasiPanjang(det) { det = Math.max(0, Math.round(det || 0)); var m = Math.floor(det / 60), s = det % 60; return (m ? m + ' mnt ' : '') + s + ' dtk'; }
  function angkaID(n) { return Number(n || 0).toLocaleString('id-ID'); }
  function hariIni() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function tglMundur(n) { var d = new Date(Date.now() - n * 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  w.QI = {
    VERSI: VERSI, CFG: CFG, API: API, Data: Data, Q: Q, T: T, ApiError: ApiError, aksiBaca: aksiBaca, BACA: BACA, Muat: Muat,
    debounce: debounce, jeda: jeda, hashData: hashData, urlSiap: urlSiap,
    esc: esc, $: $, $$: $$, toast: toast, bukaLembar: bukaLembar, konfirmasi: konfirmasi, gerakKurang: gerakKurang,
    tglIndo: tglIndo, tglPanjang: tglPanjang, durasi: durasi, durasiPanjang: durasiPanjang, angkaID: angkaID, hariIni: hariIni, tglMundur: tglMundur
  };
})(window);
