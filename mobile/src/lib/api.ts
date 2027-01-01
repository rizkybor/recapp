import { UploadType } from 'expo-file-system';

import { authHeader, expireSession } from './account';
import { audioFile } from './db';
import { callServer, messageFor, ServerError, serverUrl } from './server';
import { getLanguage, getSetup } from './settings';
import { type Note, type NoteContent, sessionName, type Usage } from './types';

export { ServerError };

export type RemoteJob =
  | { status: 'processing' }
  | { status: 'failed'; error: string }
  | { status: 'done'; content: NoteContent; transcript: string; usage?: Usage };

/** Pengaturan sudah benar, tetapi layanan AI sedang sibuk. */
export class BusyError extends ServerError {}

async function headers() {
  const auth = await authHeader();
  const { provider, key, model } = await getSetup();
  if (!key) throw new ServerError('Setup is incomplete. Add your AI key in Settings.');
  return { ...auth, 'X-AI-Provider': provider, 'X-AI-Model': model, 'X-AI-Key': key };
}

async function request(path: string, init: { method?: string; body?: string } = {}, timeoutMs?: number) {
  const res = await callServer(path, { ...init, headers: await headers() }, timeoutMs);
  if (res.status === 401) expireSession();
  return res;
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
  const file = audioFile(note);
  if (!file.exists) throw new ServerError('The recording file is no longer on this phone.');
  const res = await file.upload(`${serverUrl()}/v1/recaps/${note.id}?type=${note.type}&recordedAt=${note.createdAt}&topic=${encodeURIComponent(note.topic ?? '')}&language=${getLanguage()}`, {
    httpMethod: 'PUT',
    uploadType: UploadType.BINARY_CONTENT,
    headers: { ...(await headers()), 'Content-Type': 'audio/mp4' },
    sessionType: 'background',
  });
  if (res.status === 401) expireSession();
  if (res.status !== 202) throw new ServerError(messageFor(res.status, res.body));
}

export async function requestOverview(jobId: string, meeting: Note, sessions: Note[]) {
  const body = JSON.stringify({
    sessions: sessions.map((s) => ({ name: sessionName(s).slice(0, 200), recordedAt: s.createdAt, content: s.content })),
  });
  const res = await request(`/v1/recaps/${jobId}?type=${meeting.type}&language=${getLanguage()}`, { method: 'PUT', body });
  if (res.status !== 202) throw new ServerError(messageFor(res.status, res.body));
}
