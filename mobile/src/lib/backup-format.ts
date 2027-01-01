import { type Note, type NoteContent, NOTE_TYPES } from './types';

/**
 * Isi berkas cadangan: 8 byte penanda, 4 byte panjang daftar, daftar catatan (JSON), lalu semua audio berurutan.
 * Audio disambung apa adanya agar rekaman berjam-jam tidak perlu dimuat ke memori sekaligus.
 */
const MAGIC = 'RECAPP01';
export const HEAD_BYTES = MAGIC.length + 4;

export class BackupError extends Error {}
const damaged = () => new BackupError('This backup file is incomplete or damaged. Try another copy.');

/** size 0 berarti rekamannya sudah tidak ada saat cadangan dibuat. */
export type BackupEntry = { note: Note; size: number };
export type Backup = { createdAt: number; entries: BackupEntry[] };

export function encodeHead(backup: Backup): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify(backup));
  const out = new Uint8Array(HEAD_BYTES + json.length);
  out.set(new TextEncoder().encode(MAGIC));
  new DataView(out.buffer).setUint32(MAGIC.length, json.length);
  out.set(json, HEAD_BYTES);
  return out;
}

/** Panjang daftar catatan dari awal berkas. */
export function readHead(head: Uint8Array, fileSize: number): number {
  if (head.length < HEAD_BYTES || String.fromCharCode(...head.subarray(0, MAGIC.length)) !== MAGIC) {
    throw new BackupError('This is not a Recapp backup. Choose a file that ends with .recapp.');
  }
  const length = new DataView(head.buffer, head.byteOffset).getUint32(MAGIC.length);
  if (HEAD_BYTES + length > fileSize) throw damaged();
  return length;
}

export function readList(json: Uint8Array, fileSize: number): Backup {
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder().decode(json));
  } catch {
    throw damaged();
  }
  if (!isObject(data) || !isCount(data.createdAt) || !Array.isArray(data.entries) || !data.entries.every(isEntry)) throw damaged();
  const backup = data as Backup;
  if (new Set(backup.entries.map((e) => e.note.id)).size !== backup.entries.length) throw damaged();
  // Berkas yang terpotong saat diunduh ketahuan di sini, sebelum ada yang ditulis ke HP.
  if (HEAD_BYTES + json.length + backup.entries.reduce((sum, e) => sum + e.size, 0) !== fileSize) throw damaged();
  return backup;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (x: unknown): x is string => typeof x === 'string';
const isTextOrNull = (x: unknown) => x === null || isText(x);
const isCount = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
const isTexts = (x: unknown) => Array.isArray(x) && x.every(isText);
// id dipakai sebagai nama berkas, jadi tidak boleh memuat garis miring atau titik.
const isId = (x: unknown) => isText(x) && /^[\w-]{1,64}$/.test(x);

function isContent(x: unknown): x is NoteContent {
  return (
    isObject(x) && isText(x.title) && isText(x.summary) &&
    Array.isArray(x.sections) && x.sections.every((s) => isObject(s) && isText(s.heading) && isTexts(s.items)) &&
    Array.isArray(x.tasks) && x.tasks.every((t) => isObject(t) && isText(t.task) && isTextOrNull(t.owner) && isTextOrNull(t.due) && (t.dueDate == null || (isText(t.dueDate) && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(t.dueDate)))) &&
    (x.speakers === undefined || (Array.isArray(x.speakers) && x.speakers.every((s) => isObject(s) && isText(s.label) && isTextOrNull(s.name) && isTexts(s.points))))
  );
}

function isEntry(x: unknown): x is BackupEntry {
  if (!isObject(x) || !isCount(x.size) || !isObject(x.note)) return false;
  const n = x.note;
  return (
    isId(n.id) && (NOTE_TYPES as readonly unknown[]).includes(n.type) && isText(n.title) && isCount(n.createdAt) &&
    typeof n.durationMs === 'number' && n.durationMs >= 0 && isText(n.audioPath) && (n.audioPath !== '' || x.size === 0) &&
    ['draft', 'processing', 'ready', 'error'].includes(n.status as string) && isTextOrNull(n.error) && typeof n.isDemo === 'boolean' &&
    (n.content === null || isContent(n.content)) && (n.status !== 'ready' || n.content !== null) && isTextOrNull(n.transcript) &&
    (n.parentId === null || isId(n.parentId)) && isTextOrNull(n.topic)
  );
}

export type RestorePlan = {
  insert: Note[];
  /** Catatan di HP yang di cadangan sudah menjadi sesi dari rapat yang dipulihkan. */
  adopt: { id: string; parentId: string }[];
  /** Rapat di HP yang mendapat sesi tambahan, sehingga recap keseluruhannya perlu diperbarui. */
  outdated: string[];
};

/** Hanya menambah yang belum ada. Catatan yang sudah ada di HP tidak pernah ditimpa. */
export function planRestore(current: Pick<Note, 'id' | 'parentId' | 'audioPath'>[], entries: BackupEntry[]): RestorePlan {
  const here = new Map(current.map((n) => [n.id, n]));
  const meetings = new Set(entries.filter((e) => e.note.audioPath === '').map((e) => e.note.id));
  const hereMeetings = new Set(current.filter((n) => n.audioPath === '').map((n) => n.id));
  const busy = new Set(current.map((n) => n.parentId));

  const adopt: RestorePlan['adopt'] = [];
  const sessions: Note[] = [];
  for (const { note } of entries) {
    if (meetings.has(note.id)) continue;
    const parentId = note.parentId && (meetings.has(note.parentId) || hereMeetings.has(note.parentId)) ? note.parentId : null;
    const mine = here.get(note.id);
    if (!mine) sessions.push(clean({ ...note, parentId, audioPath: `restored-${note.id}.m4a` }));
    else if (parentId && !mine.parentId && !hereMeetings.has(mine.id) && !busy.has(mine.id)) adopt.push({ id: mine.id, parentId });
  }
  const parents = new Set([...sessions, ...adopt].map((x) => x.parentId));
  // Rapat tanpa satu sesi pun tidak dipulihkan.
  const restored = entries.filter((e) => meetings.has(e.note.id) && !here.has(e.note.id) && parents.has(e.note.id));
  return {
    insert: [...restored.map((e) => clean({ ...e.note, parentId: null })), ...sessions],
    adopt,
    outdated: [...hereMeetings].filter((id) => parents.has(id)),
  };
}

/** Pekerjaan yang sedang berjalan saat dicadangkan tidak bisa dilanjutkan dari HP lain. */
function clean(note: Note): Note {
  const next = { ...note, jobId: null };
  if (note.status !== 'processing') return next;
  if (note.audioPath === '') return { ...next, status: 'draft', error: null };
  return { ...next, status: 'error', error: 'This recording was backed up before its notes were finished.' };
}
