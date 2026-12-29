# Recapp

Aplikasi iPhone dan Android untuk merekam meeting, briefing, atau evaluasi, lalu mengubahnya menjadi catatan penting: ringkasan, poin per jenis rapat, dan daftar tugas.

- `mobile/`: aplikasi (Expo SDK 58, React Native, TypeScript)
- `server/`: penghubung ke Deepgram (transkrip) dan Claude (rangkuman)

## Mencoba mode demo

Mode demo aktif sejak awal dan tidak membutuhkan server maupun API key. Suara benar-benar direkam dan disimpan di HP, tetapi isi catatannya hanya contoh.

```sh
cd mobile
npm install
npm run ios        # butuh Xcode dan CocoaPods
npm run android    # butuh Android Studio
```

Untuk iPhone sungguhan: `npx expo run:ios --device`.

Jika CocoaPods gagal dengan `Encoding::CompatibilityError`, jalankan `export LANG=en_US.UTF-8` lalu ulangi.

## Memakai AI sungguhan

Butuh Node 22.18 atau lebih baru.

```sh
cd server
npm install
cp .env.example .env    # isi RECAPP_TOKEN dan DEEPGRAM_API_KEY
ant auth login          # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm start
```

Di aplikasi, buka Pengaturan, pilih Server, lalu isi alamat (misalnya `http://192.168.1.10:8787` saat HP dan komputer satu Wi-Fi) dan kode akses yang sama dengan `RECAPP_TOKEN`.

Untuk pemakaian di luar jaringan sendiri, pasang server di belakang HTTPS. Android versi rilis juga menolak alamat `http://`.

Server menghapus audio setelah diproses dan menyimpan hasilnya di memori paling lama 24 jam. Kebijakan penyimpanan data di Deepgram dan Anthropic berlaku terpisah; model Claude Opus 5.6 mensyaratkan retensi data 30 hari.

## Pemeriksaan

```sh
cd mobile && npm run typecheck
cd server && npm run typecheck && npm test
```
