import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';

import { createApp } from './app.ts';
import { UserError } from './errors.ts';
import { normalize, type NoteContent } from './summarize.ts';
import { formatUtterances } from './transcribe.ts';

const note: NoteContent = { title: 'T', summary: 'S', sections: [], tasks: [] };
const auth = { Authorization: 'Bearer rahasia' };

async function start(t: TestContext, over: Partial<Parameters<typeof createApp>[0]> = {}) {
  const server = createApp({ token: 'rahasia', transcribe: async (p) => `isi:${await readFile(p, 'utf8')}`, summarize: async () => note, ...over });
  server.listen(0);
  await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const id = randomUUID();
  const put = (body = 'audio', query = 'type=meeting&recordedAt=1') =>
    fetch(`${base}/v1/recaps/${id}?${query}`, { method: 'PUT', headers: auth, body });
  const settled = async () => {
    for (let i = 0; i < 100; i++) {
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
  await new Promise((r) => setTimeout(r, 50));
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
