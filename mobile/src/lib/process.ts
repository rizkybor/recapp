import { fetchJob, ServerError, uploadRecording } from './api';
import { getNote, listNotes, saveResult, setStatus } from './db';
import { DEMO } from './demo';
import { getMode } from './settings';

const POLL_MS = 3000;
const MAX_NETWORK_FAILURES = 10;
const running = new Set<string>();
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function runServer(id: string, restartFailed: boolean) {
  const note = getNote(id);
  if (!note) return;
  // Tanya dulu ke server, agar rekaman yang sudah terkirim tidak diunggah dan ditagih dua kali.
  let job = await fetchJob(id);
  if (!job || (job.status === 'failed' && restartFailed)) {
    await uploadRecording(note);
    job = { status: 'processing' };
  }
  let failures = 0;
  while (job.status === 'processing') {
    await wait(POLL_MS);
    if (!getNote(id)) return;
    try {
      const next = await fetchJob(id);
      if (!next) throw new ServerError('Server memulai ulang sebelum catatan selesai. Silakan coba lagi.');
      job = next;
      failures = 0;
    } catch (e) {
      if (e instanceof ServerError || ++failures >= MAX_NETWORK_FAILURES) throw e;
    }
  }
  if (job.status === 'failed') throw new ServerError(job.error);
  saveResult(id, job.content, job.transcript, false);
}

async function runDemo(id: string) {
  await wait(1500);
  const note = getNote(id);
  if (note) saveResult(id, DEMO[note.type].content, DEMO[note.type].transcript, true);
}

export async function processNote(id: string, { restartFailed = false } = {}) {
  if (running.has(id)) return;
  running.add(id);
  try {
    setStatus(id, 'processing');
    if (getMode() === 'demo') await runDemo(id);
    else await runServer(id, restartFailed);
  } catch (e) {
    setStatus(
      id,
      'error',
      e instanceof ServerError ? e.message : 'Tidak bisa terhubung ke server. Periksa internet dan alamat server.',
    );
  } finally {
    running.delete(id);
  }
}

/** Melanjutkan catatan yang belum selesai saat aplikasi ditutup. */
export function resumePending() {
  for (const note of listNotes()) if (note.status === 'processing') void processNote(note.id);
}
