/** Animasi singkat yang menandai sesuatu berhasil. saved: rekaman selesai. ready: recap jadi. */
export type Moment = { kind: 'setup' | 'saved' | 'ready' | 'deleted'; title: string; text?: string };

let listener: ((m: Moment) => void) | null = null;
export const onMoment = (l: typeof listener) => {
  listener = l;
};
export const showMoment = (m: Moment) => listener?.(m);
