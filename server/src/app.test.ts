import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';

import { explain } from './ai.ts';
import { createApp } from './app.ts';
import { BusyError, UserError } from './errors.ts';
import { normalize, type NoteContent } from './summarize.ts';
import { formatUtterances } from './transcribe.ts';

const note: NoteContent = { title: 'T', summary: 'S', sections: [], tasks: [] };
const auth = { Authorization: 'Bearer rahasia' };
const ai = { 'X-AI-Provider': 'gemini', 'X-AI-Model': 'model-a', 'X-AI-Key': 'kunci' };

async function start(t: TestContext, over: Partial<Parameters<typeof createApp>[0]> = {}) {
  const server = createApp({ token: 'rahasia', checkAi: async () => {}, transcribe: async (p) => `isi:${await readFile(p, 'utf8')}`, summarize: async () => note, combine: async () => note, ...over });
  server.listen(0);
  await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const id = randomUUID();
  const put = (body = 'audio', query = 'type=meeting&recordedAt=1') =>
    fetch(`${base}/v1/recaps/${id}?${query}`, { method: 'PUT', headers: { ...auth, ...ai }, body });
  const settled = async () => {
    for (let i = 0; i < 1000; i++) {
      const job = await (await fetch(`${base}/v1/recaps/${id}`, { headers: auth })).json();
      if (job.status !== 'processing') return job;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error('tidak selesai');
  };
  return { base, id, put, settled };
}

test('menolak kode akses yang salah', async (t) => {
  const { base } = await start(t);
  assert.equal((await fetch(`${base}/v1/status`)).status, 401);
  assert.equal((await fetch(`${base}/v1/status`, { headers: { Authorization: 'Bearer x' } })).status, 401);
  assert.equal((await fetch(`${base}/v1/status`, { headers: auth })).status, 200);
});

test('memproses rekaman lalu menghapus audionya', async (t) => {
  let path = '';
  const { put, settled } = await start(t, { transcribe: async (p) => ((path = p), readFile(p, 'utf8')) });
  assert.equal((await put('suara')).status, 202);
  assert.deepEqual(await settled(), { status: 'done', content: note, transcript: 'suara' });
  for (let i = 0; i < 1000 && existsSync(path); i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(existsSync(path), false);
});

test('kiriman ulang tidak diproses dua kali', async (t) => {
  let runs = 0;
  const { put, settled } = await start(t, { transcribe: async () => (runs++, 'x') });
  await put();
  await settled();
  assert.equal((await put()).status, 202);
  assert.equal(runs, 1);
});

test('kegagalan bisa dicoba lagi, dan detail internal tidak bocor', async (t) => {
  t.mock.method(console, 'error', () => {});
  const errors: (Error | null)[] = [new Error('kunci rahasia'), new UserError('Tidak ada suara'), null];
  const { put, settled } = await start(t, {
    transcribe: async () => {
      const e = errors.shift();
      if (e) throw e;
      return 'x';
    },
  });
  await put();
  assert.equal((await settled()).error, 'Server gagal memproses rekaman. Silakan coba lagi.');
  await put();
  assert.equal((await settled()).error, 'Tidak ada suara');
  await put();
  assert.equal((await settled()).status, 'done');
});

test('memvalidasi kiriman', async (t) => {
  const { base, id, put } = await start(t, { maxBytes: 10 });
  assert.equal((await put('a', 'type=lain&recordedAt=1')).status, 400);
  assert.equal((await put('a', 'type=meeting')).status, 400);
  assert.equal((await put('')).status, 400);
  assert.equal((await put('x'.repeat(11))).status, 413);
  assert.equal((await fetch(`${base}/v1/recaps/${id}`, { headers: auth })).status, 404);
});

test('membuat recap keseluruhan dari beberapa sesi', async (t) => {
  let names: string[] = [];
  const { base, id, settled } = await start(t, { combine: async (_ai, _type, sessions) => ((names = sessions.map((s) => s.name)), note) });
  const put = (body: string) =>
    fetch(`${base}/v1/recaps/${id}?type=meeting`, { method: 'PUT', headers: { ...auth, ...ai, 'Content-Type': 'application/json' }, body });
  assert.equal((await put('{')).status, 400);
  assert.equal((await put('{"sessions":[]}')).status, 400);
  assert.equal((await put('x'.repeat(2 * 1024 * 1024 + 1))).status, 400);
  const session = (name: string) => ({ name, recordedAt: 1, content: note });
  assert.equal((await put(JSON.stringify({ sessions: [session('Pembukaan'), session('Divisi Acara')] }))).status, 202);
  assert.deepEqual(await settled(), { status: 'done', content: note, transcript: '' });
  assert.deepEqual(names, ['Pembukaan', 'Divisi Acara']);
});

test('nama sesi ikut dikirim ke perangkum', async (t) => {
  let got: string | undefined;
  const { put, settled } = await start(t, { summarize: async (_ai, _type, _transcript, _at, topic) => ((got = topic), note) });
  await put('a', 'type=meeting&recordedAt=1&topic=Divisi%20Acara');
  await settled();
  assert.equal(got, 'Divisi Acara');
});

test('menggabungkan ucapan pembicara yang sama', () => {
  assert.equal(
    formatUtterances([{ speaker: 0, transcript: 'Halo.' }, { speaker: 0, transcript: 'Mulai.' }, { speaker: 1, transcript: 'Siap.' }]),
    'Pembicara 1: Halo. Mulai.\n\nPembicara 2: Siap.',
  );
});

test('bagian catatan selalu lengkap dan berurutan', () => {
  const result = normalize('meeting', { ...note, sections: [{ heading: 'Poin penting', items: ['b'] }, { heading: 'Lain', items: ['z'] }, { heading: 'Keputusan', items: ['a'] }] });
  assert.deepEqual(result.sections, [
    { heading: 'Keputusan', items: ['a'] },
    { heading: 'Poin penting', items: ['b'] },
    { heading: 'Belum terjawab', items: [] },
  ]);
});

test('memakai AI dari aplikasi dan menolak bila belum diatur', async (t) => {
  let got: unknown;
  const { base, id, put, settled } = await start(t, { summarize: async (config) => ((got = config), note) });
  const url = `${base}/v1/recaps/${id}?type=meeting&recordedAt=1`;
  for (const bad of [{}, { ...ai, 'X-AI-Provider': 'lain' }, { ...ai, 'X-AI-Key': '' }, { ...ai, 'X-AI-Model': 'a b' }]) {
    assert.equal((await fetch(url, { method: 'PUT', headers: { ...auth, ...bad }, body: 'a' })).status, 400);
  }
  await put();
  await settled();
  assert.deepEqual(got, { provider: 'gemini', model: 'model-a', key: 'kunci' });
});

test('tes AI meneruskan pesan yang bisa ditindaklanjuti', async (t) => {
  t.mock.method(console, 'error', () => {});
  const errors: (Error | null)[] = [new UserError('Key ditolak'), new BusyError('Sibuk'), new Error('rincian internal'), null];
  const { base } = await start(t, {
    checkAi: async () => {
      const e = errors.shift();
      if (e) throw e;
    },
  });
  const check = async () => {
    const res = await fetch(`${base}/v1/ai-check`, { method: 'POST', headers: { ...auth, ...ai } });
    return [res.status, (await res.json()).error];
  };
  assert.deepEqual(await check(), [422, 'Key ditolak']);
  assert.deepEqual(await check(), [503, 'Sibuk']);
  assert.deepEqual(await check(), [422, 'AI tidak memberi hasil yang bisa dipakai. Coba model lain.']);
  assert.deepEqual(await check(), [200, undefined]);
  assert.equal((await fetch(`${base}/v1/ai-check`, { method: 'POST', headers: auth })).status, 400);
});

test('menjelaskan galat layanan AI', () => {
  const say = (status: number, message = '') => (explain('Gemini', 'm', Object.assign(new Error(message), { status })) as Error).message;
  assert.match(say(401), /Key Gemini ditolak/);
  assert.match(say(400, 'API key not valid'), /Key Gemini ditolak/);
  assert.match(say(400, 'Your credit balance is too low'), /Saldo/);
  assert.match(say(404), /Model m tidak ditemukan/);
  assert.match(say(429), /Batas pemakaian/);
  assert.match(say(503), /sibuk/);
});
