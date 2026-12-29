import { createHash, timingSafeEqual } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { UserError } from './errors.ts';
import { NOTE_TYPES, type NoteContent, type NoteType } from './summarize.ts';

type Job =
  | { status: 'processing' }
  | { status: 'failed'; error: string }
  | { status: 'done'; content: NoteContent; transcript: string };

type Options = {
  token: string;
  transcribe: (audioPath: string) => Promise<string>;
  summarize: (type: NoteType, transcript: string, recordedAt: Date) => Promise<NoteContent>;
  maxBytes?: number;
  /** Berapa lama hasil disimpan di memori untuk diambil aplikasi. */
  keepMs?: number;
};

class TooLarge extends Error {}
const hash = (s: string) => createHash('sha256').update(s).digest();

export function createApp({ token, transcribe, summarize, maxBytes = 300 * 1024 * 1024, keepMs = 24 * 3600_000 }: Options) {
  const jobs = new Map<string, Job>();
  const expected = hash(`Bearer ${token}`);

  function finish(id: string, job: Job) {
    jobs.set(id, job);
    setTimeout(() => {
      if (jobs.get(id) === job) jobs.delete(id);
    }, keepMs).unref();
  }

  async function run(id: string, dir: string, audioPath: string, type: NoteType, recordedAt: Date) {
    try {
      const transcript = await transcribe(audioPath);
      finish(id, { status: 'done', content: await summarize(type, transcript, recordedAt), transcript });
    } catch (e) {
      console.error(`Recap ${id} gagal:`, e);
      finish(id, { status: 'failed', error: e instanceof UserError ? e.message : 'Server gagal memproses rekaman. Silakan coba lagi.' });
    } finally {
      await rm(dir, { recursive: true, force: true });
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

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const send = (status: number, body: object) => {
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    };
    if (!timingSafeEqual(hash(req.headers.authorization ?? ''), expected)) return send(401, { error: 'Kode akses salah.' });

    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/v1/status') return send(200, { ok: true });

    const id = /^\/v1\/recaps\/([0-9a-f-]{36})$/i.exec(url.pathname)?.[1];
    if (!id) return send(404, { error: 'Tidak ditemukan.' });
    const job = jobs.get(id);
    if (req.method === 'GET') return job ? send(200, job) : send(404, { error: 'Rekaman belum dikenal.' });
    if (req.method !== 'PUT') return send(405, { error: 'Metode tidak didukung.' });

    const type = NOTE_TYPES.find((t) => t === url.searchParams.get('type'));
    const recordedAt = new Date(Number(url.searchParams.get('recordedAt') ?? NaN));
    if (!type || Number.isNaN(recordedAt.getTime())) return send(400, { error: 'Jenis atau waktu rekaman tidak valid.' });
    // Kiriman ulang untuk pekerjaan yang masih berjalan atau selesai tidak diproses dua kali.
    if (job && job.status !== 'failed') {
      req.resume();
      return send(202, { status: job.status });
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
    void run(id, dir, audioPath, type, recordedAt);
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
