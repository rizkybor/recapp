/** Pesannya aman dan berguna untuk ditampilkan kepada pengguna aplikasi. */
export class UserError extends Error {}

/** Gangguan di pihak layanan, bukan kesalahan pengaturan pengguna. */
export class BusyError extends UserError {}
