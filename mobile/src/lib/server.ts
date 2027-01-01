/** Kesalahan yang tidak akan hilang dengan mencoba ulang otomatis. */
export class ServerError extends Error {}

/** Server Recapp milik aplikasi ini, ditanam saat build dari mobile/.env. */
const SERVER_URL = (process.env.EXPO_PUBLIC_SERVER_URL ?? '').replace(/\/+$/, '');

export function serverUrl() {
  if (!SERVER_URL) throw new ServerError('This build of Recapp has no server configured.');
  // Kata sandi, key, dan rekaman tidak boleh lewat jalur tanpa enkripsi, kecuali server uji di komputer ini.
  if (!__DEV__ && !/^https:\/\/|^http:\/\/localhost(:|$)/.test(SERVER_URL)) throw new ServerError('This build of Recapp has an insecure server address.');
  return SERVER_URL;
}

export function messageFor(status: number, body: string) {
  try {
    const parsed = JSON.parse(body) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    // Bukan JSON, misalnya halaman galat dari proxy.
  }
  return `The server answered with code ${status}.`;
}

export async function callServer(path: string, init: { method?: string; body?: string; headers?: Record<string, string> } = {}, timeoutMs = 15_000) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetch(serverUrl() + path, {
      ...init,
      headers: init.body ? { ...init.headers, 'Content-Type': 'application/json' } : init.headers,
      signal: abort.signal,
    });
    return { status: res.status, body: await res.text() };
  } finally {
    clearTimeout(timer);
  }
}
