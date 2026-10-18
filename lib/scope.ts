/**
 * Which surahs this app serves. Quran Foundation's pre-live Content API holds
 * only Al-Fātiḥah and Al-Baqarah, so the demo is scoped to those by default and
 * behaves the same with or without credentials. Production can widen it with
 * QF_CHAPTERS (e.g. "1-114").
 */
export function availableChapters(env: Record<string, string | undefined> = process.env): number[] {
  const raw = env.QF_CHAPTERS?.trim() || "1,2";
  const out = new Set<number>();
  for (const part of raw.split(",")) {
    const [a, b] = part.split("-").map((x) => Number(x.trim()));
    if (!Number.isInteger(a)) continue;
    const end = Number.isInteger(b) ? b! : a!;
    for (let n = a!; n <= end; n++) if (n >= 1 && n <= 114) out.add(n);
  }
  return [...out].sort((x, y) => x - y);
}

/** Parse "2:255" into numbers, or null when malformed. */
export function parseKey(key: string): { chapter: number; verse: number } | null {
  const m = /^(\d{1,3}):(\d{1,3})$/.exec(key.trim());
  if (!m) return null;
  const chapter = Number(m[1]);
  const verse = Number(m[2]);
  if (chapter < 1 || chapter > 114 || verse < 1) return null;
  return { chapter, verse };
}
