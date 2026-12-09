/* maskot.js — "Helmi", maskot orisinal QInduction: si bulat hijau berhelm safety kuning.
 * Ekspresi: senang, sedih, mikir, kaget, dadah. Dipakai laman peserta & admin. */
(function (w) {
  'use strict';
  var MULUT = {
    senang: '<path d="M48 84 Q60 96 72 84" fill="#7A2E00" stroke="#3C3C3C" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M53 88 Q60 93 67 88" fill="#FF8A8A"/>',
    dadah: '<path d="M48 84 Q60 96 72 84" fill="#7A2E00" stroke="#3C3C3C" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M53 88 Q60 93 67 88" fill="#FF8A8A"/>',
    sedih: '<path d="M50 90 Q60 82 70 90" fill="none" stroke="#3C3C3C" stroke-width="3.5" stroke-linecap="round"/>',
    mikir: '<path d="M52 88 L66 86" fill="none" stroke="#3C3C3C" stroke-width="3.5" stroke-linecap="round"/>',
    kaget: '<ellipse cx="60" cy="88" rx="6" ry="7" fill="#7A2E00" stroke="#3C3C3C" stroke-width="3"/>'
  };
  function mata(ekspresi) {
    var py = ekspresi === 'mikir' ? 69 : ekspresi === 'sedih' ? 75 : 72, px = ekspresi === 'mikir' ? 3 : 0;
    var alis = ekspresi === 'sedih' ? '<path d="M35 63 L49 58 M85 63 L71 58" stroke="#3C3C3C" stroke-width="3" stroke-linecap="round"/>' :
      ekspresi === 'kaget' ? '<path d="M37 58 Q44 54 51 58 M69 58 Q76 54 83 58" fill="none" stroke="#3C3C3C" stroke-width="3" stroke-linecap="round"/>' : '';
    return alis +
      '<ellipse cx="45" cy="72" rx="10" ry="11" fill="#fff"/><ellipse cx="75" cy="72" rx="10" ry="11" fill="#fff"/>' +
      '<circle class="pupil" cx="' + (46 + px) + '" cy="' + py + '" r="5.5" fill="#3C3C3C"/><circle class="pupil" cx="' + (76 + px) + '" cy="' + py + '" r="5.5" fill="#3C3C3C"/>' +
      '<circle cx="' + (48 + px) + '" cy="' + (py - 2) + '" r="1.8" fill="#fff"/><circle cx="' + (78 + px) + '" cy="' + (py - 2) + '" r="1.8" fill="#fff"/>';
  }
  function maskot(ekspresi, ukuran, label) {
    ekspresi = MULUT[ekspresi] ? ekspresi : 'senang';
    var lenganKanan = ekspresi === 'dadah'
      ? '<g class="lengan-dadah"><path d="M96 74 Q112 60 108 44" stroke="#46A302" stroke-width="10" stroke-linecap="round" fill="none"/></g>'
      : '<path d="M97 82 Q108 90 104 100" stroke="#46A302" stroke-width="10" stroke-linecap="round" fill="none"/>';
    return '<svg class="maskot maskot-' + ekspresi + '" viewBox="0 0 120 124" width="' + (ukuran || 120) + '" height="' + Math.round((ukuran || 120) * 124 / 120) + '" role="img" aria-label="' + (label || 'Helmi, maskot QInduction') + '">' +
      '<ellipse cx="60" cy="118" rx="30" ry="5" fill="rgba(0,0,0,.08)"/>' +
      '<g class="badan">' +
      '<path d="M23 82 Q12 90 16 100" stroke="#46A302" stroke-width="10" stroke-linecap="round" fill="none"/>' + lenganKanan +
      '<circle cx="60" cy="76" r="40" fill="#58CC02"/><ellipse cx="60" cy="92" rx="26" ry="18" fill="#89E219"/>' +
      '<circle cx="34" cy="86" r="5" fill="#FF9EAA" opacity=".7"/><circle cx="86" cy="86" r="5" fill="#FF9EAA" opacity=".7"/>' +
      mata(ekspresi) + MULUT[ekspresi] +
      '<g class="helm"><path d="M20 52 Q20 12 60 12 Q100 12 100 52 Z" fill="#FFC800"/><path d="M54 13 Q60 11 66 13 L66 52 L54 52 Z" fill="#FFD94D"/>' +
      '<rect x="12" y="47" width="96" height="11" rx="5.5" fill="#E0A800"/><circle cx="38" cy="34" r="8" fill="#fff"/><path d="M38 28 V40 M32 34 H44" stroke="#58CC02" stroke-width="4" stroke-linecap="round"/></g>' +
      '</g></svg>';
  }
  /* Animasi ringan (GSAP bila ada, tanpa animasi bila pengguna memilih gerak dikurangi) */
  function gerakMaskot(el, jenis) {
    if (!el || !w.gsap || (w.QI && w.QI.gerakKurang())) return;
    var b = el.querySelector('.badan'), l = el.querySelector('.lengan-dadah');
    if (!b) return;
    var g = w.gsap;
    if (jenis === 'dadah') {
      if (l) { g.killTweensOf(l); g.fromTo(l, { rotation: -12 }, { rotation: 14, duration: .3, yoyo: true, repeat: 5, svgOrigin: '96 74', ease: 'sine.inOut', onComplete: function () { g.set(l, { rotation: 0, svgOrigin: '96 74' }); } }); }
      return;
    }
    g.killTweensOf(b);
    g.set(b, { x: 0, y: 0, rotation: 0, scale: 1, opacity: 1, svgOrigin: '60 116' });
    if (jenis === 'lompat') g.to(b, { y: -18, duration: .28, ease: 'power2.out', yoyo: true, repeat: 3, svgOrigin: '60 116' });
    else if (jenis === 'goyang') g.timeline({ defaults: { svgOrigin: '60 116', ease: 'sine.inOut' } })
      .to(b, { rotation: -6, duration: .15 }).to(b, { rotation: 6, duration: .3, yoyo: true, repeat: 3 }).to(b, { rotation: 0, duration: .15 });
    else g.from(b, { scale: .6, opacity: 0, duration: .5, ease: 'back.out(2)', svgOrigin: '60 116' });
  }
  w.Maskot = { svg: maskot, gerak: gerakMaskot };
})(window);
