import { type Note, TYPE_LABEL } from './types';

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

/** Teks siap kirim; *tebal* mengikuti format WhatsApp. */
export function noteToText(note: Note) {
  const { content } = note;
  if (!content) return note.title;
  const blocks = [
    `*${content.title}*\n${TYPE_LABEL[note.type]} · ${formatDate(note.createdAt)}`,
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
  if (note.isDemo) blocks.push('_Catatan contoh dari mode demo_');
  return blocks.filter(Boolean).join('\n\n');
}
