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

/** draft hanya untuk rapat: recap keseluruhannya belum dibuat atau belum memuat perubahan terakhir. */
export type NoteStatus = 'draft' | 'processing' | 'ready' | 'error';

/**
 * Satu rekaman, atau satu rapat yang berisi beberapa sesi rekaman.
 * Rapat tidak punya audio; sesinya adalah catatan dengan parentId yang menunjuk ke rapat itu.
 */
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
  parentId: string | null;
  /** Nama sesi dari pengguna, misalnya "Divisi Acara". */
  topic: string | null;
  /** Pekerjaan recap keseluruhan yang terakhir diminta ke server. */
  jobId: string | null;
};

export const isMeeting = (n: Pick<Note, 'audioPath'>) => n.audioPath === '';
export const sessionName = (n: Note) => n.topic || n.title;
