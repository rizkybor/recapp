import { createAccounts } from './accounts.ts';
import { checkAi, createGenerate } from './ai.ts';
import { createApp } from './app.ts';
import { createMailer } from './mail.ts';
import { databasePath } from './paths.ts';
import { createCombine, createSummarize } from './summarize.ts';
import { transcribe } from './transcribe.ts';

const oldToken = process.env.RECAPP_TOKEN || undefined;
if (oldToken && oldToken.length < 16) throw new Error('RECAPP_TOKEN di .env minimal 16 karakter, atau kosongkan.');
if (!process.env.DEEPGRAM_API_KEY) throw new Error('Isi DEEPGRAM_API_KEY di .env.');

const port = Number(process.env.PORT ?? 8787);
// Di VPS diisi 127.0.0.1 agar hanya nginx yang bisa mengaksesnya; kosong berarti semua jaringan.
const host = process.env.HOST;
const sendMail = createMailer(process.env);
if (!sendMail) console.warn('SMTP belum diatur: kode pendaftaran dibuat manual dengan recapp-admin.');
const number = (name: string) => (process.env[name] ? Number(process.env[name]) : undefined);
createApp({
  accounts: createAccounts({ path: databasePath(), sendMail, minutesPerMonth: number('MINUTES_PER_MONTH'), minutesPerDay: number('MINUTES_PER_DAY') }),
  oldToken,
  transcribe,
  summarize: (ai, ...args) => createSummarize(createGenerate(ai))(...args),
  combine: (ai, ...args) => createCombine(createGenerate(ai))(...args),
  checkAi,
}).listen(port, host, () => console.log(`Server Recapp berjalan di ${host ?? '*'}:${port}`));
