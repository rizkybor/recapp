import { checkAi, createGenerate } from './ai.ts';
import { createApp } from './app.ts';
import { createCombine, createSummarize } from './summarize.ts';
import { transcribe } from './transcribe.ts';

const token = process.env.RECAPP_TOKEN ?? '';
if (token.length < 16) throw new Error('Isi RECAPP_TOKEN di .env (minimal 16 karakter).');
if (!process.env.DEEPGRAM_API_KEY) throw new Error('Isi DEEPGRAM_API_KEY di .env.');

const port = Number(process.env.PORT ?? 8787);
// Di VPS diisi 127.0.0.1 agar hanya nginx yang bisa mengaksesnya; kosong berarti semua jaringan.
const host = process.env.HOST;
createApp({
  token,
  transcribe,
  summarize: (ai, ...args) => createSummarize(createGenerate(ai))(...args),
  combine: (ai, ...args) => createCombine(createGenerate(ai))(...args),
  checkAi,
}).listen(port, host, () => console.log(`Server Recapp berjalan di ${host ?? '*'}:${port}`));
