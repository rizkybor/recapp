import { UploadType } from 'expo-file-system';

import { audioFile } from './db';
import { getLanguage, getSetup, SERVER } from './settings';
import { type Note, type NoteContent, sessionName, type Usage } from './types';

export type RemoteJob =
  | { status: 'processing' }
  | { status: 'failed'; error: string }
  | { status: 'done'; content: NoteContent; transcript: string; usage?: Usage };

/** Kesalahan yang tidak akan hilang dengan mencoba ulang otomatis. */
export class ServerError extends Error {}

/** Pengaturan sudah benar, tetapi layanan AI sedang sibuk. */
export class BusyError extends ServerError {}

async function connection() {
  if (!SERVER.url || !SERVER.token) throw new ServerError('This build of Recapp has no server configured.');
  // Kode akses, key, dan rekaman tidak boleh lewat jalur tanpa enkripsi, kecuali server uji di komputer ini.
  if (!__DEV__ && !/^https:\/\/|^http:\/\/localhost(:|$)/.test(SERVER.url)) throw new ServerError('This build of Recapp has an insecure server address.');
  const { provider, key, model } = await getSetup();
  if (!key) throw new ServerError('Setup is incomplete. Add your AI key in Settings.');
  return { url: SERVER.url, headers: { Authorization: `Bearer ${SERVER.token}`, 'X-AI-Provider': provider, 'X-AI-Model': model, 'X-AI-Key': key } };
}

function messageFor(status: number, body: string) {
  if (status === 401) return 'This version of Recapp is no longer accepted by the server. Please update the app.';
  try {
    const parsed = JSON.parse(body) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    // Bukan JSON, misalnya halaman galat dari proxy.
  }
  return `The server answered with code ${status}.`;
}

async function request(path: string, init: { method?: string; body?: string } = {}, timeoutMs = 15_000) {
  const { url, headers } = await connection();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetch(url + path, {
      ...init,
      headers: init.body ? { ...headers, 'Content-Type': 'application/json' } : headers,
      signal: abort.signal,
    });
    return { status: res.status, body: await res.text() };
  } finally {
    clearTimeout(timer);
  }
}

/** Memastikan server, key, dan model bisa dipakai. */
export async function checkSetup() {
  const server = await request('/v1/status');
  if (server.status !== 200) throw new ServerError(messageFor(server.status, server.body));
  const ai = await request('/v1/ai-check', { method: 'POST' }, 58_000);
  if (ai.status === 503) throw new BusyError(messageFor(ai.status, ai.body));
  if (ai.status !== 200) throw new ServerError(messageFor(ai.status, ai.body));
  return (JSON.parse(ai.body) as { usage?: Usage }).usage;
}

/** null berarti server belum mengenal rekaman ini. */
export async function fetchJob(id: string): Promise<RemoteJob | null> {
  const res = await request(`/v1/recaps/${id}`);
  if (res.status === 404) return null;
  if (res.status >= 500) throw new Error(messageFor(res.status, res.body));
  if (res.status !== 200) throw new ServerError(messageFor(res.status, res.body));
  return JSON.parse(res.body) as RemoteJob;
}

export async function uploadRecording(note: Note) {
  const { url, headers } = await connection();
  const file = audioFile(note);
  if (!file.exists) throw new ServerError('The recording file is no longer on this phone.');
  const res = await file.upload(`${url}/v1/recaps/${note.id}?type=${note.type}&recordedAt=${note.createdAt}&topic=${encodeURIComponent(note.topic ?? '')}&language=${getLanguage()}`, {
    httpMethod: 'PUT',
    uploadType: UploadType.BINARY_CONTENT,
    headers: { ...headers, 'Content-Type': 'audio/mp4' },
    sessionType: 'background',
  });
  if (res.status !== 202) throw new ServerError(messageFor(res.status, res.body));
}

export async function requestOverview(jobId: string, meeting: Note, sessions: Note[]) {
  const body = JSON.stringify({
    sessions: sessions.map((s) => ({ name: sessionName(s).slice(0, 200), recordedAt: s.createdAt, content: s.content })),
  });
  const res = await request(`/v1/recaps/${jobId}?type=${meeting.type}&language=${getLanguage()}`, { method: 'PUT', body });
  if (res.status !== 202) throw new ServerError(messageFor(res.status, res.body));
}
