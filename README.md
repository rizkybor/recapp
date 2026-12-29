# Recapp

Dibuat oleh Jendela Cakra Digital.

*Every voice, clearly recapped.*

Aplikasi iPhone dan Android untuk merekam meeting, briefing, atau evaluasi, lalu mengubahnya menjadi catatan penting: ringkasan, poin per jenis rapat, dan daftar tugas.

- `mobile/`: aplikasi (Expo SDK 58, React Native, TypeScript)
- `server/`: penghubung ke Deepgram (transkrip) dan Claude, Gemini, atau GPT (rangkuman)

## Menjalankan aplikasi

```sh
cd mobile
npm install
cp .env.example .env    # isi alamat dan kode akses server
npm run ios        # butuh Xcode dan CocoaPods
npm run android    # butuh Android Studio
```

Untuk iPhone sungguhan: `npx expo run:ios --device --configuration Release`.

Jika CocoaPods gagal dengan `Encoding::CompatibilityError`, jalankan `export LANG=en_US.UTF-8` lalu ulangi.

## Pengaturan di aplikasi

Perekam terkunci sampai semua isian di Pengaturan lengkap dan lolos tes:

- **AI for recaps**: Gemini, Claude, atau GPT, beserta key dan modelnya. Key disimpan di Keychain (iPhone) atau Keystore (Android), dikirim ke server lewat HTTPS saat memproses, dan tidak disimpan di server.
- **Notes language**: bahasa isi catatan, English atau Indonesia.

Alamat server dan kode aksesnya ditanam saat build dari `mobile/.env` (lihat `mobile/.env.example`). Setelah mengubahnya, aplikasi harus dibuat ulang. Kode itu bisa dibaca dari berkas aplikasinya, jadi sebelum aplikasi dibagikan ke umum, ganti dengan login per pengguna.

- **App lock**: Face ID, sidik jari, atau kode sandi untuk membuka catatan. Layar rekam tidak pernah dikunci.

## Merekam

- **Manual** merekam semuanya sampai dijeda atau diakhiri.
- **Auto** (iPhone) menunggu, merekam saat ada orang berbicara, lalu menunggu lagi setelah 3 detik hening. Pengenalan suaranya berjalan di HP lewat SoundAnalysis; kodenya di `mobile/modules/voice-recorder`. Suara 2,5 detik sebelum ucapan terdeteksi ikut disimpan. Bila pengenalnya gagal, semuanya direkam.

Keduanya tetap berjalan saat layar terkunci.

## Pembicara

Deepgram memisahkan suara menjadi Speaker 1, Speaker 2, dan seterusnya, lalu AI merangkum apa yang disampaikan masing-masing. Ketuk pembicara di catatan untuk memberi nama; seluruh catatan ikut berubah. Nomor hanya berlaku di dalam satu sesi. Suara yang sangat mirip atau berbicara bersamaan bisa tertukar.

## Bahasa yang tidak pantas

Kata kasar disamarkan memakai daftar di `server/src/clean.ts`. Hinaan terhadap suku, agama, ras, atau golongan dinilai AI dari konteksnya, karena kata yang sama bisa wajar. Audio aslinya di HP tidak diubah.

## Rapat bertahap

Tekan **Record next session** pada sebuah catatan untuk menambah sesi, misalnya per divisi. Setiap sesi punya catatannya sendiri. **Create overall recap** menggabungkan semua sesi menjadi satu ringkasan dan satu daftar tugas; bila sesi berubah, aplikasi menawarkan untuk memperbaruinya.

## Menjalankan server di komputer sendiri

Butuh Node 22.18 atau lebih baru.

```sh
cd server
npm install
cp .env.example .env    # isi RECAPP_TOKEN dan DEEPGRAM_API_KEY
npm start
```

Isi `mobile/.env` dengan `http://localhost:8787` untuk simulator, atau alamat seperti `http://192.168.1.10:8787` untuk HP di Wi-Fi yang sama dengan `npm run ios`. Aplikasi versi rilis hanya menerima HTTPS, kecuali `localhost`.

Server menghapus audio setelah diproses dan menyimpan hasilnya di memori paling lama 24 jam. Jumlah rekaman dibatasi 200 per hari agar kode akses yang bocor tidak menghabiskan saldo Deepgram. Kebijakan penyimpanan data di Deepgram dan layanan AI berlaku terpisah. Contohnya, isi yang dikirim lewat paket gratis Gemini dipakai Google untuk meningkatkan produknya, dan Claude Opus 5.6 mensyaratkan retensi data 30 hari.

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
