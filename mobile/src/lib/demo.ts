import type { NoteContent, NoteType } from './types';

/** Hasil contoh untuk mode demo. Isinya tidak berasal dari rekaman pengguna. */
export const DEMO: Record<NoteType, { content: NoteContent; transcript: string }> = {
  meeting: {
    content: {
      title: 'Rapat Persiapan Peluncuran Website',
      summary:
        'Tim menyepakati peluncuran website pada 20 Januari. Desain halaman utama sudah disetujui, sedangkan halaman produk masih menunggu foto dari klien.',
      sections: [
        { heading: 'Keputusan', items: ['Website diluncurkan pada 20 Januari.', 'Fitur blog ditunda ke tahap kedua.'] },
        { heading: 'Poin penting', items: ['Desain halaman utama sudah disetujui klien.', 'Halaman produk masih menunggu 24 foto.'] },
        { heading: 'Belum terjawab', items: ['Siapa yang memperbarui konten setelah peluncuran?'] },
      ],
      tasks: [
        { task: 'Meminta foto produk ke klien', owner: 'Dina', due: 'Jumat' },
        { task: 'Menyelesaikan halaman kontak', owner: 'Bayu', due: '10 Januari' },
        { task: 'Menyiapkan daftar uji sebelum peluncuran', owner: null, due: null },
      ],
    },
    transcript:
      'Pembicara 1: Kita sepakat website diluncurkan tanggal 20 Januari, ya.\n\nPembicara 2: Setuju. Halaman utama sudah disetujui klien, tapi foto produknya belum masuk, masih 24 foto.\n\nPembicara 1: Dina, tolong minta fotonya paling lambat Jumat. Bayu selesaikan halaman kontak tanggal 10.\n\nPembicara 3: Blognya bagaimana?\n\nPembicara 1: Blog kita tunda ke tahap kedua.',
  },
  briefing: {
    content: {
      title: 'Briefing Acara Temu Pelanggan',
      summary: 'Tim lapangan menerima arahan untuk acara temu pelanggan hari Sabtu dengan target 80 tamu. Semua petugas hadir pukul 07.00.',
      sections: [
        { heading: 'Tujuan', items: ['Memperkenalkan layanan baru kepada 80 pelanggan lama.'] },
        { heading: 'Instruksi penting', items: ['Semua petugas hadir pukul 07.00.', 'Tamu wajib registrasi sebelum masuk ruangan.', 'Keluhan tamu diarahkan ke meja layanan.'] },
        { heading: 'Perlu disiapkan', items: ['Dua meja registrasi', 'Daftar tamu tercetak', 'Pengeras suara cadangan'] },
      ],
      tasks: [
        { task: 'Mencetak daftar tamu', owner: 'Sari', due: 'Jumat sore' },
        { task: 'Menguji pengeras suara', owner: 'Andi', due: 'Sabtu, 07.30' },
      ],
    },
    transcript:
      'Pembicara 1: Sabtu kita kedatangan sekitar 80 pelanggan lama. Tujuannya memperkenalkan layanan baru.\n\nPembicara 1: Semua hadir jam tujuh pagi. Tamu registrasi dulu sebelum masuk. Kalau ada keluhan, arahkan ke meja layanan.\n\nPembicara 2: Daftar tamu saya cetak Jumat sore.\n\nPembicara 3: Pengeras suara saya uji setengah delapan.',
  },
  evaluasi: {
    content: {
      title: 'Evaluasi Layanan Bulan Desember',
      summary: 'Waktu respons membaik dari 6 jam menjadi 2 jam. Kendala utama adalah catatan serah terima antarshift yang sering tidak lengkap.',
      sections: [
        { heading: 'Berjalan baik', items: ['Waktu respons turun dari 6 jam menjadi 2 jam.', 'Jadwal shift baru berjalan lancar.'] },
        { heading: 'Kendala', items: ['Catatan serah terima antarshift sering tidak lengkap.', 'Dua keluhan terlambat ditangani saat akhir pekan.'] },
        { heading: 'Rencana perbaikan', items: ['Menggunakan formulir serah terima yang seragam.', 'Menambah satu petugas piket akhir pekan.'] },
      ],
      tasks: [
        { task: 'Membuat formulir serah terima', owner: 'Rina', due: '5 Januari' },
        { task: 'Menyusun jadwal piket akhir pekan', owner: 'Tono', due: null },
      ],
    },
    transcript:
      'Pembicara 1: Bulan ini waktu respons turun dari enam jam jadi dua jam. Bagus.\n\nPembicara 2: Yang masih jadi masalah, catatan serah terima antarshift sering tidak lengkap. Dua keluhan akhir pekan jadi terlambat.\n\nPembicara 1: Rina, tolong buat formulirnya sebelum tanggal 5. Tono susun jadwal piket tambahan untuk akhir pekan.',
  },
};
