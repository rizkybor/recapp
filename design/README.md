# Panduan desain Recapp

Recapp mengubah suara rapat menjadi catatan yang siap ditindaklanjuti. Tampilannya tenang dan mudah dibaca, dengan warna netral dan satu titik merah yang selalu berarti mikrofon.

## Prinsip

1. **Catatan yang menonjol.** Warna dan hiasan dipakai seperlunya, supaya keputusan dan tugas cepat ditemukan.
2. **Merah berarti rekam.** `record` hanya untuk merekam, menghapus, dan pesan gagal. Jangan memakainya untuk promosi atau hiasan.
3. **Pengguna selalu tahu keadaannya.** Terkunci, sedang merekam, dijeda, diproses, dan gagal selalu ditulis dengan kata-kata, tidak hanya dengan warna.
4. **Satu tindakan utama per layar.** Tindakan lain memakai tombol kedua atau ikon.

## Logo

Huruf R dari satu garis yang menyambung, dengan titik rekam di dalamnya: suara yang ditangkap menjadi catatan.

- **2D** (`recapp-2d-*`) adalah logo utama: ikon aplikasi, bagian atas layar, dan animasi pembuka. Di latar terang garisnya hitam, di latar gelap putih. `mono` untuk cetak satu warna.
- **3D** (`recapp-3d-*`) untuk ukuran besar, minimal 100 px: halaman About, panduan, dan materi promosi. Jangan dipakai untuk ukuran kecil.
- Warna logo hanya hitam `#0E1116`, putih, dan merah `#FF4B36`. Jangan memakai latar berwarna.
- Sisakan ruang kosong di sekelilingnya minimal selebar titik merah. Jangan memiringkan, meregangkan, atau menghilangkan titiknya.
- Nama ditulis **Recapp**.

Kedua versi dibuat dari bentuk yang sama. Versi 3D dirender dari `design/3d/scene.js` (three.js): `node render.mjs jobs.json`, lalu `node export.mjs <folder repo>`.

## Layar pembuka

HP lebih dulu menampilkan titik merah saja. Aplikasi melanjutkannya: titik berdenyut, garis R tergambar mengelilinginya, lalu nama, garis pemuatan, versi, dan pembuatnya muncul. Lamanya sekitar 3,5 detik. Bila pengguna menyalakan Reduce Motion, logo langsung tampil utuh.

## Warna

- `primary` (hitam, atau putih di mode gelap) untuk tindakan utama, tautan, dan tab aktif.
- `bg` untuk latar layar, `surface` untuk kartu di atasnya. Kartu dibedakan dengan warna latar, tanpa garis tepi dan bayangan.
- Setiap jenis catatan punya warna, ikon, dan nama sendiri: `meeting` biru, `briefing` hijau kebiruan, `evaluasi` oranye. Ketiganya selalu muncul bersama ikon atau nama.
- Layar rekam memakai kelompok `stage` yang selalu gelap, baik HP sedang dalam mode terang maupun gelap.
- Semua pasangan teks dan latar memiliki kontras minimal 4,5:1 di kedua mode.

## Huruf

Plus Jakarta Sans, dalam empat ketebalan: 400, 500, 600, dan 700. Pakai tujuh gaya yang tersedia (`display`, `title`, `heading`, `body`, `label`, `small`, `caption`). Isi catatan selalu `body`. `caption` (11 px) hanya untuk keterangan pendek di bawah tombol layar rekam; teks lain minimal 13 px. Ukuran huruf mengikuti setelan aksesibilitas HP. Angka yang berjalan memakai digit selebar sama.

## Jarak dan bentuk

Tepi layar dan isi kartu memakai `space-lg`. Sudut kartu `radius-lg`, tombol `radius-md`, kolom isian `radius-sm`. Area sentuh minimal 44 px, termasuk ruang sentuh tambahan di sekitar ikon kecil.

## Ikon

- Jenis catatan memakai ikon 3D (`TypeImage`) pada ukuran 30 px ke atas: dua orang untuk meeting, megafon untuk briefing, papan ceklis untuk evaluasi. Di bawah itu, pakai versi datarnya.
- Tombol dan navigasi memakai ikon datar: SF Symbols di iPhone dan Material Symbols di Android, daftarnya di `mobile/src/components/icon.tsx`. Ikon 3D tidak dipakai untuk tombol.
- Ikon tanpa tulisan harus punya label untuk pembaca layar.

## Gerak dan getaran

Gerakan hanya untuk memberi tahu keadaan, misalnya gelombang suara yang mengikuti mikrofon. Getaran ringan saat memilih, dan getaran sedang saat perekaman dimulai.

Momen berhasil (key terpasang, rekaman tersimpan, recap jadi) dan hapus memakai `components/moment.tsx`: kartu kecil di tengah selama sekitar dua detik, tidak menghalangi sentuhan, dan tidak muncul saat merekam. Dengan Reduce Motion, gambarnya langsung tampil jadi.

## Bahasa

Seluruh teks aplikasi berbahasa Inggris yang sederhana dan langsung, dengan huruf besar hanya di awal kalimat.

| Pakai | Hindari |
| --- | --- |
| New recording | Get Started Now! |
| Could not reach the server. Check your internet connection. | Error 503 |
| Your recording is still on this phone. | Don't worry! |
| Discard this recording? | Are you sure? |

Pesan gagal menyebutkan apa yang terjadi, apa yang tetap aman, dan apa yang bisa dilakukan.

## Sumber nilai

Nilai yang dipakai aplikasi ada di `mobile/src/lib/theme.ts`. Kalau nilainya berubah, ubah di sana dulu, lalu samakan panduan ini.
