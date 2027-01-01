import { createHash, timingSafeEqual } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import type { Accounts, User } from './accounts.ts';
import { type AiConfig, PROVIDERS } from './ai.ts';
import { BusyError, UserError } from './errors.ts';
import { createThrottle } from './throttle.ts';
import type { Transcript } from './transcribe.ts';
import { NOTE_TYPES, type Language, LANGUAGES, type NoteContent, type NoteType, overviewSchema, type Recap, type Sessions, type Usage } from './summarize.ts';

type Job =
  | { status: 'processing' }
  | { status: 'failed'; error: string }
  | { status: 'done'; content: NoteContent; transcript: string; usage: Usage };

type Options = {
  accounts: Accounts;
  /** Kode akses aplikasi versi 1.3 ke bawah. Kosongkan setelah semua HP memakai login. */
  oldToken?: string;
  transcribe: (audioPath: string) => Promise<Transcript>;
  summarize: (ai: AiConfig, type: NoteType, language: Language, transcript: string, recordedAt: Date, topic?: string) => Promise<Recap & { transcript: string }>;
  /** Recap keseluruhan dari catatan beberapa sesi. */
  combine: (ai: AiConfig, type: NoteType, language: Language, sessions: Sessions) => Promise<Recap>;
  checkAi: (ai: AiConfig) => Promise<Usage>;
  /** Batas rekaman per hari dari semua pengguna. */
  maxPerDay?: number;
  maxBytes?: number;
  /** Berapa lama hasil disimpan di memori untuk diambil aplikasi. */
  keepMs?: number;
};

const MAX_OVERVIEW_BYTES = 2 * 1024 * 1024;
const MAX_AUTH_BYTES = 4096;
/** Aplikasi merekam 64 kbps. Dua kali lipatnya diterima, agar rekaman raksasa tidak lolos dengan sisa jatah sedikit. */
const BYTES_PER_SECOND = 16_000;
const MAX_ACTIVE = 6;
const OLD_APP: User = { id: 0, email: '', name: '', minutes: null };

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

export function createApp({ accounts, oldToken, transcribe, summarize, combine, checkAi, maxPerDay = 200, maxBytes = 300 * 1024 * 1024, keepMs = 24 * 3600_000 }: Options) {
  const jobs = new Map<string, Job>();
  let day = '';
  let today = 0;
  const active = new Map<number, number>();
  // Banyak HP bisa berbagi satu IP lewat operator seluler, jadi batas per IP dibuat longgar.
  const perIp = createThrottle(60, 10 * 60_000);
  const signupsPerIp = createThrottle(20, 24 * 3600_000);
  const perEmail = createThrottle(20, 15 * 60_000);
  const aiChecks = createThrottle(30, 10 * 60_000);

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

  async function readBody(req: IncomingMessage, max: number): Promise<string | null> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size <= max) chunks.push(chunk);
    }
    return size > max ? null : Buffer.concat(chunks).toString('utf8');
  }

  async function readObject(req: IncomingMessage): Promise<Record<string, unknown>> {
    try {
      const data: unknown = JSON.parse((await readBody(req, MAX_AUTH_BYTES)) ?? '');
      return typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }

  const bearer = (req: IncomingMessage) => /^Bearer (.{1,200})$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
  function whoIs(req: IncomingMessage): User | null {
    const token = bearer(req);
    if (oldToken && timingSafeEqual(hash(token), hash(oldToken))) return OLD_APP;
    return accounts.authenticate(token);
  }

  /** X-Real-IP hanya dipercaya dari nginx di mesin yang sama. */
  function ipOf(req: IncomingMessage) {
    const direct = req.socket.remoteAddress ?? '';
    return /^(::ffff:)?127\.|^::1$/.test(direct) ? String(req.headers['x-real-ip'] ?? direct) : direct;
  }

  async function auth(action: string, req: IncomingMessage) {
    const ip = ipOf(req);
    const body = await readObject(req);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : '';
    if (!perIp(ip) || !perEmail(`${email} ${ip}`) || (action === 'signup' && !signupsPerIp(ip))) {
      return { status: 429, body: { error: 'Too many attempts. Wait a few minutes, then try again.' } };
    }
    return accounts.actions[action](body);
  }

  const byteLimit = (user: User) => (user === OLD_APP ? Infinity : accounts.remaining(user).own * BYTES_PER_SECOND + 1_000_000);

  /** Alasan penolakan bila jatah habis, atau null. */
  function quotaProblem(user: User, bytes: number) {
    if (user === OLD_APP) return null;
    const { own, shared } = accounts.remaining(user);
    if (own <= 0 || bytes > byteLimit(user)) {
      const { usedMinutes, limitMinutes } = accounts.usage(user);
      return `This recording does not fit in your monthly limit (${usedMinutes} of ${limitMinutes} minutes used). It is safe on this phone; try again next month.`;
    }
    if (shared <= 0) return 'Recapp is at its daily limit. Your recording is safe on this phone; try again tomorrow.';
    return null;
  }

  async function receive(req: IncomingMessage, audioPath: string, max: number) {
    let size = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _enc, done) {
        size += chunk.length;
        done(size > max ? new TooLarge() : null, chunk);
      },
    });
    await pipeline(req, limit, createWriteStream(audioPath));
    return size;
  }

  async function receiveSessions(req: IncomingMessage): Promise<Sessions | null> {
    const body = await readBody(req, MAX_OVERVIEW_BYTES);
    if (body === null) return null;
    try {
      return overviewSchema.parse(JSON.parse(body)).sessions;
    } catch {
      return null;
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const send = (status: number, body: object) => {
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    };
    const url = new URL(req.url ?? '/', 'http://localhost');

    const action = /^\/v1\/auth\/(signup|verify|login|forgot|reset)$/.exec(url.pathname)?.[1];
    if (action && req.method === 'POST') {
      const reply = await auth(action, req);
      return send(reply.status, reply.body);
    }

    const user = whoIs(req);
    if (!user) {
      req.resume();
      return send(401, { error: 'Please sign in again.' });
    }
    if (user !== OLD_APP) {
      if (req.method === 'GET' && url.pathname === '/v1/me') return send(200, { email: user.email, name: user.name, ...accounts.usage(user) });
      if (req.method === 'POST' && url.pathname === '/v1/auth/logout') {
        req.resume();
        accounts.logout(bearer(req));
        return send(200, { ok: true });
      }
      if (req.method === 'POST' && url.pathname === '/v1/auth/delete') {
        const body = await readObject(req);
        if (!perEmail(`hapus ${user.id}`)) return send(429, { error: 'Too many attempts. Wait a few minutes, then try again.' });
        const reply = await accounts.remove(user, body.password);
        return send(reply.status, reply.body);
      }
    }
    if (req.method === 'GET' && url.pathname === '/v1/status') return send(200, { ok: true });

    if (req.method === 'POST' && url.pathname === '/v1/ai-check') {
      req.resume();
      const ai = aiConfig(req);
      if (typeof ai === 'string') return send(400, { error: ai });
      if (!aiChecks(String(user.id))) return send(429, { error: 'Too many tests. Wait a few minutes, then try again.' });
      try {
        return send(200, { ok: true, usage: await checkAi(ai) });
      } catch (e) {
        if (!(e instanceof UserError)) console.error('Tes AI gagal:', brief(e));
        return send(e instanceof BusyError ? 503 : 422, { error: e instanceof UserError ? e.message : 'The AI did not return a usable result. Try another model.' });
      }
    }

    const uuid = /^\/v1\/recaps\/([0-9a-f-]{36})$/i.exec(url.pathname)?.[1];
    if (!uuid) return send(404, { error: 'Not found.' });
    // Hasil hanya bisa diambil oleh pemiliknya, walau orang lain mengetahui nomornya.
    const id = `${user.id}:${uuid}`;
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

    const working = active.get(user.id) ?? 0;
    if (working >= MAX_ACTIVE) {
      req.resume();
      return send(429, { error: 'Several recordings are still being processed. Try again when they are done.' });
    }
    const track = (work: Promise<void>) => {
      active.set(user.id, (active.get(user.id) ?? 0) + 1);
      void work.finally(() => {
        const left = (active.get(user.id) ?? 1) - 1;
        if (left > 0) active.set(user.id, left);
        else active.delete(user.id);
      });
    };

    if (isOverview) {
      const sessions = await receiveSessions(req);
      if (!sessions) return send(400, { error: 'Invalid session data.' });
      jobs.set(id, { status: 'processing' });
      track(run(id, async () => ({ ...(await combine(ai, type, language, sessions)), transcript: '' })));
      return send(202, { status: 'processing' });
    }

    const problem = quotaProblem(user, Number(req.headers['content-length'] ?? 0));
    if (problem) {
      req.resume();
      return send(429, { error: problem });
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
      if ((await receive(req, audioPath, Math.min(maxBytes, byteLimit(user)))) === 0) throw new UserError('The recording is empty.');
    } catch (e) {
      jobs.delete(id);
      await rm(dir, { recursive: true, force: true });
      if (e instanceof TooLarge) return send(413, { error: 'The recording is too large.' });
      if (e instanceof UserError) return send(400, { error: e.message });
      throw e;
    }
    track(run(id, async () => {
      try {
        const { text: transcript, seconds } = await transcribe(audioPath);
        if (user !== OLD_APP) accounts.addUsage(user, seconds);
        if (!transcript) throw new UserError('No speech could be heard in this recording.');
        // Transkrip yang disimpan adalah versi yang sudah disaring.
        return await summarize(ai, type, language, transcript, recordedAt, topic);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }));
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
