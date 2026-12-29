# Panduan desain Recapp

Recapp mengubah suara rapat menjadi catatan yang siap ditindaklanjuti. Tampilannya tenang dan mudah dibaca, dengan satu titik merah yang selalu berarti mikrofon.

## Prinsip

1. **Catatan yang menonjol.** Warna dan hiasan dipakai seperlunya, supaya keputusan dan tugas cepat ditemukan.
2. **Merah berarti rekam.** `record` hanya untuk merekam, menghapus, dan pesan gagal. Jangan memakainya untuk promosi atau hiasan.
3. **Pengguna selalu tahu keadaannya.** Terkunci, sedang merekam, dijeda, diproses, dan gagal selalu ditulis dengan kata-kata, tidak hanya dengan warna.
4. **Satu tindakan utama per layar.** Tindakan lain memakai tombol kedua atau ikon.

## Logo

Lembar catatan 3D dengan gelombang suara di atas dan satu baris tulisan di bawah. Bola merah di sudutnya adalah titik rekam: suara menjadi catatan.

- `recapp-icon.png` untuk ikon aplikasi, dengan varian gelap dan tinted. `recapp-mark.png` (latar transparan) untuk layar pembuka dan materi lain. `recapp-mark-mono.svg` untuk cetak satu warna atau ukuran di bawah 29 px.
- Sisakan ruang kosong di sekelilingnya minimal setengah lebar bola merah.
- Jangan mengubah warna, sudut kemiringan, atau arah cahaya, dan jangan menambah bayangan baru.
- Nama ditulis **Recapp**, dengan R besar dan dua huruf p.

Semua gambar 3D dirender dari `design/3d/scene.js` (three.js), dengan ukuran dan sudut di `jobs.json`. Pakai berkas itu untuk membuat ikon baru agar bahan dan cahayanya sama.

## Warna

- `primary` (biru tinta) untuk tindakan utama, tautan, dan tab aktif.
- `bg` untuk latar layar, `surface` untuk kartu di atasnya. Kartu dibedakan dengan warna latar, tanpa garis tepi dan bayangan.
- Setiap jenis catatan punya warna, ikon, dan nama sendiri: `meeting` biru, `briefing` hijau kebiruan, `evaluasi` ungu. Ketiganya selalu muncul bersama ikon atau nama.
- Layar rekam memakai kelompok `stage` yang selalu gelap, baik HP sedang dalam mode terang maupun gelap.
- Semua pasangan teks dan latar memiliki kontras minimal 4,5:1 di kedua mode.

## Huruf

Plus Jakarta Sans, dalam empat ketebalan: 400, 500, 600, dan 700. Pakai enam gaya yang tersedia (`display`, `title`, `heading`, `body`, `label`, `small`). Isi catatan selalu `body`, dan tidak ada teks di bawah 13 px. Ukuran huruf mengikuti setelan aksesibilitas HP. Angka yang berjalan memakai digit selebar sama.

## Jarak dan bentuk

Tepi layar dan isi kartu memakai `space-lg`. Sudut kartu `radius-lg`, tombol `radius-md`, kolom isian `radius-sm`. Area sentuh minimal 44 px, termasuk ruang sentuh tambahan di sekitar ikon kecil.

## Ikon

- Jenis catatan memakai ikon 3D (`TypeImage`) pada ukuran 30 px ke atas: dua orang untuk meeting, megafon untuk briefing, papan ceklis untuk evaluasi. Di bawah itu, pakai versi datarnya.
- Tombol dan navigasi memakai ikon datar: SF Symbols di iPhone dan Material Symbols di Android, daftarnya di `mobile/src/components/icon.tsx`. Ikon 3D tidak dipakai untuk tombol.
- Ikon tanpa tulisan harus punya label untuk pembaca layar.

## Gerak dan getaran

Gerakan hanya untuk memberi tahu keadaan, misalnya gelombang suara yang mengikuti mikrofon. Getaran ringan saat memilih, dan getaran sedang saat perekaman dimulai.

## Bahasa

Bahasa Indonesia yang sopan dan langsung, dengan huruf besar hanya di awal kalimat. Sapa dengan "Anda".

| Pakai | Hindari |
| --- | --- |
| Rekam baru | Mulai Sekarang! |
| Tidak bisa terhubung ke server. Periksa internet dan alamat server. | Error 503 |
| Rekaman tetap tersimpan di HP. | Jangan khawatir! |
| Buang rekaman ini? | Apakah Anda yakin? |

Pesan gagal menyebutkan apa yang terjadi, apa yang tetap aman, dan apa yang bisa dilakukan.

## Sumber nilai

Nilai yang dipakai aplikasi ada di `mobile/src/lib/theme.ts`. Kalau nilainya berubah, ubah di sana dulu, lalu samakan panduan ini.
