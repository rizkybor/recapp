import * as LocalAuthentication from 'expo-local-authentication';

import { getSetting, setSetting } from './db';

/** Aplikasi yang ditinggal sebentar, misalnya untuk menyalin teks, tidak perlu dibuka ulang. */
export const LOCK_AFTER_MS = 60_000;

export const isLockOn = () => getSetting('appLock') === '1';
export const setLockOn = (on: boolean) => setSetting('appLock', on ? '1' : '0');

// Layar rekam harus selalu bisa dijeda atau diakhiri, jadi tidak pernah dikunci.
let recording = false;
export const setRecording = (on: boolean) => {
  recording = on;
};
export const isRecording = () => recording;

/** 'none' berarti HP ini tidak punya kode sandi, sehingga tidak ada yang bisa dipakai untuk membuka. */
export async function authenticate(reason: string): Promise<'ok' | 'failed' | 'none'> {
  if ((await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) return 'none';
  const result = await LocalAuthentication.authenticateAsync({ promptMessage: reason });
  return result.success ? 'ok' : 'failed';
}
