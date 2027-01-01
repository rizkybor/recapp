import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';

import { createAccounts } from './accounts.ts';
import { createApp } from './app.ts';
import type { Mail } from './mail.ts';

const usage = { input: 1, output: 1 };
const recap = { content: { title: 'T', summary: 'S', sections: [], tasks: [], speakers: [] }, usage, transcript: 'T' };
const ai = { 'X-AI-Provider': 'gemini', 'X-AI-Model': 'm', 'X-AI-Key': 'k' };
const PASSWORD = 'kopi-susu-pagi';

async function start(t: TestContext, over: { mail?: boolean; minutesPerMonth?: number; minutesPerDay?: number; seconds?: number; hold?: Promise<void> } = {}) {
  const mails: Mail[] = [];
  const clock = { t: Date.UTC(2027, 0, 10) };
  const accounts = createAccounts({
    path: ':memory:', now: () => clock.t, minutesPerMonth: over.minutesPerMonth, minutesPerDay: over.minutesPerDay,
    sendMail: over.mail === false ? null : async (m) => void mails.push(m),
  });
  const server = createApp({
    accounts, checkAi: async () => usage, combine: async () => recap, summarize: async () => recap,
    transcribe: async () => (await over.hold, { text: 'halo', seconds: over.seconds ?? 60 }),
  });
  server.listen(0);
  await once(server, 'listening');
  t.after(() => (server.close(), accounts.close()));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, body?: object, token = '', method = body ? 'POST' : 'GET') => {
    const res = await fetch(base + path, { method, headers: { Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  };
  const code = () => /is (\d{6})/.exec(mails.at(-1)!.text)![1];
  const join = async (email: string) => {
    assert.equal((await call('/v1/auth/signup', { email, password: PASSWORD, name: 'Rina' })).status, 202);
    const res = await call('/v1/auth/verify', { email, password: PASSWORD, code: code() });
    assert.equal(res.status, 200);
    return res.body.token as string;
  };
  const upload = (token: string, id: string = randomUUID(), body = 'audio') =>
    fetch(`${base}/v1/recaps/${id}?type=meeting&recordedAt=1`, { method: 'PUT', headers: { ...ai, Authorization: `Bearer ${token}` }, body });
  const settled = async (token: string, id: string) => {
    for (let i = 0; i < 500; i++) {
      const res = await call(`/v1/recaps/${id}`, undefined, token);
      if (res.body.status !== 'processing') return res;
      await new Promise((r) => setTimeout(r, 5));
    }
    throw new Error('tidak selesai');
  };
  return { accounts, mails, clock, call, code, join, upload, settled };
}

test('mendaftar, konfirmasi email, masuk, dan keluar', async (t) => {
  const { call, join, mails } = await start(t);
  const token = await join('Rina@Contoh.id');
  assert.equal(mails[0].to, 'rina@contoh.id');
  assert.deepEqual((await call('/v1/me', undefined, token)).body, { email: 'rina@contoh.id', name: 'Rina', usedMinutes: 0, limitMinutes: 300 });
  const again = await call('/v1/auth/login', { email: ' rina@contoh.id ', password: PASSWORD });
  assert.equal(again.status, 200);
  assert.notEqual(again.body.token, token);
  await call('/v1/auth/logout', {}, token);
  assert.equal((await call('/v1/me', undefined, token)).status, 401);
  assert.equal((await call('/v1/me', undefined, again.body.token)).status, 200);
});

test('belum konfirmasi email tidak bisa masuk', async (t) => {
  const { call, mails, clock } = await start(t);
  await call('/v1/auth/signup', { email: 'a@b.id', password: PASSWORD, name: 'A' });
  clock.t += 61_000;
  const res = await call('/v1/auth/login', { email: 'a@b.id', password: PASSWORD });
  assert.deepEqual([res.status, res.body.unverified, mails.length], [403, true, 2]);
});

test('tidak membocorkan email yang sudah terdaftar', async (t) => {
  const { call, join, mails, clock } = await start(t);
  const token = await join('a@b.id');
  clock.t += 61_000;
  const taken = await call('/v1/auth/signup', { email: 'a@b.id', password: 'sandi-orang-lain', name: 'X' });
  const fresh = await call('/v1/auth/signup', { email: 'c@d.id', password: PASSWORD, name: 'X' });
  assert.deepEqual(taken, fresh);
  assert.match(mails.find((m) => m.subject.startsWith('You already'))!.to, /a@b\.id/);
  assert.equal((await call('/v1/auth/login', { email: 'a@b.id', password: 'sandi-orang-lain' })).status, 401);
  assert.equal((await call('/v1/me', undefined, token)).status, 200);
  assert.deepEqual(await call('/v1/auth/forgot', { email: 'tidak@ada.id' }), await call('/v1/auth/forgot', { email: 'a@b.id' }));
  assert.deepEqual((await call('/v1/auth/login', { email: 'tidak@ada.id', password: PASSWORD })).body, (await call('/v1/auth/login', { email: 'a@b.id', password: 'salah' })).body);
});

test('kode tidak berlaku untuk kata sandi orang lain', async (t) => {
  const { call, code, clock } = await start(t);
  await call('/v1/auth/signup', { email: 'a@b.id', password: PASSWORD, name: 'Korban' });
  clock.t += 61_000;
  await call('/v1/auth/signup', { email: 'a@b.id', password: 'sandi-penyerang', name: 'Penyerang' });
  assert.equal((await call('/v1/auth/verify', { email: 'a@b.id', password: PASSWORD, code: code() })).status, 400);
});

test('kode salah lima kali atau kedaluwarsa ditolak', async (t) => {
  const { call, code, clock } = await start(t);
  const verify = (c: string) => call('/v1/auth/verify', { email: 'a@b.id', password: PASSWORD, code: c }).then((r) => r.status);
  await call('/v1/auth/signup', { email: 'a@b.id', password: PASSWORD, name: 'A' });
  const wrong = code() === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal(await verify(wrong), 400);
  assert.equal(await verify(code()), 400);
  clock.t += 61_000;
  await call('/v1/auth/login', { email: 'a@b.id', password: PASSWORD });
  clock.t += 16 * 60_000;
  assert.equal(await verify(code()), 400);
});

test('lupa kata sandi mengeluarkan semua HP lain, dan kodenya sekali pakai', async (t) => {
  const { call, join, code, clock } = await start(t);
  const token = await join('a@b.id');
  clock.t += 61_000;
  await call('/v1/auth/forgot', { email: 'a@b.id' });
  const body = { email: 'a@b.id', password: 'sandi-baru-saya', code: code() };
  assert.equal((await call('/v1/auth/reset', { ...body, password: 'pendek' })).status, 400);
  assert.equal((await call('/v1/auth/reset', body)).status, 200);
  assert.equal((await call('/v1/auth/reset', body)).status, 400);
  assert.equal((await call('/v1/me', undefined, token)).status, 401);
  assert.equal((await call('/v1/auth/login', { email: 'a@b.id', password: PASSWORD })).status, 401);
});

test('memvalidasi pendaftaran', async (t) => {
  const { call } = await start(t);
  const good = { email: 'a@b.id', password: PASSWORD, name: 'A' };
  for (const bad of [{ email: 'salah' }, { email: 'a@b.id\nbcc:x@y.id' }, { password: 'pendek' }, { password: 'aaaaaaaaaaaa' }, { name: ' ' }, { name: 'http://x.id' }, { password: 5 }]) {
    assert.equal((await call('/v1/auth/signup', { ...good, ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await call('/v1/auth/signup', { ...good, name: 'x'.repeat(5000) })).status, 400);
});

test('kiriman email dan percobaan masuk dibatasi', async (t) => {
  const { call, mails } = await start(t);
  for (let i = 0; i < 5; i++) await call('/v1/auth/signup', { email: 'a@b.id', password: PASSWORD, name: 'A' });
  assert.equal(mails.length, 1);
  let last = 0;
  for (let i = 0; i < 20; i++) last = (await call('/v1/auth/login', { email: 'a@b.id', password: 'salah' })).status;
  assert.equal(last, 429);
});

test('hasil rekaman hanya untuk pemiliknya', async (t) => {
  const { join, upload, settled, call } = await start(t);
  const [a, b] = [await join('a@b.id'), await join('c@d.id')];
  const id = randomUUID();
  assert.equal((await upload(a, id)).status, 202);
  assert.equal((await settled(a, id)).body.status, 'done');
  assert.equal((await call(`/v1/recaps/${id}`, undefined, b)).status, 404);
  assert.equal((await upload('token-palsu')).status, 401);
});

test('jatah bulanan dihitung dari lama rekaman dan pulih bulan depan', async (t) => {
  const { join, upload, settled, call, clock, accounts } = await start(t, { minutesPerMonth: 2, seconds: 121 });
  const token = await join('a@b.id');
  const id = randomUUID();
  await upload(token, id);
  await settled(token, id);
  assert.equal((await call('/v1/me', undefined, token)).body.usedMinutes, 3);
  const res = await upload(token);
  assert.equal(res.status, 429);
  assert.match(((await res.json()) as { error: string }).error, /3 of 2 minutes/);
  assert.ok(accounts.admin.setMinutes('a@b.id', 10));
  assert.equal((await upload(token)).status, 202);
  accounts.admin.setMinutes('a@b.id', null);
  clock.t += 31 * 24 * 3600_000;
  assert.equal((await upload(token)).status, 202);
});

test('rekaman yang lebih besar dari sisa jatah ditolak', async (t) => {
  const { join, upload } = await start(t, { minutesPerMonth: 1 });
  const token = await join('a@b.id');
  assert.equal((await upload(token, undefined, 'x'.repeat(2_100_000))).status, 429);
});

test('jatah harian bersama membatasi semua pengguna', async (t) => {
  const { join, upload, settled } = await start(t, { minutesPerDay: 1 });
  const [a, b] = [await join('a@b.id'), await join('c@d.id')];
  const id = randomUUID();
  await upload(a, id);
  await settled(a, id);
  assert.equal((await upload(b)).status, 429);
});

test('menghapus akun butuh kata sandi dan langsung mengeluarkan semua HP', async (t) => {
  const { call, join } = await start(t);
  const token = await join('a@b.id');
  assert.equal((await call('/v1/auth/delete', { password: 'salah' }, token)).status, 403);
  assert.equal((await call('/v1/auth/delete', { password: PASSWORD }, token)).status, 200);
  assert.equal((await call('/v1/me', undefined, token)).status, 401);
  assert.equal((await call('/v1/auth/login', { email: 'a@b.id', password: PASSWORD })).status, 401);
});

test('tanpa layanan email, kode dibuat pengelola', async (t) => {
  const { call, accounts } = await start(t, { mail: false });
  assert.deepEqual((await call('/v1/auth/signup', { email: 'a@b.id', password: PASSWORD, name: 'A' })).body, { mail: false });
  const code = accounts.admin.code('a@b.id')!;
  assert.equal((await call('/v1/auth/verify', { email: 'a@b.id', password: PASSWORD, code })).status, 200);
  assert.equal((await call('/v1/auth/reset', { email: 'a@b.id', password: 'sandi-baru-saya', code: accounts.admin.code('a@b.id') })).status, 200);
  assert.equal(accounts.admin.code('tidak@ada.id'), null);
});
