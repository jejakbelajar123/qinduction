/* sw.js — Service worker aset statis saja. API Google Apps Script TIDAK PERNAH di-cache.
 * Naikkan VERSI setiap rilis agar perangkat mengambil berkas baru. */
var VERSI = 'qinduction-1.1.0';
var ASET = [
  './', 'index.html', 'admin.html', 'manifest.webmanifest', 'img/favicon.svg',
  'css/dasar.css?v=1.1.0', 'css/kuis.css?v=1.1.0', 'css/admin.css?v=1.1.0',
  'js/config.js?v=1.1.0', 'js/api.js?v=1.1.0', 'js/maskot.js?v=1.1.0', 'js/kuis.js?v=1.1.0',
  'js/admin.js?v=1.1.0', 'js/admin-halaman.js?v=1.1.0', 'js/grafik.js?v=1.1.0', 'js/ekspor.js?v=1.1.0',
  'js/vendor/gsap.min.js?v=3.15.1', 'js/vendor/qrcode.js?v=2.0.4',
  'fonts/nunito-latin-600-normal.woff2', 'fonts/nunito-latin-700-normal.woff2', 'fonts/nunito-latin-800-normal.woff2'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSI).then(function (c) { return c.addAll(ASET).catch(function () { }); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (k) {
    return Promise.all(k.filter(function (x) { return x !== VERSI; }).map(function (x) { return caches.delete(x); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;   // GAS & domain lain: langsung ke jaringan
  if (/\/js\/config\.js/.test(url.pathname)) return;                          // config selalu dari jaringan
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (r) {
      var salin = r.clone(); caches.open(VERSI).then(function (c) { c.put(req, salin); }); return r;
    }).catch(function () { return caches.match(req, { ignoreSearch: true }).then(function (r) { return r || caches.match('index.html'); }); }));
    return;
  }
  e.respondWith(caches.match(req).then(function (hit) {
    var segar = fetch(req).then(function (r) {
      if (r && r.ok) { var salin = r.clone(); caches.open(VERSI).then(function (c) { c.put(req, salin); }); }
      return r;
    }).catch(function () { return hit; });
    return hit || segar;
  }));
});
