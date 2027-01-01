import { File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { useEffect, useState } from 'react';

import type { RestorePlan } from './backup-format';
import { isMeeting, type Note, type NoteContent, type Task } from './types';

const db = SQLite.openDatabaseSync('recapp.db');
db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL,
    audio_path TEXT NOT NULL,
    status TEXT NOT NULL,
    error TEXT,
    is_demo INTEGER NOT NULL,
    content TEXT,
    transcript TEXT
  );
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS usage (month TEXT NOT NULL, provider TEXT NOT NULL, tokens INTEGER NOT NULL, requests INTEGER NOT NULL, PRIMARY KEY (month, provider));
`);

if (db.getFirstSync<{ user_version: number }>('PRAGMA user_version')!.user_version < 1) {
  db.withTransactionSync(() => {
    db.execSync(`
      ALTER TABLE notes ADD COLUMN parent_id TEXT;
      ALTER TABLE notes ADD COLUMN topic TEXT;
      ALTER TABLE notes ADD COLUMN job_id TEXT;
      PRAGMA user_version = 1;
    `);
  });
}

if (db.getFirstSync<{ user_version: number }>('PRAGMA user_version')!.user_version < 2) {
  db.withTransactionSync(() => {
    db.execSync(`
      ALTER TABLE notes ADD COLUMN owner TEXT;
      PRAGMA user_version = 2;
    `);
  });
}

type Row = {
  id: string;
  type: Note['type'];
  title: string;
  created_at: number;
  duration_ms: number;
  audio_path: string;
  status: Note['status'];
  error: string | null;
  is_demo: number;
  content: string | null;
  transcript: string | null;
  parent_id: string | null;
  topic: string | null;
  job_id: string | null;
};

const toNote = (r: Row): Note => ({
  id: r.id,
  type: r.type,
  title: r.title,
  createdAt: r.created_at,
  durationMs: r.duration_ms,
  audioPath: r.audio_path,
  status: r.status,
  error: r.error,
  isDemo: r.is_demo === 1,
  content: r.content ? (JSON.parse(r.content) as NoteContent) : null,
  transcript: r.transcript,
  parentId: r.parent_id,
  topic: r.topic,
  jobId: r.job_id,
});

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Email akun di HP ini. Catatan akun lain di HP yang sama tidak pernah ditampilkan. */
const owner = () => getSetting('accountEmail') ?? '';

export function listNotes(): Note[] {
  return db.getAllSync<Row>('SELECT * FROM notes WHERE owner = ? ORDER BY created_at DESC', owner()).map(toNote);
}

/** Catatan dari sebelum ada login menjadi milik akun pertama yang masuk. */
export const claimNotes = (email: string) => db.runSync('UPDATE notes SET owner = ? WHERE owner IS NULL', email);

/** Nomor catatan milik akun lain di HP ini. */
export const foreignIds = () => new Set(db.getAllSync<{ id: string }>('SELECT id FROM notes WHERE owner IS NOT ?', owner()).map((r) => r.id));

export function getNote(id: string): Note | null {
  const row = db.getFirstSync<Row>('SELECT * FROM notes WHERE id = ?', id);
  return row ? toNote(row) : null;
}

export function listSessions(parentId: string): Note[] {
  return db.getAllSync<Row>('SELECT * FROM notes WHERE parent_id = ? ORDER BY created_at', parentId).map(toNote);
}

/** Recap keseluruhan perlu dibuat ulang karena isi sesinya berubah. */
const markOutdated = (id: string) => db.runSync("UPDATE notes SET status = 'draft', error = NULL WHERE id = ?", id);

/** Menyimpan sesi lanjutan. Catatan tunggal diubah menjadi rapat dengan catatan itu sebagai sesi pertama. */
export function insertSession(session: Note, continuedId: string, newMeetingId: string): string {
  let meetingId = continuedId;
  db.withTransactionSync(() => {
    const continued = getNote(continuedId);
    if (!continued) throw new Error('Meeting not found');
    if (!isMeeting(continued)) {
      meetingId = newMeetingId;
      insertRow({
        ...continued, id: newMeetingId, durationMs: 0, audioPath: '', status: 'draft', error: null,
        isDemo: false, content: null, transcript: null, topic: null, jobId: null,
      });
      db.runSync('UPDATE notes SET parent_id = ? WHERE id = ?', newMeetingId, continuedId);
    }
    insertRow({ ...session, parentId: meetingId });
    markOutdated(meetingId);
  });
  changed();
  return meetingId;
}

export function startOverview(id: string, jobId: string) {
  db.runSync("UPDATE notes SET status = 'processing', error = NULL, job_id = ? WHERE id = ?", jobId, id);
  changed();
}

/** Bila sesi berubah selama recap dibuat, statusnya tetap draft agar pengguna tahu perlu diperbarui. */
export function saveOverview(id: string, content: NoteContent, isDemo: boolean) {
  db.runSync(
    "UPDATE notes SET status = CASE WHEN status = 'processing' THEN 'ready' ELSE status END, title = ?, content = ?, is_demo = ? WHERE id = ?",
    content.title, JSON.stringify(content), isDemo ? 1 : 0, id,
  );
  changed();
}

export function insertNote(n: Note) {
  insertRow(n);
  changed();
}

function insertRow(n: Note) {
  db.runSync(
    'INSERT INTO notes (id, type, title, created_at, duration_ms, audio_path, status, error, is_demo, content, transcript, parent_id, topic, job_id, owner) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    n.id, n.type, n.title, n.createdAt, n.durationMs, n.audioPath, n.status, n.error,
    n.isDemo ? 1 : 0, n.content ? JSON.stringify(n.content) : null, n.transcript,
    n.parentId, n.topic, n.jobId, owner(),
  );
}

/** Semua atau tidak sama sekali: bila satu gagal, tidak ada yang berubah. */
export function applyRestore({ insert, adopt, outdated }: RestorePlan) {
  db.withTransactionSync(() => {
    insert.forEach(insertRow);
    for (const { id, parentId } of adopt) db.runSync('UPDATE notes SET parent_id = ? WHERE id = ?', parentId, id);
    outdated.forEach(markOutdated);
  });
  changed();
}

export function setStatus(id: string, status: Note['status'], error: string | null = null) {
  db.runSync('UPDATE notes SET status = ?, error = ? WHERE id = ?', status, error, id);
  changed();
}

export function saveResult(id: string, content: NoteContent, transcript: string, isDemo: boolean) {
  db.runSync(
    "UPDATE notes SET status = 'ready', error = NULL, title = ?, content = ?, transcript = ?, is_demo = ? WHERE id = ?",
    content.title, JSON.stringify(content), transcript, isDemo ? 1 : 0, id,
  );
  const parentId = getNote(id)?.parentId;
  if (parentId) markOutdated(parentId);
  changed();
}

export function saveContent(id: string, content: NoteContent) {
  db.runSync('UPDATE notes SET title = ?, content = ? WHERE id = ?', content.title, JSON.stringify(content), id);
  changed();
}

/**
 * Mengubah satu tugas. Tugas yang sama di recap keseluruhan dan sesinya ikut berubah,
 * agar yang sudah dicentang tidak muncul lagi dari catatan lain di rapat itu.
 */
export function saveTask(id: string, index: number, patch: Partial<Task>) {
  const note = getNote(id);
  const old = note?.content?.tasks[index];
  if (!note || !old) return;
  const related = isMeeting(note) ? listSessions(id) : note.parentId ? [getNote(note.parentId), ...listSessions(note.parentId)] : [];
  db.withTransactionSync(() => {
    for (const n of [note, ...related.filter((r) => r && r.id !== id)]) {
      if (!n?.content) continue;
      const tasks = n.content.tasks.map((t, i) => ((n.id === id ? i === index : t.task === old.task) ? { ...t, ...patch } : t));
      db.runSync('UPDATE notes SET content = ? WHERE id = ?', JSON.stringify({ ...n.content, tasks }), n.id);
    }
  });
  changed();
}

/** Nama pembicara berubah, jadi recap keseluruhan perlu diperbarui juga. */
export function saveSpeakers(id: string, content: NoteContent, transcript: string) {
  db.runSync('UPDATE notes SET transcript = ? WHERE id = ?', transcript, id);
  const parentId = getNote(id)?.parentId;
  if (parentId) markOutdated(parentId);
  saveContent(id, content);
}

/** Hasil edit pengguna; mencentang tugas cukup memakai saveContent. */
export function saveEdit(id: string, content: NoteContent, topic: string | null) {
  db.runSync('UPDATE notes SET topic = ? WHERE id = ?', topic, id);
  const parentId = getNote(id)?.parentId;
  if (parentId) markOutdated(parentId);
  saveContent(id, content);
}

export const audioFile = (note: Pick<Note, 'audioPath'>) => new File(Paths.document, note.audioPath);

export function deleteNote(note: Note) {
  const removed = [note, ...listSessions(note.id)];
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM notes WHERE id = ? OR parent_id = ?', note.id, note.id);
    if (note.parentId) {
      if (listSessions(note.parentId).length > 0) markOutdated(note.parentId);
      else db.runSync('DELETE FROM notes WHERE id = ?', note.parentId);
    }
  });
  for (const n of removed) {
    if (isMeeting(n)) continue;
    const file = audioFile(n);
    if (file.exists) file.delete();
  }
  changed();
}

export function getSetting(key: string): string | null {
  return db.getFirstSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)?.value ?? null;
}

export function setSetting(key: string, value: string) {
  db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, value);
  changed();
}

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export function addUsage(provider: string, tokens: number) {
  db.runSync(
    'INSERT INTO usage (month, provider, tokens, requests) VALUES (?, ?, ?, 1) ON CONFLICT (month, provider) DO UPDATE SET tokens = tokens + excluded.tokens, requests = requests + 1',
    thisMonth(), provider, tokens,
  );
  changed();
}

/** Pemakaian AI bulan ini yang tercatat oleh Recapp di HP ini. */
export const getUsage = (provider: string) =>
  db.getFirstSync<{ tokens: number; requests: number }>('SELECT tokens, requests FROM usage WHERE month = ? AND provider = ?', thisMonth(), provider) ?? { tokens: 0, requests: 0 };

export function onChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Membaca ulang data setiap kali database berubah. */
export function useLive<T>(read: () => T): T {
  const [, bump] = useState(0);
  useEffect(() => {
    const listener = () => bump((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return read();
}
