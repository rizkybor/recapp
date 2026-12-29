import { openAsBlob } from 'node:fs';

import { UserError } from './errors.ts';

type Utterance = { speaker?: number; transcript: string };

/** Menggabungkan ucapan berurutan dari pembicara yang sama. */
export function formatUtterances(utterances: Utterance[]): string {
  const turns: { speaker: number; text: string }[] = [];
  for (const u of utterances) {
    const speaker = u.speaker ?? 0;
    const last = turns.at(-1);
    if (last?.speaker === speaker) last.text += ` ${u.transcript}`;
    else turns.push({ speaker, text: u.transcript });
  }
  return turns.map((t) => `Pembicara ${t.speaker + 1}: ${t.text}`).join('\n\n');
}

export async function transcribe(audioPath: string): Promise<string> {
  const params = new URLSearchParams({
    model: 'nova-3',
    language: 'id',
    smart_format: 'true',
    diarize: 'true',
    utterances: 'true',
  });
  const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
    method: 'POST',
    headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`, 'Content-Type': 'audio/mp4' },
    body: await openAsBlob(audioPath),
    signal: AbortSignal.timeout(15 * 60_000),
  });
  if (!res.ok) throw new Error(`Deepgram ${res.status}: ${(await res.text()).slice(0, 500)}`);
  const data = (await res.json()) as { results?: { utterances?: Utterance[] } };
  const transcript = formatUtterances((data.results?.utterances ?? []).filter((u) => u.transcript.trim()));
  if (!transcript) throw new UserError('Tidak ada suara percakapan yang terdengar di rekaman ini.');
  return transcript;
}
