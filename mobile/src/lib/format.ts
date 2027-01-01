import { type Note, sessionName, type Task, TYPE_LABEL } from './types';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');

export function formatDate(ms: number) {
  const d = new Date(ms);
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} · ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** Dari YYYY-MM-DD menjadi "Fri, 8 Jan 2027". */
export function formatDay(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  return `${DAYS[new Date(y, m - 1, d).getDay()]}, ${d} ${MONTHS[m - 1]} ${y}`;
}

/** Tenggat seperti yang diucapkan, atau tanggalnya bila hanya itu yang ada. */
export const dueText = (t: Task) => t.due ?? (t.dueDate ? formatDay(t.dueDate) : null);

export function formatDuration(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return h > 0 ? `${h}:${two(m)}:${two(total % 60)}` : `${two(m)}:${two(total % 60)}`;
}

export const itemsToText = (items: string[]) => items.map((i) => `• ${i}`).join('\n');

export const tasksToText = (tasks: Task[]) =>
  tasks
    .map((t) => {
      const meta = [t.owner, dueText(t)].filter(Boolean).join(', ');
      return `${t.done ? '✅' : '⬜'} ${t.task}${meta ? ` (${meta})` : ''}`;
    })
    .join('\n');

export const speakersToText = (speakers: { label: string; points: string[] }[]) =>
  speakers.map((s) => [s.label, itemsToText(s.points)].filter(Boolean).join('\n')).join('\n\n');

/** Teks siap kirim; *tebal* mengikuti format WhatsApp. Untuk rapat, ringkasan setiap sesi ikut disertakan. */
export function noteToText(note: Note, sessions: Note[] = []) {
  const { content } = note;
  if (!content) return note.title;
  const blocks = [
    `*${content.title}*\n${note.topic ? `${note.topic} · ` : ''}${TYPE_LABEL[note.type]} · ${formatDate(note.createdAt)}`,
    content.summary,
    ...content.sections
      .filter((s) => s.items.length > 0)
      .map((s) => `*${s.heading}*\n${itemsToText(s.items)}`),
  ];
  if (content.tasks.length > 0) {
    blocks.push(`*Tasks*\n${tasksToText(content.tasks)}`);
  }
  const spoke = content.speakers?.filter((s) => s.points.length > 0) ?? [];
  if (spoke.length > 0) blocks.push(`*Who said what*\n${speakersToText(spoke)}`);
  const recaps = sessions.filter((s) => s.content);
  if (recaps.length > 0) {
    blocks.push('*By session*', ...recaps.map((s, i) => `*${i + 1}. ${sessionName(s)}*\n${s.content!.summary}`));
  }
  if (note.isDemo) blocks.push('_Sample note_');
  return blocks.filter(Boolean).join('\n\n');
}

export const formatNumber = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

export const formatSize = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);

export const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

export const formatTime = (ms: number) => {
  const d = new Date(ms);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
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
    const title = day === today ? 'Today' : day === yesterday ? 'Yesterday' : `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    const last = groups.at(-1);
    if (last?.title === title) last.data.push(note);
    else groups.push({ title, data: [note] });
  }
  return groups;
}
