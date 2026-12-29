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
import { NOTE_TYPES, type Language, LANGUAGES, type NoteContent, type NoteType, overviewSchema, type Recap, type Sessions, type Usage } from './summarize.ts';

type Job =
  | { status: 'processing' }
  | { status: 'failed'; error: string }
  | { status: 'done'; content: NoteContent; transcript: string; usage: Usage };

type Options = {
  token: string;
  transcribe: (audioPath: string) => Promise<string>;
  summarize: (ai: AiConfig, type: NoteType, language: Language, transcript: string, recordedAt: Date, topic?: string) => Promise<Recap & { transcript: string }>;
  /** Recap keseluruhan dari catatan beberapa sesi. */
  combine: (ai: AiConfig, type: NoteType, language: Language, sessions: Sessions) => Promise<Recap>;
  checkAi: (ai: AiConfig) => Promise<Usage>;
  /** Batas rekaman per hari, agar kode akses yang bocor tidak bisa menghabiskan saldo Deepgram. */
  maxPerDay?: number;
  maxBytes?: number;
  /** Berapa lama hasil disimpan di memori untuk diambil aplikasi. */
  keepMs?: number;
};

const MAX_OVERVIEW_BYTES = 2 * 1024 * 1024;

class TooLarge extends Error {}
/** Ringkas, karena galat dari layanan AI bisa memuat potongan isi rapat. */
const brief = (e: unknown) => (e instanceof UserError ? e.message : e instanceof SyntaxError || !(e instanceof Error) ? 'jawaban tidak terbaca' : `${e.name}: ${e.message.slice(0, 200)}`);
const hash = (s: string) => createHash('sha256').update(s).digest();

/** Pilihan AI dari header, atau pesan bila belum lengkap. */
function aiConfig(req: IncomingMessage): AiConfig | string {
  const header = (name: string) => String(req.headers[name] ?? '').trim();
  const provider = PROVIDERS.find((p) => p === header('x-ai-provider'));
  const model = header('x-ai-model');
  const key = header('x-ai-key');
  if (!provider || !model || !key) return 'AI is not set up. Choose a provider, key and model in Settings.';
  if (!/^[\w.:/-]{1,100}$/.test(model)) return 'Invalid model name. Check it in Settings.';
  return { provider, model, key };
}

export function createApp({ token, transcribe, summarize, combine, checkAi, maxPerDay = 200, maxBytes = 300 * 1024 * 1024, keepMs = 24 * 3600_000 }: Options) {
  const jobs = new Map<string, Job>();
  let day = '';
  let today = 0;
  const expected = hash(`Bearer ${token}`);

  function finish(id: string, job: Job) {
    jobs.set(id, job);
    setTimeout(() => {
      if (jobs.get(id) === job) jobs.delete(id);
    }, keepMs).unref();
  }

  async function run(id: string, work: () => Promise<Recap & { transcript: string }>) {
    try {
      finish(id, { status: 'done', ...(await work()) });
    } catch (e) {
      console.error(`Recap ${id} gagal:`, brief(e));
      finish(id, { status: 'failed', error: e instanceof UserError ? e.message : 'The server could not process this recording. Please try again.' });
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
    if (!timingSafeEqual(hash(req.headers.authorization ?? ''), expected)) return send(401, { error: 'Wrong access code.' });

    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/v1/status') return send(200, { ok: true });

    if (req.method === 'POST' && url.pathname === '/v1/ai-check') {
      req.resume();
      const ai = aiConfig(req);
      if (typeof ai === 'string') return send(400, { error: ai });
      try {
        return send(200, { ok: true, usage: await checkAi(ai) });
      } catch (e) {
        if (!(e instanceof UserError)) console.error('Tes AI gagal:', brief(e));
        return send(e instanceof BusyError ? 503 : 422, { error: e instanceof UserError ? e.message : 'The AI did not return a usable result. Try another model.' });
      }
    }

    const id = /^\/v1\/recaps\/([0-9a-f-]{36})$/i.exec(url.pathname)?.[1];
    if (!id) return send(404, { error: 'Not found.' });
    const job = jobs.get(id);
    if (req.method === 'GET') return job ? send(200, job) : send(404, { error: 'Unknown recording.' });
    if (req.method !== 'PUT') return send(405, { error: 'Method not supported.' });

    const type = NOTE_TYPES.find((t) => t === url.searchParams.get('type'));
    const recordedAt = new Date(Number(url.searchParams.get('recordedAt') ?? NaN));
    const language = LANGUAGES.find((l) => l === url.searchParams.get('language')) ?? 'en';
    const topic = url.searchParams.get('topic')?.trim().slice(0, 200);
    const isOverview = req.headers['content-type'] === 'application/json';
    if (!type || (!isOverview && Number.isNaN(recordedAt.getTime()))) return send(400, { error: 'Invalid note type or recording time.' });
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
      if (!sessions) return send(400, { error: 'Invalid session data.' });
      jobs.set(id, { status: 'processing' });
      void run(id, async () => ({ ...(await combine(ai, type, language, sessions)), transcript: '' }));
      return send(202, { status: 'processing' });
    }

    const date = new Date().toISOString().slice(0, 10);
    if (date !== day) [day, today] = [date, 0];
    if (++today > maxPerDay) {
      req.resume();
      return send(429, { error: 'The daily recording limit has been reached. Your recording is safe on this phone; try again tomorrow.' });
    }
    jobs.set(id, { status: 'processing' });
    const dir = await mkdtemp(join(tmpdir(), 'recapp-'));
    const audioPath = join(dir, 'audio.m4a');
    try {
      if ((await receive(req, audioPath)) === 0) throw new UserError('The recording is empty.');
    } catch (e) {
      jobs.delete(id);
      await rm(dir, { recursive: true, force: true });
      if (e instanceof TooLarge) return send(413, { error: 'The recording is too large.' });
      if (e instanceof UserError) return send(400, { error: e.message });
      throw e;
    }
    void run(id, async () => {
      try {
        const transcript = await transcribe(audioPath);
        // Transkrip yang disimpan adalah versi yang sudah disaring.
        return await summarize(ai, type, language, transcript, recordedAt, topic);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
    send(202, { status: 'processing' });
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((e) => {
      console.error(brief(e));
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' }).end('{"error":"Something went wrong on the server."}');
    });
  });
  server.requestTimeout = 30 * 60_000; // unggahan panjang lewat jaringan seluler
  return server;
}
