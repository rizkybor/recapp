import * as SecureStore from 'expo-secure-store';

import { claimNotes, getSetting, setSetting } from './db';
import { isRecording } from './lock';
import { callServer, messageFor, ServerError } from './server';
import { forgetKeys } from './settings';

export type Account = { email: string; name: string };

const TOKEN = 'accountToken';
// Tetap terbaca saat layar terkunci, karena rekaman bisa selesai diproses di latar belakang.
const secure = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

export const isSignedIn = () => getSetting('signedIn') === '1';
/** Tetap diingat setelah keluar, agar emailnya tidak perlu diketik lagi. */
export const getAccount = (): Account => ({ email: getSetting('accountEmail') ?? '', name: getSetting('accountName') ?? '' });

async function authHeader(): Promise<{ Authorization: string }> {
  const token = isSignedIn() ? await SecureStore.getItemAsync(TOKEN, secure) : null;
  if (!token) {
    expireSession();
    throw new ServerError('Please sign in again.');
  }
  return { Authorization: `Bearer ${token}` };
}
export { authHeader };

/** Server tidak mengenali login ini lagi. Catatan dan key tetap ada; saat merekam, layarnya tidak boleh tertutup. */
export function expireSession() {
  if (isSignedIn() && !isRecording()) setSetting('signedIn', '0');
}

async function post(action: string, body: object) {
  const res = await callServer(`/v1/auth/${action}`, { method: 'POST', body: JSON.stringify(body) }, 30_000);
  let data: { token?: string; user?: Account; mail?: boolean; unverified?: boolean } = {};
  try {
    data = JSON.parse(res.body);
  } catch {
    // messageFor menjelaskan jawaban yang bukan JSON.
  }
  return { ...data, status: res.status, error: res.status >= 400 ? messageFor(res.status, res.body) : null };
}

async function enter({ token, user, error }: { token?: string; user?: Account; error: string | null }) {
  if (error || !token || !user) throw new ServerError(error ?? 'The server gave an unexpected answer. Please try again.');
  const before = getAccount().email;
  // Key AI milik satu orang tidak boleh terpakai oleh orang lain yang masuk di HP yang sama.
  if (before && before !== user.email) {
    await forgetKeys();
    setSetting('lastBackup', '0');
  }
  await SecureStore.setItemAsync(TOKEN, token, secure);
  setSetting('accountEmail', user.email);
  setSetting('accountName', user.name);
  claimNotes(user.email);
  setSetting('signedIn', '1');
}

/** Kode dikirim lewat email. mail: false berarti harus diminta ke pengelola Recapp. */
export type CodeSent = { mail: boolean };

export async function signUp(name: string, email: string, password: string): Promise<CodeSent> {
  const res = await post('signup', { name, email, password });
  if (res.error) throw new ServerError(res.error);
  return { mail: res.mail !== false };
}

/** Mengembalikan CodeSent bila email belum dikonfirmasi, atau null bila sudah masuk. */
export async function signIn(email: string, password: string): Promise<CodeSent | null> {
  const res = await post('login', { email, password });
  if (res.unverified) return { mail: res.mail !== false };
  await enter(res);
  return null;
}

export async function forgotPassword(email: string): Promise<CodeSent> {
  const res = await post('forgot', { email });
  if (res.error) throw new ServerError(res.error);
  return { mail: res.mail !== false };
}

export const confirmEmail = async (email: string, password: string, code: string) => enter(await post('verify', { email, password, code }));
export const resetPassword = async (email: string, password: string, code: string) => enter(await post('reset', { email, password, code }));

async function leave() {
  await SecureStore.deleteItemAsync(TOKEN, secure);
  await forgetKeys();
  setSetting('signedIn', '0');
}

/** Tetap bisa keluar tanpa internet; catatan disimpan dan muncul lagi saat akun ini masuk kembali. */
export async function signOut() {
  try {
    await callServer('/v1/auth/logout', { method: 'POST', headers: await authHeader() }, 5000);
  } catch {
    // Login di server kedaluwarsa sendiri bila lama tidak dipakai.
  }
  await leave();
}

export async function deleteAccount(password: string) {
  const res = await callServer('/v1/auth/delete', { method: 'POST', body: JSON.stringify({ password }), headers: await authHeader() }, 30_000);
  if (res.status !== 200) throw new ServerError(messageFor(res.status, res.body));
  await leave();
}

export async function fetchUsage(): Promise<{ usedMinutes: number; limitMinutes: number }> {
  const res = await callServer('/v1/me', { headers: await authHeader() });
  if (res.status === 401) expireSession();
  if (res.status !== 200) throw new ServerError(messageFor(res.status, res.body));
  return JSON.parse(res.body);
}
