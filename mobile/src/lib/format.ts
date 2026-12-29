import { type Note, sessionName, TYPE_LABEL } from './types';

const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const two = (n: number) => String(n).padStart(2, '0');

export function formatDate(ms: number) {
  const d = new Date(ms);
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} · ${two(d.getHours())}.${two(d.getMinutes())}`;
}

export function formatDuration(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return h > 0 ? `${h}:${two(m)}:${two(total % 60)}` : `${two(m)}:${two(total % 60)}`;
}

/** Teks siap kirim; *tebal* mengikuti format WhatsApp. Untuk rapat, ringkasan setiap sesi ikut disertakan. */
export function noteToText(note: Note, sessions: Note[] = []) {
  const { content } = note;
  if (!content) return note.title;
  const blocks = [
    `*${content.title}*\n${note.topic ? `${note.topic} · ` : ''}${TYPE_LABEL[note.type]} · ${formatDate(note.createdAt)}`,
    content.summary,
    ...content.sections
      .filter((s) => s.items.length > 0)
      .map((s) => `*${s.heading}*\n${s.items.map((i) => `• ${i}`).join('\n')}`),
  ];
  if (content.tasks.length > 0) {
    const lines = content.tasks.map((t) => {
      const meta = [t.owner, t.due].filter(Boolean).join(', ');
      return `${t.done ? '✅' : '⬜'} ${t.task}${meta ? ` (${meta})` : ''}`;
    });
    blocks.push(`*Tugas*\n${lines.join('\n')}`);
  }
  const recaps = sessions.filter((s) => s.content);
  if (recaps.length > 0) {
    blocks.push('*Per sesi*', ...recaps.map((s, i) => `*${i + 1}. ${sessionName(s)}*\n${s.content!.summary}`));
  }
  if (note.isDemo) blocks.push('_Catatan contoh_');
  return blocks.filter(Boolean).join('\n\n');
}

export const formatTime = (ms: number) => {
  const d = new Date(ms);
  return `${two(d.getHours())}.${two(d.getMinutes())}`;
};

/** Mengelompokkan catatan (sudah urut dari yang terbaru) menurut hari. */
export function groupByDay(notes: Note[], now = new Date()) {
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = startOf(now);
  const yesterday = startOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const groups: { title: string; data: Note[] }[] = [];
  for (const note of notes) {
    const d = new Date(note.createdAt);
    const day = startOf(d);
    const title = day === today ? 'Hari ini' : day === yesterday ? 'Kemarin' : `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    const last = groups.at(-1);
    if (last?.title === title) last.data.push(note);
    else groups.push({ title, data: [note] });
  }
  return groups;
}
