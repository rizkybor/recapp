import { openAsBlob } from 'node:fs';

type Word = { word: string; punctuated_word?: string; speaker?: number };

/**
 * Menyusun transkrip per pembicara dari setiap kata. Potongan kalimat dari Deepgram tidak dipakai,
 * karena satu potongan bisa berisi dua orang bila mereka bicara tanpa jeda.
 */
export function formatWords(words: Word[]): string {
  const turns: { speaker: number; text: string }[] = [];
  for (const w of words) {
    const last = turns.at(-1);
    const speaker = w.speaker ?? last?.speaker ?? 0;
    const text = w.punctuated_word ?? w.word;
    if (last?.speaker === speaker) last.text += ` ${text}`;
    else turns.push({ speaker, text });
  }
  // Satu kata yang "berpindah" pembicara di tengah kalimat hampir pasti salah label, jadi dikembalikan.
  for (let i = turns.length - 2; i > 0; i--) {
    const [before, turn, after] = [turns[i - 1], turns[i], turns[i + 1]];
    if (!after || before.speaker !== after.speaker || !/^\p{Ll}[\p{L}\p{N}-]*$/u.test(turn.text) || /[.?!]$/.test(before.text)) continue;
    before.text += ` ${turn.text} ${after.text}`;
    turns.splice(i, 2);
  }
  // Nomor mengikuti urutan bicara, agar pembuka acara selalu Speaker 1.
  const order = [...new Set(turns.map((t) => t.speaker))];
  return turns.map((t) => `Speaker ${order.indexOf(t.speaker) + 1}: ${t.text}`).join('\n\n');
}

/** seconds dipakai untuk menghitung jatah pengguna, termasuk bila tidak ada ucapan yang terdengar. */
export type Transcript = { text: string; seconds: number };

export async function transcribe(audioPath: string): Promise<Transcript> {
  const params = new URLSearchParams({
    model: 'nova-3',
    language: 'id',
    smart_format: 'true',
    // Pemisah suara terbaru. diarize=true memakai versi lama yang sering menggabungkan suara mirip.
    diarize_model: 'latest',
  });
  const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
    method: 'POST',
    headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`, 'Content-Type': 'audio/mp4' },
    body: await openAsBlob(audioPath),
    signal: AbortSignal.timeout(15 * 60_000),
  });
  if (!res.ok) throw new Error(`Deepgram ${res.status}: ${(await res.text()).slice(0, 500)}`);
  const data = (await res.json()) as { metadata?: { duration?: number }; results?: { channels?: { alternatives?: { words?: Word[] }[] }[] } };
  return { text: formatWords(data.results?.channels?.[0]?.alternatives?.[0]?.words ?? []), seconds: data.metadata?.duration ?? 0 };
}
