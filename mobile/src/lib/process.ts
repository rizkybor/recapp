import * as Crypto from 'expo-crypto';
import { AppState } from 'react-native';

import { fetchJob, type RemoteJob, requestOverview, ServerError, uploadRecording } from './api';
import { getNote, listNotes, listSessions, saveOverview, saveResult, setStatus, startOverview } from './db';
import { count } from './format';
import { isRecording } from './lock';
import { showMoment } from './moment';
import { getProvider, recordUsage } from './settings';
import { isMeeting } from './types';

/** Jeda antar pertanyaan ke server: mulai sering, lalu melambat untuk rekaman panjang. */
const POLL_MS = [2000, 3000, 4000, 6000, 8000, 10_000];
const MAX_NETWORK_FAILURES = 10;
const running = new Set<string>();
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Done = Extract<RemoteJob, { status: 'done' }>;

/** Mengirim pekerjaan bila perlu lalu menunggu hasilnya. null berarti hasilnya sudah tidak dibutuhkan. */
async function runJob(jobId: string, send: () => Promise<void>, wanted: () => boolean, restartFailed: boolean): Promise<Done | null> {
  const provider = getProvider();
  // Tanya dulu ke server, agar yang sudah terkirim tidak diproses dan ditagih dua kali.
  let job = await fetchJob(jobId);
  if (!job || (job.status === 'failed' && restartFailed)) {
    await send();
    job = { status: 'processing' };
  }
  let failures = 0;
  let asked = 0;
  while (job.status === 'processing') {
    await wait(POLL_MS[Math.min(asked++, POLL_MS.length - 1)]);
    if (!wanted()) return null;
    try {
      const next = await fetchJob(jobId);
      if (!next) throw new ServerError('The server restarted before this note was finished. Please try again.');
      job = next;
      failures = 0;
    } catch (e) {
      if (e instanceof ServerError || ++failures >= MAX_NETWORK_FAILURES) throw e;
    }
  }
  if (job.status === 'failed') throw new ServerError(job.error);
  recordUsage(provider, job.usage);
  return wanted() ? job : null;
}

async function runServer(id: string, restartFailed: boolean) {
  const note = getNote(id);
  if (!note) return;
  const job = await runJob(id, () => uploadRecording(note), () => getNote(id) !== null, restartFailed);
  if (!job) return;
  saveResult(id, job.content, job.transcript, false);
  celebrate('Your recap is ready', job.content.title);
}

/** Tidak ditampilkan saat merekam, agar tidak mengganggu sesi yang sedang berjalan. */
function celebrate(title: string, text: string) {
  if (AppState.currentState === 'active' && !isRecording()) showMoment({ kind: 'ready', title, text });
}

const errorText = (e: unknown) =>
  e instanceof ServerError ? e.message : 'Could not reach the server. Check your internet connection.';

export async function processNote(id: string, { restartFailed = false } = {}) {
  if (running.has(id)) return;
  running.add(id);
  try {
    setStatus(id, 'processing');
    await runServer(id, restartFailed);
  } catch (e) {
    setStatus(id, 'error', errorText(e));
  } finally {
    running.delete(id);
  }
}

/** Membuat recap keseluruhan dari sesi yang catatannya sudah jadi. */
export function createOverview(id: string) {
  const jobId = Crypto.randomUUID();
  startOverview(id, jobId);
  return runOverview(id, jobId);
}

async function runOverview(id: string, jobId: string) {
  // Permintaan yang lebih baru menggantikan yang ini.
  const wanted = () => getNote(id)?.jobId === jobId;
  try {
    const sessions = listSessions(id).filter((s) => s.status === 'ready' && s.content);
    const before = getNote(id);
    if (!before) return;
    if (sessions.length === 0) throw new ServerError('No session has a finished note yet.');
    const job = await runJob(jobId, () => requestOverview(jobId, before, sessions), wanted, false);
    if (!job) return;
    const { content } = job;
    const current = getNote(id);
    if (current?.jobId !== jobId) return;
    // Judul yang sudah ada dan tugas yang sudah dicentang tidak hilang saat recap diperbarui.
    const done = new Set([current, ...listSessions(id)].flatMap((n) => n.content?.tasks.filter((t) => t.done).map((t) => t.task) ?? []));
    saveOverview(
      id,
      { ...content, title: current.content?.title ?? content.title, tasks: content.tasks.map((t) => ({ ...t, done: done.has(t.task) })) },
      sessions.some((s) => s.isDemo),
    );
    celebrate('Overall recap is ready', count(sessions.length, 'session') + ' combined');
  } catch (e) {
    if (wanted()) setStatus(id, 'error', errorText(e));
  }
}

/** Melanjutkan catatan yang belum selesai saat aplikasi ditutup. */
export function resumePending() {
  for (const note of listNotes()) {
    if (note.status !== 'processing') continue;
    if (!isMeeting(note)) void processNote(note.id);
    else if (note.jobId) void runOverview(note.id, note.jobId);
  }
}
