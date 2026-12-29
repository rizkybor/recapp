import type { Note, NoteContent, Speaker } from './types';

export type Turn = { speaker: string; text: string };

/** Label otomatis dari server, sebelum pengguna memberi nama. */
export const isUnnamed = (speaker: string) => /^Speaker \d+$/.test(speaker);

/** Transkrip berisi paragraf "Nama: ucapan". */
export function parseTurns(transcript: string | null): Turn[] {
  const turns: Turn[] = [];
  for (const block of (transcript ?? '').split('\n\n')) {
    const match = /^([^:\n]{1,60}): ([\s\S]*)$/.exec(block);
    if (match) turns.push({ speaker: match[1], text: match[2] });
    else if (block.trim()) turns.push({ speaker: turns.at(-1)?.speaker ?? 'Speaker 1', text: block });
  }
  return turns;
}

/** Semua pembicara urut kemunculan, dengan porsi bicaranya (0 sampai 1) dan hal yang ia sampaikan. */
export function listSpeakers(note: Pick<Note, 'transcript' | 'content'>) {
  const words = new Map<string, number>();
  for (const t of parseTurns(note.transcript)) words.set(t.speaker, (words.get(t.speaker) ?? 0) + t.text.split(/\s+/).length);
  const total = [...words.values()].reduce((a, b) => a + b, 0);
  return [...words].map(([label, n]) => {
    const found = note.content?.speakers?.find((s) => s.label === label);
    return { label, share: total ? n / total : 0, name: found?.name ?? null, points: found?.points ?? [] };
  });
}

/** Mengganti nama pembicara di transkrip dan seluruh isi catatan. Nama yang sudah dipakai berarti orang yang sama. */
export function renameSpeaker(content: NoteContent, transcript: string, from: string, to: string) {
  const word = new RegExp(`(?<![\\p{L}\\p{N}])${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu');
  const swap = (s: string) => s.replace(word, () => to);

  const speakers: Speaker[] = [];
  for (const s of content.speakers ?? []) {
    const label = s.label === from ? to : s.label;
    const points = s.points.map(swap);
    const same = speakers.find((x) => x.label === label);
    if (same) same.points.push(...points);
    else speakers.push({ label, name: s.label === from ? null : s.name, points });
  }
  const turns: Turn[] = [];
  for (const t of parseTurns(transcript)) {
    const speaker = t.speaker === from ? to : t.speaker;
    const last = turns.at(-1);
    if (last?.speaker === speaker) last.text += ` ${t.text}`;
    else turns.push({ speaker, text: t.text });
  }
  return {
    content: {
      ...content,
      title: swap(content.title),
      summary: swap(content.summary),
      sections: content.sections.map((s) => ({ ...s, items: s.items.map(swap) })),
      tasks: content.tasks.map((t) => ({ ...t, task: swap(t.task), owner: t.owner && swap(t.owner) })),
      speakers,
    },
    transcript: turns.map((t) => `${t.speaker}: ${t.text}`).join('\n\n'),
  };
}
