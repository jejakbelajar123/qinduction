/* Admin.gs — Kelola akun admin (khusus superadmin), ganti email dengan verifikasi tautan, dan log aktivitas.
 * Sandi & permintaan ganti email tersimpan di Script Properties (PW_<id>, GE_<id>). */

function aksiAdmin_() {
  var SA = ['superadmin'];
  return {
    'admin.list': { peran: SA, fn: adminList_ },
    'admin.simpan': { peran: SA, tulis: true, fn: adminSimpan_ },
    'admin.resetSandi': { peran: SA, tulis: true, fn: adminResetSandi_ },
    'admin.mintaGantiEmail': { peran: SEMUA_ADMIN, tulis: true, kunciSendiri: true, fn: adminMintaGantiEmail_ },
    'admin.batalGantiEmail': { peran: SEMUA_ADMIN, tulis: true, fn: adminBatalGantiEmail_ },
    'admin.verifikasiEmail': { publik: true, tulis: true, kunciSendiri: true, fn: adminVerifikasiEmail_ },
    'log.list': { peran: SA, fn: logList_ }
  };
}

function adminList_() {
  return DB.all('Admin').map(function (a) {
    var t = emailTertunda_(a.id);
    return {
      id: a.id, email: a.email, nama: a.nama, peran: a.peran, aktif: bool_(a.aktif), dibuat_oleh: a.dibuat_oleh, dibuat_pada: a.dibuat_pada,
      login_terakhir: a.login_terakhir, email_tertunda: t ? { email: t.e, sampai: t.x } : null
    };
  }).sort(function (a, b) { return (a.peran === 'superadmin' ? 0 : 1) - (b.peran === 'superadmin' ? 0 : 1) || String(a.nama).localeCompare(String(b.nama)); });
}

function superadminAktifLain_(kecualiId) {
  return DB.all('Admin').some(function (a) { return a.id !== kecualiId && a.peran === 'superadmin' && bool_(a.aktif); });
}

function adminSimpan_(ctx, p) {
  var a = p.admin || {}, g = {};
  var o = { email: teks_(a.email, 120).toLowerCase(), nama: teks_(a.nama, 80), peran: a.peran === 'superadmin' ? 'superadmin' : 'admin', aktif: a.aktif === undefined ? true : bool_(a.aktif) };
  if (!validEmail_(o.email)) g.email = 'Format email tidak valid';
  if (o.nama.length < 3) g.nama = 'Nama minimal 3 huruf';
  var sama = cariAdminEmail_(o.email);
  if (sama && sama.id !== a.id) g.email = 'Email sudah dipakai admin lain';
  if (Object.keys(g).length) throw galat_('VALIDATION', 'Periksa kembali isian admin.', g);

  if (a.id && DB.get('Admin', a.id)) {
    var lama = DB.get('Admin', a.id);
    if (o.email !== String(lama.email).toLowerCase()) {
      throw galat_('VALIDATION', 'Email diganti lewat tombol "Ganti email" agar alamat baru diverifikasi dulu.', { email: 'Pakai tombol Ganti email (perlu verifikasi)' });
    }
    o.email = lama.email;
    if (a.id === ctx.user.id && (!o.aktif || o.peran !== 'superadmin')) throw galat_('VALIDATION', 'Anda tidak bisa menonaktifkan atau menurunkan peran akun sendiri.');
    if (lama.peran === 'superadmin' && (o.peran !== 'superadmin' || !o.aktif) && !superadminAktifLain_(a.id)) {
      throw galat_('VALIDATION', 'Harus ada minimal satu superadmin aktif.');
    }
    DB.update('Admin', a.id, o);
    if (!o.aktif || o.peran !== lama.peran) cabutSesi_(a.id);
    catatLog_(ctx, 'ubah_admin', o.email, { peran: o.peran, aktif: o.aktif });
    return { id: a.id };
  }
  o.id = 'A' + uuid_().slice(0, 10).toUpperCase();
  o.dibuat_oleh = ctx.user.e;
  o.dibuat_pada = sekarangIso_();
  o.login_terakhir = '';
  var sandi = sandiAcak_(12);
  simpanSandi_(o.id, sandi);
  DB.insert('Admin', [o]);
  catatLog_(ctx, 'tambah_admin', o.email, { peran: o.peran });
  return { id: o.id, sandiAwal: sandi };
}

/* ---------- Ganti email: berlaku setelah tautan di email BARU dibuka (bukti email aktif) ---------- */
var GANTI_EMAIL_JAM = 24;

function emailTertunda_(id) {
  try {
    var v = prop_('GE_' + id);
    if (!v) return null;
    var t = JSON.parse(v);
    return t && t.x > Date.now() ? t : null;
  } catch (e) { return null; }
}
function bolehUbahAdmin_(ctx, id) {
  if (id !== ctx.user.id && ctx.user.r !== 'superadmin') throw galat_('FORBIDDEN', 'Hanya superadmin yang bisa mengganti email admin lain.');
}
function asalPortal_(asal) {
  asal = String(asal || '').split('#')[0].split('?')[0];
  if (asal.length > 300 || !(/^https:\/\/[^\s"'<>]+$/.test(asal) || /^http:\/\/localhost(:\d+)?\/[^\s"'<>]*$/.test(asal))) {
    throw galat_('VALIDATION', 'Alamat portal admin tidak valid. Buka portal dari alamat resminya lalu coba lagi.');
  }
  return asal;
}

function adminMintaGantiEmail_(ctx, p) {
  var id = teks_(p.id, 20) || ctx.user.id;
  bolehUbahAdmin_(ctx, id);
  var adm = DB.get('Admin', id);
  if (!adm) throw galat_('NOT_FOUND', 'Admin tidak ditemukan.');
  var baru = teks_(p.email_baru, 120).toLowerCase();
  if (!validEmail_(baru)) throw galat_('VALIDATION', 'Format email tidak valid.', { email_baru: 'Format email tidak valid' });
  if (baru === String(adm.email).toLowerCase()) throw galat_('VALIDATION', 'Email baru sama dengan email sekarang.', { email_baru: 'Sama dengan email sekarang' });
  var lain = cariAdminEmail_(baru);
  if (lain && lain.id !== id) throw galat_('VALIDATION', 'Email sudah dipakai admin lain.', { email_baru: 'Sudah dipakai admin lain' });
  var asal = asalPortal_(p.asal);
  var c = CacheService.getScriptCache(), kc = 'ge_n_' + ctx.user.id, n = Number(c.get(kc) || 0);
  if (n >= 5) throw galat_('LIMIT', 'Terlalu banyak permintaan ganti email. Coba lagi dalam 1 jam.');
  if (MailApp.getRemainingDailyQuota() < 1) throw galat_('LIMIT', 'Kuota email harian Google sudah habis. Coba lagi besok.');
  var x = Date.now() + GANTI_EMAIL_JAM * 3600e3, nonce = acak_(16);
  var link = asal + '#verifikasi-email=' + tokenKhusus_('ganti_email', { id: id, e: baru, n: nonce, x: x });
  var k = konfig_(), isi = emailVerifikasi_(adm, baru, link, ctx.user.e);
  try {
    MailApp.sendEmail({ to: baru, subject: 'Konfirmasi email baru akun admin ' + APP_NAMA, htmlBody: isi.html, body: isi.teks, name: k.nama_pengirim || APP_NAMA });
  } catch (e) {
    throw galat_('VALIDATION', 'Email verifikasi gagal dikirim ke ' + baru + '. Periksa alamatnya.', { email_baru: 'Gagal dikirim, periksa alamat' });
  }
  c.put(kc, String(n + 1), 3600);
  setProp_('GE_' + id, JSON.stringify({ e: baru, n: nonce, x: x, oleh: ctx.user.e }));
  catatLog_(ctx, 'minta_ganti_email', adm.email, 'ke ' + baru);
  return { email_baru: baru, berlaku_jam: GANTI_EMAIL_JAM, sampai: x };
}

function adminBatalGantiEmail_(ctx, p) {
  var id = teks_(p.id, 20) || ctx.user.id;
  bolehUbahAdmin_(ctx, id);
  if (!emailTertunda_(id)) return { dibatalkan: false };
  delProp_('GE_' + id);
  catatLog_(ctx, 'batal_ganti_email', (DB.get('Admin', id) || {}).email || id, '');
  return { dibatalkan: true };
}

function adminVerifikasiEmail_(ctx, p) {
  var t = bacaTokenKhusus_('ganti_email', p.t);
  if (!t) throw galat_('TOKEN_TIDAK_VALID', 'Tautan verifikasi tidak valid atau sudah kedaluwarsa (' + GANTI_EMAIL_JAM + ' jam). Minta tautan baru dari portal admin.');
  var hasil = kunci_(function () {
    var adm = DB.get('Admin', t.id);
    if (!adm) throw galat_('NOT_FOUND', 'Akun admin tidak ditemukan.');
    if (String(adm.email).toLowerCase() === t.e) return { email: t.e, nama: adm.nama, sudah: true };
    var simpan = emailTertunda_(t.id);
    if (!simpan || simpan.n !== t.n || simpan.e !== t.e) {
      throw galat_('TOKEN_TIDAK_VALID', 'Tautan ini sudah tidak berlaku karena ada permintaan yang lebih baru atau permintaan dibatalkan.');
    }
    var lain = cariAdminEmail_(t.e);
    if (lain && lain.id !== t.id) throw galat_('VALIDATION', 'Email ' + t.e + ' sudah dipakai admin lain.');
    var lama = adm.email;
    DB.update('Admin', t.id, { email: t.e });
    delProp_('GE_' + t.id);
    cabutSesi_(t.id);
    CacheService.getScriptCache().remove('kunci_login_' + t.e);
    catatLog_({ user: { e: t.e } }, 'ganti_email', lama, 'menjadi ' + t.e);
    return { email: t.e, nama: adm.nama, lama: lama };
  });
  /* Pemberitahuan ke email lama (di luar lock) */
  if (hasil.lama && validEmail_(hasil.lama)) {
    try {
      MailApp.sendEmail({
        to: hasil.lama, subject: 'Email akun admin ' + APP_NAMA + ' telah diganti', name: konfig_().nama_pengirim || APP_NAMA,
        body: 'Halo ' + (hasil.nama || '') + ',\n\nEmail login akun admin ' + APP_NAMA + ' Anda telah diganti menjadi ' + hasil.email + '.\nBila Anda tidak merasa melakukannya, segera hubungi superadmin.'
      });
    } catch (e) { }
  }
  return { id: t.id, email: hasil.email, nama: hasil.nama || '', sudah: !!hasil.sudah };
}

function emailVerifikasi_(adm, baru, link, oleh) {
  var e = escHtml_, diri = String(oleh).toLowerCase() === String(adm.email).toLowerCase();
  var html = '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#3C3C3C">' +
    '<div style="background:#58CC02;color:#fff;padding:18px 22px;border-radius:16px 16px 0 0;font-size:20px;font-weight:bold">' + e(APP_NAMA) + ' · Konfirmasi email</div>' +
    '<div style="border:2px solid #E5E5E5;border-top:0;border-radius:0 0 16px 16px;padding:20px 22px">' +
    '<p>Halo <b>' + e(adm.nama) + '</b>,</p>' +
    '<p>' + (diri ? 'Anda' : 'Superadmin (' + e(oleh) + ')') + ' meminta email login akun admin ' + e(APP_NAMA) + ' diganti dari <b>' + e(adm.email) + '</b> menjadi <b>' + e(baru) + '</b>.</p>' +
    '<p>Klik tombol di bawah untuk mengonfirmasi bahwa email ini aktif dan milik Anda. Email login baru langsung berlaku setelah tombol diklik.</p>' +
    '<p style="text-align:center;margin:24px 0"><a href="' + e(link) + '" style="background:#58CC02;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:14px;display:inline-block">Konfirmasi email baru</a></p>' +
    '<p style="font-size:13px;color:#777">Tautan berlaku ' + GANTI_EMAIL_JAM + ' jam. Bila Anda tidak meminta perubahan ini, abaikan email ini; email login tidak akan berubah.</p></div></div>';
  var teks = 'Halo ' + adm.nama + ',\nKonfirmasi email baru akun admin ' + APP_NAMA + ' (' + adm.email + ' → ' + baru + ') dengan membuka tautan berikut dalam ' + GANTI_EMAIL_JAM + ' jam:\n' + link + '\nAbaikan bila Anda tidak memintanya.';
  return { html: html, teks: teks };
}

function adminResetSandi_(ctx, p) {
  var a = DB.get('Admin', p.id);
  if (!a) throw galat_('NOT_FOUND', 'Admin tidak ditemukan.');
  var sandi = sandiAcak_(12);
  simpanSandi_(a.id, sandi);
  cabutSesi_(a.id);
  catatLog_(ctx, 'reset_sandi_admin', a.email, '');
  return { id: a.id, sandiBaru: sandi };
}

function logList_(ctx, p) {
  var r = rentang_(p);
  return DB.all('Log').filter(function (l) {
    var t = String(l.waktu).slice(0, 10);
    return t >= r.dari && t <= r.sampai;
  }).sort(function (a, b) { return String(b.waktu).localeCompare(String(a.waktu)); }).slice(0, 1000)
    .map(function (l) { return { waktu: l.waktu, email_admin: l.email_admin, aksi: l.aksi, objek: l.objek, detail: l.detail }; });
}
