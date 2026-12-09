/* Admin.gs — Kelola akun admin (khusus superadmin) dan log aktivitas. Sandi tersimpan di Script Properties. */

function aksiAdmin_() {
  var SA = ['superadmin'];
  return {
    'admin.list': { peran: SA, fn: adminList_ },
    'admin.simpan': { peran: SA, tulis: true, fn: adminSimpan_ },
    'admin.resetSandi': { peran: SA, tulis: true, fn: adminResetSandi_ },
    'log.list': { peran: SA, fn: logList_ }
  };
}

function adminList_() {
  return DB.all('Admin').map(function (a) {
    return { id: a.id, email: a.email, nama: a.nama, peran: a.peran, aktif: bool_(a.aktif), dibuat_oleh: a.dibuat_oleh, dibuat_pada: a.dibuat_pada, login_terakhir: a.login_terakhir };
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
    if (a.id === ctx.user.id && (!o.aktif || o.peran !== 'superadmin')) throw galat_('VALIDATION', 'Anda tidak bisa menonaktifkan atau menurunkan peran akun sendiri.');
    if (lama.peran === 'superadmin' && (o.peran !== 'superadmin' || !o.aktif) && !superadminAktifLain_(a.id)) {
      throw galat_('VALIDATION', 'Harus ada minimal satu superadmin aktif.');
    }
    DB.update('Admin', a.id, o);
    if (!o.aktif || o.peran !== lama.peran || o.email !== lama.email) cabutSesi_(a.id);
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
