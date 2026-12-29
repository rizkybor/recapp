import { UploadType } from 'expo-file-system';

import { audioFile } from './db';
import { getServerUrl, getToken } from './settings';
import type { Note, NoteContent } from './types';

export type RemoteJob =
  | { status: 'processing' }
  | { status: 'failed'; error: string }
  | { status: 'done'; content: NoteContent; transcript: string };

/** Kesalahan yang tidak akan hilang dengan mencoba ulang otomatis. */
export class ServerError extends Error {}

async function connection() {
  const url = getServerUrl();
  if (!url) throw new ServerError('Alamat server belum diisi di Pengaturan.');
  return { url, headers: { Authorization: `Bearer ${await getToken()}` } };
}

function messageFor(status: number, body: string) {
  if (status === 401) return 'Kode akses server salah. Periksa Pengaturan.';
  try {
    const parsed = JSON.parse(body) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    // Bukan JSON, misalnya halaman galat dari proxy.
  }
  return `Server menjawab dengan kode ${status}.`;
}

async function get(path: string) {
  const { url, headers } = await connection();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 15_000);
  try {
    const res = await fetch(url + path, { headers, signal: abort.signal });
    return { status: res.status, body: await res.text() };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkServer() {
  const res = await get('/v1/status');
  if (res.status !== 200) throw new ServerError(messageFor(res.status, res.body));
}

/** null berarti server belum mengenal rekaman ini. */
export async function fetchJob(id: string): Promise<RemoteJob | null> {
  const res = await get(`/v1/recaps/${id}`);
  if (res.status === 404) return null;
  if (res.status >= 500) throw new Error(messageFor(res.status, res.body));
  if (res.status !== 200) throw new ServerError(messageFor(res.status, res.body));
  return JSON.parse(res.body) as RemoteJob;
}

export async function uploadRecording(note: Note) {
  const { url, headers } = await connection();
  const file = audioFile(note);
  if (!file.exists) throw new ServerError('File rekaman tidak ditemukan di HP ini.');
  const res = await file.upload(`${url}/v1/recaps/${note.id}?type=${note.type}&recordedAt=${note.createdAt}`, {
    httpMethod: 'PUT',
    uploadType: UploadType.BINARY_CONTENT,
    headers: { ...headers, 'Content-Type': 'audio/mp4' },
    sessionType: 'background',
  });
  if (res.status !== 202) throw new ServerError(messageFor(res.status, res.body));
}
