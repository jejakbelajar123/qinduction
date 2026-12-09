/* grafik.js — Grafik dashboard buatan sendiri (tanpa pustaka): kolom (tunggal/bertumpuk) dalam SVG
 * dan batang horizontal dalam HTML. Tanda tipis (≤24px, ujung data membulat 4px), grid hairline,
 * legenda untuk ≥2 seri, tooltip saat hover/fokus, dan tampilan tabel untuk setiap grafik. */
(function (w) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  function el(tag, attr, induk) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attr || {}).forEach(function (k) { e.setAttribute(k, attr[k]); });
    if (induk) induk.appendChild(e);
    return e;
  }
  function teks(tag, isi, attr, induk) { var e = el(tag, attr, induk); e.textContent = isi; return e; }
  function angka(n) { return Number(n || 0).toLocaleString('id-ID'); }
  /* Tick bersih: kelipatan 1/2/5 × 10^k, ±4 garis */
  function tickBersih(maks) {
    if (maks <= 0) return { maks: 4, langkah: 1 };
    var kasar = maks / 4, p = Math.pow(10, Math.floor(Math.log10(kasar))), n = kasar / p;
    var langkah = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
    langkah = Math.max(1, langkah);
    return { maks: Math.ceil(maks / langkah) * langkah, langkah: langkah };
  }
  /* Jalur kolom: persegi di dasar, ujung data membulat r */
  function jalurKolom(x, y, lebar, tinggi, r, bulat) {
    if (tinggi <= 0) return '';
    r = bulat ? Math.min(r, lebar / 2, tinggi) : 0;
    return 'M' + x + ',' + (y + tinggi) + 'V' + (y + r) + (r ? 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y : '') +
      'H' + (x + lebar - r) + (r ? 'Q' + (x + lebar) + ',' + y + ' ' + (x + lebar) + ',' + (y + r) : '') + 'V' + (y + tinggi) + 'Z';
  }
  function legenda(wadah, seri) {
    if (seri.length < 2) return;
    var d = document.createElement('div');
    d.className = 'viz-legenda';
    seri.forEach(function (s) { var sp = document.createElement('span'), i = document.createElement('i'); i.style.background = s.warna; sp.appendChild(i); sp.appendChild(document.createTextNode(s.nama)); d.appendChild(sp); });
    wadah.appendChild(d);
  }
  function tabelData(wadah, kepala, baris) {
    var det = document.createElement('details'), sum = document.createElement('summary'), tw = document.createElement('div'), t = document.createElement('table');
    det.className = 'viz-tabel'; sum.textContent = 'Lihat sebagai tabel'; tw.className = 'tabel-wadah'; t.className = 'tabel';
    var th = document.createElement('tr');
    kepala.forEach(function (k, i) { var c = document.createElement('th'); c.textContent = k; if (i) c.className = 'angka'; th.appendChild(c); });
    var thead = document.createElement('thead'); thead.appendChild(th); t.appendChild(thead);
    var tb = document.createElement('tbody');
    baris.forEach(function (b) { var tr = document.createElement('tr'); b.forEach(function (v, i) { var c = document.createElement('td'); c.textContent = v; if (i) c.className = 'angka'; tr.appendChild(c); }); tb.appendChild(tr); });
    t.appendChild(tb); tw.appendChild(t); det.appendChild(sum); det.appendChild(tw); wadah.appendChild(det);
  }
  function tooltip(wadah) {
    var t = document.createElement('div');
    t.className = 'viz-tip'; t.hidden = true; t.setAttribute('role', 'status');
    wadah.appendChild(t);
    return {
      tampil: function (x, y, judul, baris) {
        t.textContent = '';
        var j = document.createElement('div'); j.className = 't'; j.textContent = judul; t.appendChild(j);
        baris.forEach(function (b) {
          var r = document.createElement('div'), i = document.createElement('i'), v = document.createElement('b'), n = document.createElement('span');
          r.className = 'r'; i.style.background = b.warna; v.textContent = b.nilai; n.textContent = b.nama;
          r.appendChild(i); r.appendChild(v); r.appendChild(n); t.appendChild(r);
        });
        t.hidden = false;
        var lebar = wadah.clientWidth, tw = t.offsetWidth;
        t.style.left = Math.max(tw / 2, Math.min(lebar - tw / 2, x)) + 'px';
        t.style.top = y + 'px';
      },
      sembunyi: function () { t.hidden = true; }
    };
  }

  /* Kolom (tunggal atau bertumpuk). cfg: { data:[{lbl, judul, nilai:[..]}], seri:[{nama, warna}], tinggi, ambang:{fraksi, label}, labelTiap } */
  function kolom(wadah, cfg) {
    if (!wadah || !wadah.isConnected) return; // halaman sudah berganti sebelum grafik digambar
    wadah.textContent = '';
    wadah.classList.add('viz-root');
    var data = cfg.data || [], seri = cfg.seri;
    if (!data.length || data.every(function (d) { return !d.nilai.some(Boolean); })) {
      var k = document.createElement('div'); k.className = 'viz-kosong'; k.textContent = cfg.kosong || 'Belum ada data pada rentang ini.'; wadah.appendChild(k); return;
    }
    legenda(wadah, seri);
    var W = Math.max(280, wadah.clientWidth || 600), H = cfg.tinggi || 220, kiri = 36, kanan = 8, atas = 14, bawah = 26;
    var pw = W - kiri - kanan, ph = H - atas - bawah;
    var total = data.map(function (d) { return d.nilai.reduce(function (a, b) { return a + b; }, 0); });
    var t = tickBersih(Math.max.apply(null, total));
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': cfg.label || 'Grafik kolom' }, wadah);
    var gGrid = el('g', { class: 'sumbu' }, svg);
    for (var v = 0; v <= t.maks + 1e-9; v += t.langkah) {
      var y = atas + ph - v / t.maks * ph;
      el('line', { x1: kiri, x2: W - kanan, y1: y, y2: y, stroke: v === 0 ? 'var(--axis)' : 'var(--grid)', 'stroke-width': 1, 'shape-rendering': 'crispEdges' }, gGrid);
      teks('text', angka(v), { x: kiri - 8, y: y + 4, 'text-anchor': 'end' }, gGrid);
    }
    var slot = pw / data.length, lebar = Math.max(2, Math.min(24, slot * .62)), tip = tooltip(wadah);
    var labelTiap = cfg.labelTiap || Math.max(1, Math.ceil(data.length / Math.floor(pw / 46)));
    data.forEach(function (d, i) {
      var x = kiri + slot * i + (slot - lebar) / 2, dasar = atas + ph, isi = d.nilai.map(function (n) { return n / t.maks * ph; });
      var g = el('g', { class: 'tanda' }, svg), yy = dasar, terakhir = -1;
      isi.forEach(function (h, s) { if (h > 0) terakhir = s; });
      isi.forEach(function (h, s) {
        if (h <= 0) return;
        var gap = s > 0 && yy < dasar ? 2 : 0, tinggi = Math.max(0, h - gap);
        el('path', { d: jalurKolom(x, yy - h, lebar, tinggi, 4, s === terakhir), fill: seri[s].warna }, g);
        yy -= h;
      });
      if ((data.length - 1 - i) % labelTiap === 0) teks('text', d.lbl, { x: kiri + slot * i + slot / 2, y: H - 8, 'text-anchor': 'middle', class: 'lbl-sumbu' }, svg);
      var hit = el('rect', { x: kiri + slot * i, y: atas, width: slot, height: ph, fill: 'transparent', tabindex: cfg.fokus === false ? -1 : 0, 'aria-label': (d.judul || d.lbl) + ': ' + seri.map(function (s, j) { return s.nama + ' ' + d.nilai[j]; }).join(', ') }, svg);
      var tampil = function () {
        g.classList.add('aktif');
        var r = wadah.getBoundingClientRect(), sr = svg.getBoundingClientRect(), skala = sr.width / W;
        tip.tampil((x + lebar / 2) * skala + (sr.left - r.left), (dasar - total[i] / t.maks * ph) * skala + (sr.top - r.top), d.judul || d.lbl,
          seri.map(function (s, j) { return { warna: s.warna, nama: s.nama, nilai: angka(d.nilai[j]) }; }).concat(seri.length > 1 ? [{ warna: 'transparent', nama: 'total', nilai: angka(total[i]) }] : []));
      };
      var sembunyi = function () { g.classList.remove('aktif'); tip.sembunyi(); };
      hit.addEventListener('pointerenter', tampil); hit.addEventListener('pointerleave', sembunyi);
      hit.addEventListener('focus', tampil); hit.addEventListener('blur', sembunyi);
    });
    if (cfg.ambang) {
      var ax = kiri + pw * cfg.ambang.fraksi;
      el('line', { x1: ax, x2: ax, y1: atas - 4, y2: atas + ph, stroke: 'var(--text-primary)', 'stroke-width': 1.5 }, svg);
      teks('text', cfg.ambang.label, { x: ax - 6, y: atas + 8, 'text-anchor': 'end', class: 'lbl-nilai' }, svg);
    }
    tabelData(wadah, cfg.kepalaTabel || ['Label'].concat(seri.map(function (s) { return s.nama; })), data.map(function (d) { return [d.judul || d.lbl].concat(d.nilai.map(angka)); }));
  }

  /* Batang horizontal (HTML). cfg: { data:[{lbl, sub, nilai, teksNilai, tip}], maks, warna, kepalaTabel } */
  function batangH(wadah, cfg) {
    if (!wadah || !wadah.isConnected) return;
    wadah.textContent = '';
    wadah.classList.add('viz-root');
    var data = cfg.data || [];
    if (!data.length) { var k = document.createElement('div'); k.className = 'viz-kosong'; k.textContent = cfg.kosong || 'Belum ada data.'; wadah.appendChild(k); return; }
    var maks = cfg.maks || Math.max.apply(null, data.map(function (d) { return d.nilai; })) || 1;
    var daftar = document.createElement('div');
    daftar.style.cssText = 'display:grid;gap:12px';
    data.forEach(function (d) {
      var baris = document.createElement('div'), lbl = document.createElement('div'), jalur = document.createElement('div'), isi = document.createElement('div'), nilai = document.createElement('span');
      baris.style.cssText = 'display:grid;gap:5px';
      baris.tabIndex = 0;
      baris.setAttribute('aria-label', d.lbl + ': ' + (d.teksNilai || d.nilai) + (d.tip ? ' (' + d.tip + ')' : ''));
      if (d.tip) baris.title = d.tip;
      lbl.style.cssText = 'display:flex;gap:8px;align-items:baseline;justify-content:space-between;min-width:0';
      var nama = document.createElement('span');
      nama.style.cssText = 'font-size:13.5px;font-weight:700;color:var(--teks-kuat);min-width:0;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical';
      nama.textContent = d.lbl;
      lbl.appendChild(nama);
      if (d.sub) { var sb = document.createElement('span'); sb.style.cssText = 'font-size:12px;color:var(--teks-lemah);font-weight:700;white-space:nowrap'; sb.textContent = d.sub; lbl.appendChild(sb); }
      jalur.style.cssText = 'display:flex;align-items:center;gap:8px';
      isi.style.cssText = 'height:12px;border-radius:0 4px 4px 0;background:' + (cfg.warna || 'var(--series-1)') + ';min-width:2px;width:calc((100% - 56px) * ' + Math.max(0, Math.min(1, d.nilai / maks)) + ')';
      nilai.style.cssText = 'font-size:12.5px;font-weight:800;color:var(--text-primary);font-variant-numeric:tabular-nums;white-space:nowrap';
      nilai.textContent = d.teksNilai || angka(d.nilai);
      jalur.appendChild(isi); jalur.appendChild(nilai);
      baris.appendChild(lbl); baris.appendChild(jalur);
      daftar.appendChild(baris);
    });
    wadah.appendChild(daftar);
    if (cfg.kepalaTabel) tabelData(wadah, cfg.kepalaTabel, data.map(function (d) { return [d.lbl].concat(d.kolomTabel || [d.teksNilai || angka(d.nilai)]); }));
  }

  /* Gambar ulang saat lebar wadah berubah (grafik SVG diukur sesuai piksel nyata) */
  function responsif(wadah, gambar) {
    if (!wadah) return;
    gambar();
    if (!w.ResizeObserver) return;
    var lebar = wadah.clientWidth, t;
    var ro = new ResizeObserver(function () {
      if (!wadah.isConnected) { ro.disconnect(); return; }
      if (Math.abs(wadah.clientWidth - lebar) < 8) return;
      lebar = wadah.clientWidth; clearTimeout(t); t = setTimeout(function () { if (wadah.isConnected) gambar(); }, 120);
    });
    ro.observe(wadah);
  }
  w.Grafik = { kolom: kolom, batangH: batangH, responsif: responsif };
})(window);
