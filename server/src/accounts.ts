import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

import type { Mail } from './mail.ts';

export type User = { id: number; email: string; name: string; minutes: number | null };
export type Reply = { status: number; body: object };
type Row = { id: number; email: string; name: string; password: string; verified: number; minutes: number | null };
type Purpose = 'verify' | 'reset';

type Options = {
  path: string;
  /** null selama email belum diatur di server; kodenya lalu dibuat pengelola lewat src/admin.ts. */
  sendMail: ((mail: Mail) => Promise<void>) | null;
  /** Jatah transkrip per pengguna per bulan, kecuali diatur khusus untuk akunnya. */
  minutesPerMonth?: number;
  /** Jatah semua pengguna per hari, agar banyak akun palsu tidak bisa menghabiskan saldo Deepgram. */
  minutesPerDay?: number;
  now?: () => number;
};

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const CODE_MS = 15 * MINUTE;
const SESSION_MS = 365 * DAY;
const MAX_TRIES = 5;
/** Jeda dan batas kiriman kode per akun, agar Recapp tidak bisa dipakai membanjiri email orang lain. */
const RESEND_MS = MINUTE;
const CODES_PER_DAY = 10;
const MAILS_PER_DAY = 300;

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// scrypt sengaja berat; antrean menjaga agar banjir percobaan masuk tidak memakan memori VPS.
let queue: Promise<unknown> = Promise.resolve();
function derive(password: string, salt: Buffer): Promise<Buffer> {
  const work = () =>
    new Promise<Buffer>((resolve, reject) => scrypt(password, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, key) => (e ? reject(e) : resolve(key))));
  const next = queue.then(work);
  queue = next.catch(() => {});
  return next;
}
async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
}
async function checkPassword(password: string, stored: string) {
  const [salt, key] = stored.split(':');
  return same((await derive(password, Buffer.from(salt, 'hex'))).toString('hex'), key);
}

const fail = (status: number, error: string, extra: object = {}): Reply => ({ status, body: { error, ...extra } });
const WRONG_CODE = fail(400, 'That code is wrong or has expired. Check your latest email or ask for a new code.');
const WRONG_LOGIN = fail(401, 'Wrong email or password.');

const text = (x: unknown, max: number) => (typeof x === 'string' && x.length <= max ? x : '');
export const cleanEmail = (x: unknown) => {
  const email = text(x, 254).trim().toLowerCase();
  return /^[a-z0-9._%+'-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email) ? email : '';
};
function passwordProblem(password: string, email: string) {
  if (password.length < 10) return 'Use a password of at least 10 characters.';
  if (password.toLowerCase() === email || new Set(password).size < 4) return 'That password is too easy to guess.';
  return null;
}

export function createAccounts({ path, sendMail, minutesPerMonth = 300, minutesPerDay = 1200, now = Date.now }: Options) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0, minutes INTEGER, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, seen_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS codes (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, purpose TEXT NOT NULL, code TEXT NOT NULL,
      tries INTEGER NOT NULL, expires_at INTEGER NOT NULL, sent_at INTEGER NOT NULL, PRIMARY KEY (user_id, purpose)
    );
    CREATE TABLE IF NOT EXISTS mails (user_id INTEGER NOT NULL, sent_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS usage (user_id INTEGER NOT NULL, day TEXT NOT NULL, seconds INTEGER NOT NULL, PRIMARY KEY (user_id, day));
  `);
  const one = <T>(sql: string, ...args: (string | number | null)[]) => db.prepare(sql).get(...args) as T | undefined;
  const run = (sql: string, ...args: (string | number | null)[]) => db.prepare(sql).run(...args);
  const find = (email: string) => one<Row>('SELECT * FROM users WHERE email = ?', email);
  const today = () => new Date(now()).toISOString().slice(0, 10);
  // Dipakai saat email tidak dikenal, agar lamanya jawaban tidak membocorkan siapa yang punya akun.
  const dummy = hashPassword(randomBytes(16).toString('hex'));

  function newCode(user: Row, purpose: Purpose, lifeMs: number) {
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    run('INSERT OR REPLACE INTO codes (user_id, purpose, code, tries, expires_at, sent_at) VALUES (?,?,?,0,?,?)', user.id, purpose, sha(`${user.id}:${purpose}:${code}`), now() + lifeMs, now());
    return code;
  }

  /** Hasil kirimannya tidak ditunggu, agar lamanya jawaban sama untuk email yang dikenal maupun tidak. */
  function post(user: Row, make: () => Mail) {
    if (!sendMail) return;
    run('DELETE FROM mails WHERE sent_at < ?', now() - DAY);
    const mine = one<{ n: number; last: number | null }>('SELECT count(*) n, max(sent_at) last FROM mails WHERE user_id = ?', user.id)!;
    const all = one<{ n: number }>('SELECT count(*) n FROM mails')!.n;
    if (mine.n >= CODES_PER_DAY || all >= MAILS_PER_DAY || now() - (mine.last ?? 0) < RESEND_MS) return;
    run('INSERT INTO mails (user_id, sent_at) VALUES (?,?)', user.id, now());
    sendMail(make()).catch((e: Error) => console.error('Email gagal dikirim:', e.message.slice(0, 200)));
  }
  const mailCode = (user: Row, purpose: Purpose) =>
    post(user, () => {
      const code = newCode(user, purpose, CODE_MS);
      const what = purpose === 'verify' ? 'confirm your email' : 'set a new password';
      return { to: user.email, subject: `${code} is your Recapp code`, text: `Hi ${user.name},\n\nYour Recapp code is ${code}\n\nEnter it in the app to ${what}. It works for 15 minutes. Never share this code with anyone.\n\nIf you did not ask for this, you can ignore this email.\n\nRecapp by Jendela Cakra Digital` };
    });

  function useCode(user: Row | undefined, purpose: Purpose, code: string) {
    const saved = user && one<{ code: string; tries: number; expires_at: number }>('SELECT code, tries, expires_at FROM codes WHERE user_id = ? AND purpose = ?', user.id, purpose);
    if (!user || !saved || saved.expires_at < now() || saved.tries >= MAX_TRIES) return false;
    run('UPDATE codes SET tries = tries + 1 WHERE user_id = ? AND purpose = ?', user.id, purpose);
    if (!same(saved.code, sha(`${user.id}:${purpose}:${code.trim()}`))) return false;
    run('DELETE FROM codes WHERE user_id = ? AND purpose = ?', user.id, purpose);
    return true;
  }

  function signIn(user: Row): Reply {
    const token = randomBytes(32).toString('base64url');
    run('INSERT INTO sessions (token, user_id, seen_at) VALUES (?,?,?)', sha(token), user.id, now());
    return { status: 200, body: { token, user: { email: user.email, name: user.name } } };
  }

  /** mail: false memberi tahu aplikasi bahwa kodenya harus diminta ke pengelola. */
  const sent: Reply = { status: 202, body: { mail: sendMail !== null } };

  const actions: Record<string, (body: Record<string, unknown>) => Promise<Reply>> = {
    async signup(b) {
      const email = cleanEmail(b.email);
      const password = text(b.password, 200);
      const name = text(b.name, 80).replace(/[\p{C}<>]/gu, '').trim();
      if (!name) return fail(400, 'Enter your name.');
      // Nama ikut tampil di email, jadi tidak boleh berisi alamat web.
      if (/[/:]|www\./i.test(name)) return fail(400, 'Enter your name without links or symbols.');
      if (!email) return fail(400, 'Enter a valid email address.');
      const problem = passwordProblem(password, email);
      if (problem) return fail(400, problem);
      const hashed = await hashPassword(password);
      const old = find(email);
      if (old?.verified) {
        post(old, () => ({ to: email, subject: 'You already have a Recapp account', text: `Hi ${old.name},\n\nSomeone tried to create a Recapp account with this email, but you already have one. Sign in, or choose Forgot password in the app.\n\nIf this was not you, you can ignore this email.\n\nRecapp by Jendela Cakra Digital` }));
        return sent;
      }
      if (old) {
        run('UPDATE users SET name = ?, password = ? WHERE id = ?', name, hashed, old.id);
        mailCode({ ...old, name }, 'verify');
      } else {
        run('DELETE FROM users WHERE verified = 0 AND created_at < ?', now() - 7 * DAY);
        run('INSERT INTO users (email, name, password, created_at) VALUES (?,?,?,?) ON CONFLICT (email) DO NOTHING', email, name, hashed, now());
        mailCode(find(email)!, 'verify');
      }
      return sent;
    },

    // Kata sandi ikut diperiksa: tanpa itu, orang lain yang mendaftar ulang dengan email yang sama bisa ikut masuk.
    async verify(b) {
      const user = find(cleanEmail(b.email));
      const right = await checkPassword(text(b.password, 200), user?.password ?? (await dummy));
      if (!user || !right) return WRONG_CODE;
      const fresh = find(user.email);
      if (fresh?.password !== user.password || !useCode(fresh, 'verify', text(b.code, 20))) return WRONG_CODE;
      run('UPDATE users SET verified = 1 WHERE id = ?', user.id);
      return signIn(user);
    },

    async login(b) {
      const user = find(cleanEmail(b.email));
      const right = await checkPassword(text(b.password, 200), user?.password ?? (await dummy));
      if (!user || !right) return WRONG_LOGIN;
      if (!user.verified) {
        mailCode(user, 'verify');
        return fail(403, 'Confirm your email first.', { unverified: true, mail: sendMail !== null });
      }
      return signIn(user);
    },

    async forgot(b) {
      const email = cleanEmail(b.email);
      if (!email) return fail(400, 'Enter a valid email address.');
      const user = find(email);
      if (user?.verified) mailCode(user, 'reset');
      return sent;
    },

    async reset(b) {
      const email = cleanEmail(b.email);
      const password = text(b.password, 200);
      const problem = passwordProblem(password, email);
      if (problem) return fail(400, problem);
      const hashed = await hashPassword(password);
      const user = find(email);
      if (!user || !useCode(user, 'reset', text(b.code, 20))) return WRONG_CODE;
      run('UPDATE users SET password = ? WHERE id = ?', hashed, user.id);
      // Semua HP lain harus masuk lagi, karena kata sandi lama mungkin sudah diketahui orang.
      run('DELETE FROM sessions WHERE user_id = ?', user.id);
      return signIn(user);
    },
  };

  const usedThisMonth = (user: User) => one<{ s: number | null }>('SELECT sum(seconds) s FROM usage WHERE user_id = ? AND day LIKE ?', user.id, `${today().slice(0, 7)}-%`)?.s ?? 0;
  const limitOf = (user: User) => (user.minutes ?? minutesPerMonth) * 60;

  return {
    actions,

    authenticate(token: string): User | null {
      if (!token) return null;
      const key = sha(token);
      const row = one<User & { seen_at: number }>('SELECT u.id, u.email, u.name, u.minutes, s.seen_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?', key);
      if (!row) return null;
      if (row.seen_at < now() - SESSION_MS) {
        run('DELETE FROM sessions WHERE token = ?', key);
        return null;
      }
      if (row.seen_at < now() - DAY) run('UPDATE sessions SET seen_at = ? WHERE token = ?', now(), key);
      return { id: row.id, email: row.email, name: row.name, minutes: row.minutes };
    },

    logout: (token: string) => void run('DELETE FROM sessions WHERE token = ?', sha(token)),

    async remove(user: User, password: unknown): Promise<Reply> {
      const row = find(user.email);
      if (!row || !(await checkPassword(text(password, 200), row.password))) return fail(403, 'Wrong password.');
      run('DELETE FROM users WHERE id = ?', user.id);
      return { status: 200, body: { ok: true } };
    },

    usage: (user: User) => ({ usedMinutes: Math.ceil(usedThisMonth(user) / 60), limitMinutes: limitOf(user) / 60 }),

    /** Sisa jatah dalam detik: yang terkecil antara jatah pengguna bulan ini dan jatah bersama hari ini. */
    remaining(user: User) {
      const shared = minutesPerDay * 60 - (one<{ s: number | null }>('SELECT sum(seconds) s FROM usage WHERE day = ?', today())?.s ?? 0);
      return { own: limitOf(user) - usedThisMonth(user), shared };
    },

    addUsage(user: User, seconds: number) {
      run('INSERT INTO usage (user_id, day, seconds) VALUES (?,?,?) ON CONFLICT (user_id, day) DO UPDATE SET seconds = seconds + excluded.seconds', user.id, today(), Math.ceil(seconds));
    },

    /** Hanya untuk src/admin.ts. */
    admin: {
      list: () => db.prepare(`SELECT u.email, u.name, u.verified, u.minutes, coalesce((SELECT sum(seconds) FROM usage WHERE user_id = u.id AND day LIKE ?), 0) seconds FROM users u ORDER BY u.id`).all(`${today().slice(0, 7)}-%`) as { email: string; name: string; verified: number; minutes: number | null; seconds: number }[],
      /** Kode untuk diteruskan langsung ke pemilik akun; berlaku 24 jam. */
      code(email: string) {
        const user = find(cleanEmail(email));
        return user ? newCode(user, user.verified ? 'reset' : 'verify', DAY) : null;
      },
      setMinutes: (email: string, minutes: number | null) => run('UPDATE users SET minutes = ? WHERE email = ?', minutes, cleanEmail(email)).changes > 0,
      remove: (email: string) => run('DELETE FROM users WHERE email = ?', cleanEmail(email)).changes > 0,
    },
    close: () => db.close(),
  };
}

export type Accounts = ReturnType<typeof createAccounts>;
