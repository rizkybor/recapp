/**
 * Kata yang hampir selalu kasar. Kata yang juga punya arti biasa, misalnya nama hewan atau
 * nama suku dan agama, dinilai oleh AI dari konteksnya lewat bagian "hide" di summarize.ts.
 */
const WORDS = [
  'bangsat', 'bajingan', 'kontol', 'memek', 'ngentot', 'ngentod', 'entot', 'jancok', 'jancuk', 'dancok', 'goblok', 'goblog', 'tolol',
  'keparat', 'brengsek', 'pantek', 'pukimak', 'lonte', 'fuck\\p{L}*', 'motherfuck\\p{L}*', 'shit', 'bullshit', 'bitch(?:es)?', 'asshole', 'bastard', 'cunt', 'nigg(?:a|er)s?',
];
const RUDE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${WORDS.join('|')})(?:nya|lah|mu|ku)?(?![\\p{L}\\p{N}])`, 'giu');
const MASK = '***';

export const maskWords = (text: string) => text.replace(RUDE, MASK);

/** Menyamarkan kutipan yang ditandai AI, tanpa mempedulikan huruf besar dan jarak. */
export function maskQuotes(text: string, quotes: string[]) {
  let result = text;
  for (const quote of quotes) {
    const words = quote.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (words.join('').length < 3) continue;
    result = result.replace(new RegExp(`(?<![\\p{L}\\p{N}])${words.join('\\s+')}(?![\\p{L}\\p{N}])`, 'giu'), MASK);
  }
  return result;
}

/** Menerapkan fungsi ke semua teks di dalam sebuah objek. */
export function mapText<T>(value: T, change: (s: string) => string): T {
  if (typeof value === 'string') return change(value) as T;
  if (Array.isArray(value)) return value.map((v) => mapText(v, change)) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapText(v, change)])) as T;
  return value;
}
