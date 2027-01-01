/**
 * Mengelola akun dari VPS:
 *   sudo recapp-admin list
 *   sudo recapp-admin code <email>             kode verifikasi atau atur ulang kata sandi, berlaku 24 jam
 *   sudo recapp-admin minutes <email> <angka>  jatah menit per bulan; "default" untuk jatah umum
 *   sudo recapp-admin remove <email>
 */
import { createAccounts } from './accounts.ts';
import { databasePath } from './paths.ts';

const { admin } = createAccounts({ path: databasePath(), sendMail: null });
const [command, email = '', value = ''] = process.argv.slice(2);
const need = (ok: unknown, message: string) => {
  if (!ok) {
    console.error(message);
    process.exit(1);
  }
};
const unknown = `Tidak ada akun dengan email ${email}.`;

if (command === 'list') {
  for (const u of admin.list()) console.log(`${u.email}  ${u.name}  ${u.verified ? 'aktif' : 'belum verifikasi'}  ${Math.ceil(u.seconds / 60)} dari ${u.minutes ?? 'jatah umum'} menit bulan ini`);
} else if (command === 'code') {
  const code = admin.code(email);
  need(code, unknown);
  console.log(`Kode untuk ${email}: ${code} (berlaku 24 jam)`);
} else if (command === 'minutes') {
  need(value === 'default' || /^\d{1,6}$/.test(value), 'Isi jumlah menit, atau "default".');
  need(admin.setMinutes(email, value === 'default' ? null : Number(value)), unknown);
  console.log('Tersimpan.');
} else if (command === 'remove') {
  need(admin.remove(email), unknown);
  console.log('Akun dihapus.');
} else need(false, 'Perintah: list | code <email> | minutes <email> <angka|default> | remove <email>');
