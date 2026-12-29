import { createHash, timingSafeEqual } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { type AiConfig, PROVIDERS } from './ai.ts';
import { BusyError, UserError } from './errors.ts';
import { NOTE_TYPES, type NoteContent, type NoteType, overviewSchema, type Sessions } from './summarize.ts';

type Job =
  | { status: 'processing' }
  | { status: 'failed'; error: string }
  | { status: 'done'; content: NoteContent; transcript: string };

type Options = {
  token: string;
  transcribe: (audioPath: string) => Promise<string>;
  summarize: (ai: AiConfig, type: NoteType, transcript: string, recordedAt: Date, topic?: string) => Promise<NoteContent>;
  /** Recap keseluruhan dari catatan beberapa sesi. */
  combine: (ai: AiConfig, type: NoteType, sessions: Sessions) => Promise<NoteContent>;
  checkAi: (ai: AiConfig) => Promise<void>;
  maxBytes?: number;
  /** Berapa lama hasil disimpan di memori untuk diambil aplikasi. */
  keepMs?: number;
};

const MAX_OVERVIEW_BYTES = 2 * 1024 * 1024;

class TooLarge extends Error {}
const hash = (s: string) => createHash('sha256').update(s).digest();

/** Pilihan AI dari header, atau pesan bila belum lengkap. */
function aiConfig(req: IncomingMessage): AiConfig | string {
  const header = (name: string) => String(req.headers[name] ?? '').trim();
  const provider = PROVIDERS.find((p) => p === header('x-ai-provider'));
  const model = header('x-ai-model');
  const key = header('x-ai-key');
  if (!provider || !model || !key) return 'AI belum diatur. Isi layanan, key, dan model AI di Pengaturan.';
  if (!/^[\w.:/-]{1,100}$/.test(model)) return 'Nama model AI tidak valid. Periksa Pengaturan.';
  return { provider, model, key };
}

export function createApp({ token, transcribe, summarize, combine, checkAi, maxBytes = 300 * 1024 * 1024, keepMs = 24 * 3600_000 }: Options) {
  const jobs = new Map<string, Job>();
  const expected = hash(`Bearer ${token}`);

  function finish(id: string, job: Job) {
    jobs.set(id, job);
    setTimeout(() => {
      if (jobs.get(id) === job) jobs.delete(id);
    }, keepMs).unref();
  }

  async function run(id: string, work: () => Promise<{ content: NoteContent; transcript: string }>) {
    try {
      finish(id, { status: 'done', ...(await work()) });
    } catch (e) {
      console.error(`Recap ${id} gagal:`, e);
      finish(id, { status: 'failed', error: e instanceof UserError ? e.message : 'Server gagal memproses rekaman. Silakan coba lagi.' });
    }
  }

  async function receive(req: IncomingMessage, audioPath: string) {
    let size = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _enc, done) {
        size += chunk.length;
        done(size > maxBytes ? new TooLarge() : null, chunk);
      },
    });
    await pipeline(req, limit, createWriteStream(audioPath));
    return size;
  }

  async function receiveSessions(req: IncomingMessage): Promise<Sessions | null> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size <= MAX_OVERVIEW_BYTES) chunks.push(chunk);
    }
    if (size > MAX_OVERVIEW_BYTES) return null;
    try {
      return overviewSchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8'))).sessions;
    } catch {
      return null;
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const send = (status: number, body: object) => {
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    };
    if (!timingSafeEqual(hash(req.headers.authorization ?? ''), expected)) return send(401, { error: 'Kode akses salah.' });

    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/v1/status') return send(200, { ok: true });

    if (req.method === 'POST' && url.pathname === '/v1/ai-check') {
      req.resume();
      const ai = aiConfig(req);
      if (typeof ai === 'string') return send(400, { error: ai });
      try {
        await checkAi(ai);
        return send(200, { ok: true });
      } catch (e) {
        if (!(e instanceof UserError)) console.error('Tes AI gagal:', e);
        return send(e instanceof BusyError ? 503 : 422, { error: e instanceof UserError ? e.message : 'AI tidak memberi hasil yang bisa dipakai. Coba model lain.' });
      }
    }

    const id = /^\/v1\/recaps\/([0-9a-f-]{36})$/i.exec(url.pathname)?.[1];
    if (!id) return send(404, { error: 'Tidak ditemukan.' });
    const job = jobs.get(id);
    if (req.method === 'GET') return job ? send(200, job) : send(404, { error: 'Rekaman belum dikenal.' });
    if (req.method !== 'PUT') return send(405, { error: 'Metode tidak didukung.' });

    const type = NOTE_TYPES.find((t) => t === url.searchParams.get('type'));
    const recordedAt = new Date(Number(url.searchParams.get('recordedAt') ?? NaN));
    const topic = url.searchParams.get('topic')?.trim().slice(0, 200);
    const isOverview = req.headers['content-type'] === 'application/json';
    if (!type || (!isOverview && Number.isNaN(recordedAt.getTime()))) return send(400, { error: 'Jenis atau waktu rekaman tidak valid.' });
    // Kiriman ulang untuk pekerjaan yang masih berjalan atau selesai tidak diproses dua kali.
    if (job && job.status !== 'failed') {
      req.resume();
      return send(202, { status: job.status });
    }

    const ai = aiConfig(req);
    if (typeof ai === 'string') {
      req.resume();
      return send(400, { error: ai });
    }

    if (isOverview) {
      const sessions = await receiveSessions(req);
      if (!sessions) return send(400, { error: 'Data sesi tidak valid.' });
      jobs.set(id, { status: 'processing' });
      void run(id, async () => ({ content: await combine(ai, type, sessions), transcript: '' }));
      return send(202, { status: 'processing' });
    }

    jobs.set(id, { status: 'processing' });
    const dir = await mkdtemp(join(tmpdir(), 'recapp-'));
    const audioPath = join(dir, 'audio.m4a');
    try {
      if ((await receive(req, audioPath)) === 0) throw new UserError('Rekaman kosong.');
    } catch (e) {
      jobs.delete(id);
      await rm(dir, { recursive: true, force: true });
      if (e instanceof TooLarge) return send(413, { error: 'Rekaman terlalu besar.' });
      if (e instanceof UserError) return send(400, { error: e.message });
      throw e;
    }
    void run(id, async () => {
      try {
        const transcript = await transcribe(audioPath);
        return { content: await summarize(ai, type, transcript, recordedAt, topic), transcript };
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
    send(202, { status: 'processing' });
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((e) => {
      console.error(e);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' }).end('{"error":"Terjadi kesalahan di server."}');
    });
  });
  server.requestTimeout = 30 * 60_000; // unggahan panjang lewat jaringan seluler
  return server;
}
