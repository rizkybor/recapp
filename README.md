<div align="center">

<img src="design/logo/recapp-3d-icon.png" width="112" alt="Logo Recapp">

# Recapp

**Every voice, clearly recapped.**

Perekam pintar untuk meeting, briefing, dan evaluasi. Recapp membedakan setiap pembicara, lalu mengubah percakapan menjadi keputusan, tugas, dan recap yang siap ditindaklanjuti.

iPhone · Android (belum diuji) · Versi 1.5.0 · Dibuat oleh Jendela Cakra Digital

</div>

| Beranda | Pilih cara merekam | Merekam | Recap |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/home.jpg" width="200" alt="Daftar catatan"> | <img src="docs/screenshots/record.jpg" width="200" alt="Pilihan Manual dan Auto"> | <img src="docs/screenshots/recording.jpg" width="200" alt="Perekaman berjalan"> | <img src="docs/screenshots/note.jpg" width="200" alt="Ringkasan dan keputusan"> |

## Ringkasan

Mencatat sambil mengikuti rapat membuat orang ketinggalan salah satunya. Dengan Recapp, cukup letakkan HP di tengah meja. Setelah selesai, setiap sesi menjadi catatan berisi ringkasan, poin penting, siapa menyampaikan apa, dan daftar tugas beserta penanggung jawabnya.

Rapat panjang bisa direkam bertahap, misalnya pembukaan dulu, lalu tiap divisi. Setiap sesi punya recap sendiri, dan satu recap keseluruhan merangkum semuanya.

| Jenis | Dipakai saat | Isi recap |
| --- | --- | --- |
| **Meeting** | Berdiskusi dan memutuskan bersama | Keputusan, poin penting, hal yang belum terjawab |
| **Briefing** | Satu orang memberi arahan sebelum bekerja | Tujuan, instruksi penting, yang perlu disiapkan |
| **Evaluation** | Tim menilai pekerjaan yang sudah selesai | Yang berjalan baik, kendala, rencana perbaikan |

## Fitur

**Merekam**
- Jeda, lanjutkan, dan akhiri kapan saja. Rekaman tetap berjalan saat layar terkunci.
- Mode **Auto** (iPhone): merekam saat ada orang berbicara, menunggu saat hening.
- Rekam bertahap per topik atau divisi.

**Recap**
- Membedakan suara Speaker 1, 2, dan seterusnya. Beri nama sekali, seluruh catatan ikut berubah.
- Daftar tugas dengan penanggung jawab dan tenggat yang bisa dicentang.
- **My tasks**: semua tugas dari semua catatan dalam satu daftar, dengan pengingat pada pagi hari tenggatnya.
- Recap per sesi dan recap keseluruhan, dalam bahasa Inggris atau Indonesia.
- Kata kasar disamarkan dari transkrip. AI diminta menyaring hinaan SARA dan menulis recap dengan bahasa yang sopan.

**Membagikan**
- Ikon salin di setiap bagian, bagikan ke aplikasi lain, atau ekspor ke PDF A4.
- Pencarian di semua catatan dan transkrip.

**Kendali dan keamanan**
- Akun per pengguna dengan email dan kata sandi. Catatan akun lain di HP yang sama tidak terlihat.
- Pilih sendiri Gemini, Claude, atau GPT, beserta key dan modelnya.
- Pemakaian token per bulan, dengan batas pengingat sendiri.
- Kunci aplikasi dengan Face ID, sidik jari, atau kode sandi.
- Cadangkan semua catatan dan rekaman ke satu berkas, lalu pulihkan kapan saja.
- Catatan dan rekaman disimpan di HP. Server menghapus audio setelah diproses.

## Tangkapan layar

Isi catatan di gambar adalah contoh.

| Siapa menyampaikan apa | Transkrip per pembicara | Recap keseluruhan | Tugas |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/speakers.jpg" width="200" alt="Poin setiap pembicara"> | <img src="docs/screenshots/transcript.jpg" width="200" alt="Transkrip"> | <img src="docs/screenshots/overall.jpg" width="200" alt="Recap semua sesi"> | <img src="docs/screenshots/tasks.jpg" width="200" alt="Daftar tugas"> |

| Mode Auto | Ekspor PDF | Pengaturan | Mode gelap |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/auto.jpg" width="200" alt="Menunggu suara"> | <img src="docs/screenshots/pdf.jpg" width="200" alt="Membagikan PDF"> | <img src="docs/screenshots/settings.jpg" width="200" alt="Pengaturan AI"> | <img src="docs/screenshots/home-dark.jpg" width="200" alt="Beranda mode gelap"> |

## Cara kerja

```mermaid
flowchart LR
  A[Aplikasi<br>rekaman di HP] -->|HTTPS| B[Server Recapp]
  B -->|audio| C[Deepgram<br>transkrip per pembicara]
  C --> B
  B -->|transkrip tersaring| D[Gemini, Claude, atau GPT]
  D -->|recap| B
  B --> A
```

- `mobile/`: aplikasi (Expo SDK 58, React Native, TypeScript, dan modul Swift untuk mode Auto)
- `server/`: penghubung ke Deepgram dan layanan AI (Node, TypeScript)
- `design/`: logo dan panduan desain

## Menjalankan aplikasi

```sh
cd mobile
npm install
cp .env.example .env    # isi alamat server
npm run ios        # butuh Xcode dan CocoaPods
npm run android    # butuh Android Studio
```

Untuk iPhone sungguhan: `npx expo run:ios --device --configuration Release`.

Jika CocoaPods gagal dengan `Encoding::CompatibilityError`, jalankan `export LANG=en_US.UTF-8` lalu ulangi.

## Pengaturan di aplikasi

Perekam terkunci sampai semua isian di Pengaturan lengkap dan lolos tes:

- **AI for recaps**: Gemini, Claude, atau GPT, beserta key dan modelnya. Key disimpan di Keychain (iPhone) atau Keystore (Android), dikirim ke server lewat HTTPS saat memproses, dan tidak disimpan di server.
- **Notes language**: bahasa isi catatan, English atau Indonesia.

Alamat server ditanam saat build dari `mobile/.env` (lihat `mobile/.env.example`). Setelah mengubahnya, aplikasi harus dibuat ulang.

- **App lock**: Face ID, sidik jari, atau kode sandi untuk membuka catatan. Layar rekam tidak pernah dikunci.

## Merekam

- **Manual** merekam semuanya sampai dijeda atau diakhiri.
- **Auto** (iPhone) menunggu, merekam saat ada orang berbicara, lalu menunggu lagi setelah 3 detik hening. Pengenalan suaranya berjalan di HP lewat SoundAnalysis; kodenya di `mobile/modules/voice-recorder`. Suara 2,5 detik sebelum ucapan terdeteksi ikut disimpan. Bila pengenalnya gagal, semuanya direkam.

Keduanya tetap berjalan saat layar terkunci.

## Tugas dan pengingat

AI mengubah tenggat seperti "Jumat depan" menjadi tanggal, dihitung dari tanggal rekaman. Tenggat yang tidak pasti, misalnya "secepatnya", dibiarkan tanpa tanggal. Ketuk tugasnya untuk menambah atau mengubah tanggal.

Pengingat dijadwalkan di HP sebagai notifikasi lokal, satu per hari, dan disusun ulang setiap kali catatan berubah. Bila App lock aktif, isi tugas tidak ditampilkan di notifikasi.

## Akun

Siapa pun bisa mendaftar dengan nama, email, dan kata sandi. Email dikonfirmasi dengan kode 6 angka, begitu juga saat lupa kata sandi. Akun bisa dihapus sendiri di **Settings**, lalu ketuk emailnya.

Yang disimpan di server hanya nama, email, kata sandi yang sudah diacak (scrypt), dan jumlah menit rekaman. Catatan dan rekaman tetap di HP. Saat keluar, catatan disembunyikan sampai akun itu masuk lagi, dan key AI dihapus dari HP. Catatan dari versi sebelum ada login menjadi milik akun pertama yang masuk.

Saldo Deepgram dipakai bersama, jadi ada jatah 300 menit per pengguna per bulan dan 1.200 menit per hari untuk semua pengguna. Ubah lewat `MINUTES_PER_MONTH` dan `MINUTES_PER_DAY`.

## Cadangan

Di Pengaturan, **Back up** membuat satu berkas `.recapp` berisi semua catatan dan rekaman, lalu membuka pilihan tempat menyimpannya, misalnya iCloud Drive atau Google Drive. **Restore from a backup** memeriksa berkas itu dulu, lalu hanya menambahkan catatan yang belum ada. Catatan yang sudah ada di HP tidak pernah ditimpa.

Berkasnya tidak dikunci kata sandi, jadi simpan di tempat pribadi. Key AI dan pengaturan tidak ikut dicadangkan. Formatnya ada di `mobile/src/lib/backup-format.ts`.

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
cp .env.example .env    # isi DEEPGRAM_API_KEY
npm start
```

Isi `mobile/.env` dengan `http://localhost:8787` untuk simulator, atau alamat seperti `http://192.168.1.10:8787` untuk HP di Wi-Fi yang sama dengan `npm run ios`. Aplikasi versi rilis hanya menerima HTTPS, kecuali `localhost`.

Server menghapus audio setelah diproses dan menyimpan hasilnya di memori paling lama 24 jam. Kebijakan penyimpanan data di Deepgram dan layanan AI berlaku terpisah. Contohnya, isi yang dikirim lewat paket gratis Gemini dipakai Google untuk meningkatkan produknya, dan Claude Opus 5.6 mensyaratkan retensi data 30 hari.

## Memasang di VPS

Server berada di `/opt/recapp` dengan pengguna, Node, dan layanan systemd sendiri, sehingga pembaruan tidak menyentuh aplikasi lain di VPS.

```sh
cd server
./deploy/deploy.sh pengguna@alamat-vps
```

Skrip ini menjalankan pemeriksaan, mengirim rilis baru, dan kembali ke rilis lama bila yang baru tidak sehat. `.env` tidak pernah ikut terkirim; di VPS letaknya `/opt/recapp/shared/.env`. Setelah mengubahnya: `sudo systemctl restart recapp`. Persiapan sekali saja ada di `deploy/setup.sh`.

Kode pendaftaran dikirim lewat SMTP: isi `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, dan `SMTP_PASS`. Selama belum diisi, kodenya dibuat manual.

```sh
sudo recapp-admin list
sudo recapp-admin code <email>              # kode pendaftaran atau lupa kata sandi, berlaku 24 jam
sudo recapp-admin minutes <email> <angka>   # jatah khusus per bulan, atau "default"
sudo recapp-admin remove <email>
```

Data akun ada di `/var/lib/recapp/accounts.db`, di luar folder rilis.

## Pemeriksaan

```sh
cd mobile && npm run typecheck
cd server && npm run typecheck && npm test
```

## Lisensi

Copyright © 2026 Jendela Cakra Digital. Seluruh hak dilindungi. Repo ini terbuka untuk dilihat, tetapi bukan open source: menyalin, mengubah, atau memakainya perlu izin tertulis. Lihat [LICENSE](LICENSE) dan [komponen pihak ketiga](THIRD-PARTY-NOTICES.md).
