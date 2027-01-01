export const NOTE_TYPES = ['meeting', 'briefing', 'evaluasi'] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

export const TYPE_LABEL: Record<NoteType, string> = {
  meeting: 'Meeting',
  briefing: 'Briefing',
  evaluasi: 'Evaluation',
};

/** Perbedaan ketiga jenis: kapan dipakai, dan bagian apa yang ada di recap-nya. */
export const TYPE_ABOUT: Record<NoteType, { when: string; recap: string }> = {
  meeting: { when: 'People discuss and decide together.', recap: 'Decisions, key points, open questions' },
  briefing: { when: 'One person gives direction before the work starts.', recap: 'Objective, key instructions, what to prepare' },
  evaluasi: { when: 'The team looks back after the work is done.', recap: 'What went well, issues, improvement plan' },
};

export type Task = { task: string; owner: string | null; due: string | null; /** YYYY-MM-DD; tidak ada pada catatan dari versi lama. */ dueDate?: string | null; done?: boolean };
/** label sama dengan yang ada di transkrip; name adalah tebakan AI yang belum dikonfirmasi pengguna. */
export type Speaker = { label: string; name: string | null; points: string[] };
export type Section = { heading: string; items: string[] };

/** Token AI yang terpakai untuk satu permintaan. */
export type Usage = { input: number; output: number };

export type NoteContent = {
  title: string;
  summary: string;
  sections: Section[];
  tasks: Task[];
  /** Tidak ada pada catatan dari versi lama dan recap keseluruhan. */
  speakers?: Speaker[];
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
