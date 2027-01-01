import { join } from 'node:path';

/** STATE_DIRECTORY diisi systemd (/var/lib/recapp), di luar folder rilis agar akun tidak hilang saat server diperbarui. */
export const databasePath = () => join(process.env.STATE_DIRECTORY || '.', 'accounts.db');
