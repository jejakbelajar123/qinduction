/* Auth.gs — Login admin (email + sandi), boot satu panggilan, ganti sandi, penguncian brute-force. */

function aksiAuth_() {
  return {
    'auth.login': { publik: true, tulis: true, fn: authLogin_ },
    'auth.boot': { peran: SEMUA_ADMIN, fn: authBoot_ },
    'auth.gantiSandi': { peran: SEMUA_ADMIN, tulis: true, fn: authGantiSandi_ },
    'auth.akun': { peran: SEMUA_ADMIN, fn: authAkun_ }
  };
}

function cariAdminEmail_(email) {
  email = String(email || '').toLowerCase().trim();
  var hasil = null;
  DB.all('Admin').some(function (a) { if (String(a.email).toLowerCase().trim() === email) { hasil = a; return true; } return false; });
  return hasil;
}

function authLogin_(ctx, p) {
  var email = teks_(p.email, 120).toLowerCase(), sandi = String(p.sandi || '');
  if (!email || !sandi) throw galat_('VALIDATION', 'Email dan sandi wajib diisi.');
  var c = CacheService.getScriptCache(), kKunci = 'kunci_login_' + email, kGagal = 'gagal_login_' + email;
  var sampai = Number(c.get(kKunci) || 0);
  if (sampai > Date.now()) {
    throw galat_('LOCKED', 'Terlalu banyak percobaan gagal. Coba lagi dalam ' + Math.ceil((sampai - Date.now()) / 60000) + ' menit.');
  }
  var adm = cariAdminEmail_(email);
  var cocok = adm && bool_(adm.aktif) && cekSandi_(adm.id, sandi);
  if (!cocok) {
    var n = Number(c.get(kGagal) || 0) + 1;
    if (n >= BATAS.gagalLogin) {
      c.put(kKunci, String(Date.now() + BATAS.kunciLoginDetik * 1000), BATAS.kunciLoginDetik);
      c.remove(kGagal);
      throw galat_('LOCKED', 'Terlalu banyak percobaan gagal. Akun dikunci 15 menit.');
    }
    c.put(kGagal, String(n), BATAS.kunciLoginDetik);
    throw galat_('AUTH_FAILED', 'Email atau sandi salah. Sisa percobaan: ' + (BATAS.gagalLogin - n) + '.');
  }
  c.remove(kGagal);
  DB.update('Admin', adm.id, { login_terakhir: sekarangIso_() });
  catatLog_({ user: { e: adm.email } }, 'login', adm.email, '');
  return { token: buatToken_(adm), me: { id: adm.id, email: adm.email, nama: adm.nama, peran: adm.peran } };
}

function authBoot_(ctx) {
  var k = konfig_(), hariIni = fmt_(new Date(), 'yyyy-MM-dd');
  var sesi = DB.all('SesiKuis'), soal = DB.all('Soal');
  var menu = MENU.filter(function (m) { return m.peran.indexOf(ctx.user.r) >= 0; })
    .map(function (m) { return { id: m.id, judul: m.judul, ikon: m.ikon }; });
  var adm = DB.get('Admin', ctx.user.id);
  return {
    me: { id: ctx.user.id, email: ctx.user.e, nama: adm ? adm.nama : ctx.user.n, peran: ctx.user.r, peranLabel: PERAN[ctx.user.r] || ctx.user.r },
    menu: menu,
    branding: { judul: k.judul_kuis, perusahaan: k.nama_perusahaan, app: APP_NAMA, versi: APP_VERSION },
    ringkas: {
      sesi_aktif: sesi.filter(function (s) { return s.status === 'Aktif'; }).length,
      soal_total: soal.length,
      soal_aktif: soal.filter(function (s) { return bool_(s.aktif); }).length,
      hari_ini: hariIni
    },
    bawaan: {
      jumlah_soal: angka_(k.default_jumlah_soal, 20),
      batas_menit: angka_(k.default_batas_menit, 15),
      mode_soal: k.default_mode_soal === 'urut' ? 'urut' : 'acak'
    },
    kategori: kategoriSoal_()
  };
}

/* Data akun sendiri (tanpa cache server): email aktif + permintaan ganti email yang menunggu verifikasi */
function authAkun_(ctx) {
  var adm = DB.get('Admin', ctx.user.id) || {}, t = emailTertunda_(ctx.user.id);
  return { email: adm.email || ctx.user.e, nama: adm.nama || ctx.user.n, email_tertunda: t ? { email: t.e, sampai: t.x } : null };
}

function authGantiSandi_(ctx, p) {
  if (!cekSandi_(ctx.user.id, String(p.lama || ''))) throw galat_('VALIDATION', 'Sandi lama salah.', { lama: 'Sandi lama salah' });
  validasiSandiBaru_(p.baru);
  simpanSandi_(ctx.user.id, String(p.baru));
  cabutSesi_(ctx.user.id);
  catatLog_(ctx, 'ganti_sandi', ctx.user.e, '');
  var adm = DB.get('Admin', ctx.user.id);
  return { token: buatToken_(adm) };
}
