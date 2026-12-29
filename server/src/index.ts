import { createApp } from './app.ts';
import { summarize } from './summarize.ts';
import { transcribe } from './transcribe.ts';

const token = process.env.RECAPP_TOKEN ?? '';
if (token.length < 16) throw new Error('Isi RECAPP_TOKEN di .env (minimal 16 karakter).');
if (!process.env.DEEPGRAM_API_KEY) throw new Error('Isi DEEPGRAM_API_KEY di .env.');

const port = Number(process.env.PORT ?? 8787);
createApp({ token, transcribe, summarize }).listen(port, () => console.log(`Server Recapp berjalan di port ${port}`));
