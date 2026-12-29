export const NOTE_TYPES = ['meeting', 'briefing', 'evaluasi'] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

export const TYPE_LABEL: Record<NoteType, string> = {
  meeting: 'Meeting',
  briefing: 'Briefing',
  evaluasi: 'Evaluasi',
};

export type Task = { task: string; owner: string | null; due: string | null; done?: boolean };
export type Section = { heading: string; items: string[] };

export type NoteContent = {
  title: string;
  summary: string;
  sections: Section[];
  tasks: Task[];
};

export type NoteStatus = 'processing' | 'ready' | 'error';

export type Note = {
  id: string;
  type: NoteType;
  title: string;
  createdAt: number;
  durationMs: number;
  /** Relatif terhadap folder dokumen: path absolut di iOS berubah setiap aplikasi diperbarui. */
  audioPath: string;
  status: NoteStatus;
  error: string | null;
  isDemo: boolean;
  content: NoteContent | null;
  transcript: string | null;
};
