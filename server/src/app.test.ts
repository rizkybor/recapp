import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';

import { createAccounts } from './accounts.ts';
import { explain } from './ai.ts';
import { createApp } from './app.ts';
import { BusyError, UserError } from './errors.ts';
import { maskWords } from './clean.ts';
import { checkDate, createCombine, createSummarize, normalize, type NoteContent, overviewSchema } from './summarize.ts';
import { formatWords } from './transcribe.ts';

const note: NoteContent = { title: 'T', summary: 'S', sections: [], tasks: [], speakers: [] };
const usage = { input: 10, output: 5 };
const recap = { content: note, usage, transcript: 'T' };
const auth = { Authorization: 'Bearer rahasia' };
const ai = { 'X-AI-Provider': 'gemini', 'X-AI-Model': 'model-a', 'X-AI-Key': 'kunci' };

const heard = (text: string, seconds = 60) => ({ text, seconds });

async function start(t: TestContext, over: Partial<Parameters<typeof createApp>[0]> = {}) {
  const server = createApp({ accounts: createAccounts({ path: ':memory:', sendMail: null }), oldToken: 'rahasia', checkAi: async () => usage, transcribe: async (p) => heard(`isi:${await readFile(p, 'utf8')}`), summarize: async (_ai, _type, _language, transcript) => ({ ...recap, transcript }), combine: async () => recap, ...over });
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
  const { put, settled } = await start(t, { transcribe: async (p) => ((path = p), heard(await readFile(p, 'utf8'))) });
  assert.equal((await put('suara')).status, 202);
  assert.deepEqual(await settled(), { status: 'done', content: note, transcript: 'suara', usage });
  for (let i = 0; i < 1000 && existsSync(path); i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(existsSync(path), false);
});

test('kiriman ulang tidak diproses dua kali', async (t) => {
  let runs = 0;
  const { put, settled } = await start(t, { transcribe: async () => (runs++, heard('x')) });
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
      return heard('x');
    },
  });
  await put();
  assert.equal((await settled()).error, 'The server could not process this recording. Please try again.');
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
  const { base, id, settled } = await start(t, { combine: async (_ai, _type, _lang, sessions) => ((names = sessions.map((s) => s.name)), recap) });
  const put = (body: string) =>
    fetch(`${base}/v1/recaps/${id}?type=meeting`, { method: 'PUT', headers: { ...auth, ...ai, 'Content-Type': 'application/json' }, body });
  assert.equal((await put('{')).status, 400);
  assert.equal((await put('{"sessions":[]}')).status, 400);
  assert.equal((await put('x'.repeat(2 * 1024 * 1024 + 1))).status, 400);
  const session = (name: string) => ({ name, recordedAt: 1, content: note });
  assert.equal((await put(JSON.stringify({ sessions: [session('Pembukaan'), session('Divisi Acara')] }))).status, 202);
  assert.deepEqual(await settled(), { status: 'done', content: note, transcript: '', usage });
  assert.deepEqual(names, ['Pembukaan', 'Divisi Acara']);
});

test('nama sesi dan bahasa ikut dikirim ke perangkum', async (t) => {
  let got: string | undefined;
  const { put, settled } = await start(t, { summarize: async (_ai, _type, language, _transcript, _at, topic) => ((got = `${language}:${topic}`), recap) });
  await put('a', 'type=meeting&recordedAt=1&topic=Divisi%20Acara&language=id');
  await settled();
  assert.equal(got, 'id:Divisi Acara');
});

test('menggabungkan ucapan pembicara yang sama', () => {
  assert.equal(
    formatWords([
      { word: 'halo', punctuated_word: 'Halo.', speaker: 2 }, { word: 'mulai', punctuated_word: 'Mulai.', speaker: 2 },
      { word: 'siap', punctuated_word: 'Siap.', speaker: 0 }, { word: 'baik', speaker: 2 },
    ]),
    'Speaker 1: Halo. Mulai.\n\nSpeaker 2: Siap.\n\nSpeaker 1: baik',
  );
});

test('satu kata yang salah label di tengah kalimat dikembalikan', () => {
  const words = (...all: [string, number][]) => all.map(([word, speaker]) => ({ word, speaker }));
  assert.equal(formatWords(words(['Silakan', 0], ['rencananya', 1], ['dulu.', 0], ['Ya.', 1], ['Baik.', 0])), 'Speaker 1: Silakan rencananya dulu.\n\nSpeaker 2: Ya.\n\nSpeaker 1: Baik.');
});

test('bagian catatan selalu lengkap dan berurutan', () => {
  const result = normalize('meeting', 'en', { ...note, sections: [{ heading: 'Key points', items: ['b'] }, { heading: 'Lain', items: ['z'] }, { heading: 'Decisions', items: ['a'] }] });
  assert.deepEqual(result.sections, [
    { heading: 'Decisions', items: ['a'] },
    { heading: 'Key points', items: ['b'] },
    { heading: 'Open questions', items: [] },
  ]);
});

test('memakai AI dari aplikasi dan menolak bila belum diatur', async (t) => {
  let got: unknown;
  const { base, id, put, settled } = await start(t, { summarize: async (config) => ((got = config), recap) });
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
      return usage;
    },
  });
  const check = async () => {
    const res = await fetch(`${base}/v1/ai-check`, { method: 'POST', headers: { ...auth, ...ai } });
    return [res.status, (await res.json()).error];
  };
  assert.deepEqual(await check(), [422, 'Key ditolak']);
  assert.deepEqual(await check(), [503, 'Sibuk']);
  assert.deepEqual(await check(), [422, 'The AI did not return a usable result. Try another model.']);
  assert.deepEqual(await check(), [200, undefined]);
  assert.equal((await fetch(`${base}/v1/ai-check`, { method: 'POST', headers: auth })).status, 400);
});

test('menjelaskan galat layanan AI', () => {
  const say = (status: number, message = '') => (explain('Gemini', 'm', Object.assign(new Error(message), { status })) as Error).message;
  assert.match(say(401), /Gemini rejected the API key/);
  assert.match(say(400, 'API key not valid'), /Gemini rejected the API key/);
  assert.match(say(400, 'Your credit balance is too low'), /balance/);
  assert.match(say(404), /no model named m/);
  assert.match(say(429), /usage limit/);
  assert.match(say(503), /busy/);
});

test('kata kasar dan hinaan disamarkan, kata biasa tetap utuh', async () => {
  assert.equal(maskWords('Dasar GOBLOK! Bangsatnya pergi.'), 'Dasar ***! *** pergi.');
  const fine = 'Doa bersama umat Islam dan Kristen, analisis perekonomian, Scunthorpe.';
  assert.equal(maskWords(fine), fine);
  let sent = '';
  const summarize = createSummarize(async (_system, input) => {
    sent = input;
    return { content: { ...note, summary: 'Ia bilang dasar  Suku X.', hide: ['dasar suku x', ''] }, usage };
  });
  const result = await summarize('meeting', 'id', 'Speaker 1: Dasar suku X, tolol. Rapat mulai.', new Date(0));
  assert.ok(!sent.includes('tolol'));
  assert.equal(result.transcript, 'Speaker 1: ***, ***. Rapat mulai.');
  assert.equal(result.content.summary, 'Ia bilang ***.');
  assert.ok(!('hide' in result.content));
});

test('membatasi jumlah rekaman per hari', async (t) => {
  const { base, put } = await start(t, { maxPerDay: 1 });
  assert.equal((await put()).status, 202);
  assert.equal((await fetch(`${base}/v1/recaps/${randomUUID()}?type=meeting&recordedAt=1`, { method: 'PUT', headers: { ...auth, ...ai }, body: 'a' })).status, 429);
});

test('tanggal tenggat dari AI diperiksa, dan catatan lama tanpa tanggal tetap diterima', async () => {
  const at = Date.UTC(2027, 0, 2);
  assert.equal(checkDate('2027-01-08', at), '2027-01-08');
  for (const bad of ['2027-02-30', '8 Januari', '2027-1-8', '1999-01-01', '2035-01-01', '', null, undefined]) assert.equal(checkDate(bad, at), null);
  const task = { task: 'Kirim proposal', owner: 'Rina', due: 'Jumat depan' };
  const draft = (dueDate: string) => async () => ({ content: { ...note, tasks: [{ ...task, dueDate }], hide: [] }, usage });
  const one = await createSummarize(draft('2027-01-08'))('meeting', 'id', 'Speaker 1: halo', new Date(at));
  assert.equal(one.content.tasks[0].dueDate, '2027-01-08');
  const { sessions } = overviewSchema.parse({ sessions: [{ name: 'A', recordedAt: at, content: { ...note, tasks: [task] } }] });
  assert.equal((await createCombine(draft('2027-13-01'))('meeting', 'id', sessions)).content.tasks[0].dueDate, null);
});
