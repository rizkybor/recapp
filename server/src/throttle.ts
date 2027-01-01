/** Membatasi jumlah percobaan per kunci dalam jendela waktu. Disimpan di memori; cukup untuk satu server. */
export function createThrottle(max: number, windowMs: number, now = Date.now) {
  const seen = new Map<string, { n: number; until: number }>();
  return (key: string) => {
    const t = now();
    if (seen.size > 10_000) for (const [k, v] of seen) if (v.until < t) seen.delete(k);
    const old = seen.get(key);
    const entry = old && old.until > t ? old : { n: 0, until: t + windowMs };
    entry.n++;
    seen.set(key, entry);
    return entry.n <= max;
  };
}
