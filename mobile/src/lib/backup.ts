import { Directory, File, FileMode, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { type Backup, BackupError, encodeHead, HEAD_BYTES, planRestore, readHead, readList } from './backup-format';
import { applyRestore, audioFile, foreignIds, getSetting, listNotes, setSetting } from './db';
import { isMeeting, type Note } from './types';

export { BackupError };

const PREFIX = 'Recapp backup ';
const CHUNK = 1024 * 1024;
/** Ruang yang disisakan agar HP tidak benar-benar penuh. */
const SPARE = 100 * CHUNK;

export const getLastBackup = () => Number(getSetting('lastBackup') ?? 0);
export const setLastBackup = (ms: number) => setSetting('lastBackup', String(ms));

type Progress = (part: number) => void;
type Handle = ReturnType<File['open']>;

async function pour(from: Handle, to: Handle, size: number, moved: (bytes: number) => void) {
  for (let left = size; left > 0; ) {
    const bytes = await from.readBytes(Math.min(CHUNK, left));
    if (bytes.length === 0) throw new Error('Berkas lebih pendek dari yang tercatat');
    await to.writeBytes(bytes);
    left -= bytes.length;
    moved(bytes.length);
  }
}

function counter(total: number, progress: Progress) {
  let done = 0;
  return (bytes: number) => progress(total ? (done += bytes) / total : 1);
}

function needSpace(bytes: number) {
  if (Paths.availableDiskSpace < bytes + SPARE) {
    throw new BackupError(`This phone needs about ${Math.ceil((bytes + SPARE) / 1e6)} MB of free space. Free up some space, then try again.`);
  }
}

const audioSize = (n: Note) => {
  if (isMeeting(n)) return 0;
  const file = audioFile(n);
  return file.exists ? file.size : 0;
};

export function backupSize() {
  return listNotes().reduce((sum, n) => sum + audioSize(n), 0);
}

function removeOldBackups() {
  for (const item of new Directory(Paths.cache).list()) {
    if (item instanceof File && decodeURIComponent(item.uri).includes(`/${PREFIX}`)) item.delete();
  }
}

/** Membuat satu berkas berisi semua catatan dan rekaman, lalu membuka pilihan tempat menyimpannya. */
export async function createBackup(progress: Progress) {
  const now = new Date();
  const backup: Backup = { createdAt: now.getTime(), entries: listNotes().map((note) => ({ note, size: audioSize(note) })) };
  const total = backup.entries.reduce((sum, e) => sum + e.size, 0);
  removeOldBackups();
  needSpace(total);

  const two = (n: number) => String(n).padStart(2, '0');
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}`;
  const file = new File(Paths.cache, `${PREFIX}${day}.recapp`);
  try {
    file.create({ overwrite: true });
    const out = file.open(FileMode.WriteOnly);
    try {
      await out.writeBytes(encodeHead(backup));
      const moved = counter(total, progress);
      for (const { note, size } of backup.entries) {
        if (size === 0) continue;
        const audio = audioFile(note).open(FileMode.ReadOnly);
        try {
          await pour(audio, out, size, moved);
        } finally {
          audio.close();
        }
      }
    } finally {
      out.close();
    }
    await Sharing.shareAsync(file.uri, { mimeType: 'application/octet-stream', UTI: 'public.data', dialogTitle: 'Save your backup' });
  } catch (e) {
    if (file.exists) file.delete();
    throw e;
  }
  // Android sudah kembali sebelum aplikasi penerima selesai membaca; di sana dihapus saat cadangan berikutnya.
  if (Platform.OS === 'ios' && file.exists) file.delete();
}

export type Opened = { file: File; backup: Backup; start: number; fresh: number };

/** Memilih berkas cadangan dan memeriksa isinya, tanpa mengubah apa pun. null berarti dibatalkan. */
export async function openBackup(): Promise<Opened | null> {
  const picked = await File.pickFileAsync({ mimeTypes: '*/*' });
  if (picked.canceled) return null;
  const file = picked.result;
  try {
    const input = file.open(FileMode.ReadOnly);
    try {
      const size = input.size ?? 0;
      const length = readHead(await input.readBytes(HEAD_BYTES), size);
      const backup = readList(await input.readBytes(length), size);
      const foreign = foreignIds();
      if (backup.entries.some((e) => foreign.has(e.note.id))) {
        throw new BackupError('These notes belong to another account on this phone. Sign in with that account to restore them.');
      }
      const fresh = planRestore(listNotes(), backup.entries).insert.filter((n) => !isMeeting(n)).length;
      return { file, backup, start: HEAD_BYTES + length, fresh };
    } finally {
      input.close();
    }
  } catch (e) {
    closeBackup(file);
    throw e;
  }
}

/** iOS memberi salinan sementara yang harus dibuang. Di Android ini berkas asli milik pengguna, jadi tidak disentuh. */
export function closeBackup(file: File) {
  if (Platform.OS === 'ios' && file.exists) file.delete();
}

/** Audio ditulis lebih dulu; catatan baru muncul setelah semuanya lengkap, sehingga kegagalan tidak meninggalkan catatan setengah jadi. */
export async function restoreBackup({ file, backup, start }: Opened, progress: Progress) {
  const plan = planRestore(listNotes(), backup.entries);
  const incoming = new Map(plan.insert.filter((n) => !isMeeting(n)).map((n) => [n.id, n]));
  const total = backup.entries.reduce((sum, e) => sum + (incoming.has(e.note.id) ? e.size : 0), 0);
  needSpace(total);
  const written: File[] = [];
  try {
    const input = file.open(FileMode.ReadOnly);
    try {
      const moved = counter(total, progress);
      let at = start;
      for (const { note, size } of backup.entries) {
        const target = incoming.get(note.id);
        if (target && size > 0) {
          const audio = audioFile(target);
          written.push(audio);
          audio.create({ overwrite: true });
          const out = audio.open(FileMode.WriteOnly);
          try {
            input.offset = at;
            await pour(input, out, size, moved);
          } finally {
            out.close();
          }
        }
        at += size;
      }
    } finally {
      input.close();
    }
    applyRestore(plan);
  } catch (e) {
    for (const audio of written) if (audio.exists) audio.delete();
    throw e;
  }
}
