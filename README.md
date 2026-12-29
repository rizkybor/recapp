# Recapp

Aplikasi iPhone dan Android untuk merekam meeting, briefing, atau evaluasi, lalu mengubahnya menjadi catatan penting: ringkasan, poin per jenis rapat, dan daftar tugas.

- `mobile/`: aplikasi (Expo SDK 58, React Native, TypeScript)
- `server/`: penghubung ke Deepgram (transkrip) dan Claude, Gemini, atau GPT (rangkuman)

## Menjalankan aplikasi

```sh
cd mobile
npm install
npm run ios        # butuh Xcode dan CocoaPods
npm run android    # butuh Android Studio
```

Untuk iPhone sungguhan: `npx expo run:ios --device --configuration Release`.

Jika CocoaPods gagal dengan `Encoding::CompatibilityError`, jalankan `export LANG=en_US.UTF-8` lalu ulangi.

## Pengaturan di aplikasi

Perekam terkunci sampai semua isian di Pengaturan lengkap dan lolos tes:

- **AI perangkum**: Gemini, Claude, atau GPT, beserta key dan modelnya. Key disimpan di Keychain (iPhone) atau Keystore (Android), dikirim ke server lewat HTTPS saat memproses, dan tidak disimpan di server.
- **Server Recapp**: alamat server dan kode akses, yaitu `RECAPP_TOKEN` di `.env` server.

## Rapat bertahap

Tekan **Rekam sesi berikutnya** pada sebuah catatan untuk menambah sesi, misalnya per divisi. Setiap sesi punya catatannya sendiri. **Buat recap keseluruhan** menggabungkan semua sesi menjadi satu ringkasan dan satu daftar tugas; bila sesi berubah, aplikasi menawarkan untuk memperbaruinya.

## Menjalankan server di komputer sendiri

Butuh Node 22.18 atau lebih baru.

```sh
cd server
npm install
cp .env.example .env    # isi RECAPP_TOKEN dan DEEPGRAM_API_KEY
npm start
```

HP dan komputer harus satu Wi-Fi, lalu isi alamat server seperti `http://192.168.1.10:8787`. Di luar jaringan sendiri, pakai HTTPS. Android versi rilis selalu menolak `http://`.

Server menghapus audio setelah diproses dan menyimpan hasilnya di memori paling lama 24 jam. Kebijakan penyimpanan data di Deepgram dan layanan AI berlaku terpisah. Contohnya, isi yang dikirim lewat paket gratis Gemini dipakai Google untuk meningkatkan produknya, dan Claude Opus 5.6 mensyaratkan retensi data 30 hari.

## Memasang di VPS

Server berada di `/opt/recapp` dengan pengguna, Node, dan layanan systemd sendiri, sehingga pembaruan tidak menyentuh aplikasi lain di VPS.

```sh
cd server
./deploy/deploy.sh pengguna@alamat-vps
```

Skrip ini menjalankan pemeriksaan, mengirim rilis baru, dan kembali ke rilis lama bila yang baru tidak sehat. `.env` tidak pernah ikut terkirim; di VPS letaknya `/opt/recapp/shared/.env`. Setelah mengubahnya: `sudo systemctl restart recapp`. Persiapan sekali saja ada di `deploy/setup.sh`.

## Pemeriksaan

```sh
cd mobile && npm run typecheck
cd server && npm run typecheck && npm test
```
