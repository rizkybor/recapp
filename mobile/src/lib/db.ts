import { File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { useEffect, useState } from 'react';

import type { Note, NoteContent } from './types';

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
`);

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
});

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export function listNotes(): Note[] {
  return db.getAllSync<Row>('SELECT * FROM notes ORDER BY created_at DESC').map(toNote);
}

export function getNote(id: string): Note | null {
  const row = db.getFirstSync<Row>('SELECT * FROM notes WHERE id = ?', id);
  return row ? toNote(row) : null;
}

export function insertNote(n: Note) {
  db.runSync(
    'INSERT INTO notes (id, type, title, created_at, duration_ms, audio_path, status, error, is_demo, content, transcript) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    n.id, n.type, n.title, n.createdAt, n.durationMs, n.audioPath, n.status, n.error,
    n.isDemo ? 1 : 0, n.content ? JSON.stringify(n.content) : null, n.transcript,
  );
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
  changed();
}

export function saveContent(id: string, content: NoteContent) {
  db.runSync('UPDATE notes SET title = ?, content = ? WHERE id = ?', content.title, JSON.stringify(content), id);
  changed();
}

export const audioFile = (note: Pick<Note, 'audioPath'>) => new File(Paths.document, note.audioPath);

export function deleteNote(note: Note) {
  db.runSync('DELETE FROM notes WHERE id = ?', note.id);
  const file = audioFile(note);
  if (file.exists) file.delete();
  changed();
}

export function getSetting(key: string): string | null {
  return db.getFirstSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)?.value ?? null;
}

export function setSetting(key: string, value: string) {
  db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, value);
  changed();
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
