import type { Note, Task } from './types';

/** Satu tugas beserta tempatnya: index adalah urutannya di catatan itu. */
export type TaskItem = { noteId: string; noteTitle: string; index: number; task: Task };

const two = (n: number) => String(n).padStart(2, '0');
/** Tanggal menurut jam HP, dalam format YYYY-MM-DD. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const parseDay = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/**
 * Tugas dari semua catatan, tanpa pengulangan: recap keseluruhan sudah memuat tugas semua sesinya,
 * jadi sesi hanya dipakai bila recap itu belum ada atau belum memuat perubahan terakhir.
 */
export function collectTasks(notes: Note[]): TaskItem[] {
  const complete = new Set(notes.filter((n) => n.audioPath === '' && n.status === 'ready' && n.content).map((n) => n.id));
  return notes
    .filter((n) => n.content && (n.audioPath === '' ? complete.has(n.id) : !n.parentId || !complete.has(n.parentId)))
    .flatMap((n) => n.content!.tasks.map((task, index) => ({ noteId: n.id, noteTitle: n.topic || n.title, index, task })));
}

export type TaskGroup = { key: 'overdue' | 'today' | 'week' | 'later' | 'none' | 'done'; title: string; data: TaskItem[] };

export function groupTasks(items: TaskItem[], now: Date): TaskGroup[] {
  const today = dayKey(now);
  const week = dayKey(addDays(now, 7));
  const groups: TaskGroup[] = [
    { key: 'overdue', title: 'Overdue', data: [] },
    { key: 'today', title: 'Today', data: [] },
    { key: 'week', title: 'Next 7 days', data: [] },
    { key: 'later', title: 'Later', data: [] },
    { key: 'none', title: 'No date', data: [] },
    { key: 'done', title: 'Completed', data: [] },
  ];
  for (const item of items) {
    const { done, dueDate } = item.task;
    const at = done ? 5 : !dueDate ? 4 : dueDate < today ? 0 : dueDate === today ? 1 : dueDate <= week ? 2 : 3;
    groups[at].data.push(item);
  }
  for (const g of groups.slice(0, 4)) g.data.sort((a, b) => a.task.dueDate!.localeCompare(b.task.dueDate!));
  return groups.filter((g) => g.data.length > 0);
}

/** Penanggung jawab yang punya tugas terbuka, dari yang paling banyak. Huruf besar kecil tidak dibedakan. */
export function listOwners(items: TaskItem[]): { value: string; label: string }[] {
  const owners = new Map<string, { label: string; n: number }>();
  for (const { task } of items) {
    const label = task.owner?.trim();
    if (!label || task.done) continue;
    const old = owners.get(label.toLowerCase());
    owners.set(label.toLowerCase(), { label: old?.label ?? label, n: (old?.n ?? 0) + 1 });
  }
  return [...owners].sort((a, b) => b[1].n - a[1].n).map(([value, { label }]) => ({ value, label }));
}
export const isOwnedBy = (item: TaskItem, owner: string) => item.task.owner?.trim().toLowerCase() === owner;

export type Reminder = { id: string; at: Date; title: string; body: string };
/** iOS hanya menyimpan 64 notifikasi terjadwal per aplikasi. */
const MAX_REMINDERS = 60;

/** Satu pengingat per hari yang punya tenggat. Dengan private, judul tugasnya tidak ikut tampil di layar kunci. */
export function planReminders(items: TaskItem[], now: Date, hour: number, isPrivate: boolean): Reminder[] {
  const days = new Map<string, string[]>();
  for (const { task } of items) {
    if (task.done || !task.dueDate) continue;
    days.set(task.dueDate, [...(days.get(task.dueDate) ?? []), task.task]);
  }
  return [...days]
    .map(([day, tasks]) => {
      const at = parseDay(day);
      at.setHours(hour, 0, 0, 0);
      const title = tasks.length === 1 ? '1 task is due today' : `${tasks.length} tasks are due today`;
      const more = tasks.length > 3 ? `\nand ${tasks.length - 3} more` : '';
      return { id: `due-${day}`, at, title, body: isPrivate ? 'Open Recapp to see what is due.' : tasks.slice(0, 3).map((t) => (tasks.length > 1 ? `• ${t}` : t)).join('\n') + more };
    })
    .filter((r) => r.at > now)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, MAX_REMINDERS);
}
