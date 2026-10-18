import { normalizeWord } from "../quran/normalize.ts";
import { align } from "./diff.ts";
import type { Verse } from "../types.ts";

// Suggestions use the lossy DISCOVERY key on purpose: they only propose
// candidates. What actually differs is decided by compareExact (./exact.ts).

export interface Suggestion {
  key: string;
  overlap: number;
  shared: number;
}

/**
 * Āyāt in `pool` whose wording overlaps most with `target`, computed on
 * request over verses the server already holds (one surah). Nothing is
 * precomputed or stored. Short āyāt are skipped: a few shared words between
 * short āyāt say little.
 */
export function suggestSimilar(target: Verse, pool: Verse[], opts: SuggestOptions = {}): Suggestion[] {
  return suggestPrepared(prepare(target), pool.map(prepare), opts);
}

/**
 * The same suggestions for every āyah of a pool at once. Each āyah is
 * normalized once (not once per pair), which is what makes a whole surah
 * cheap enough for a Worker's CPU budget.
 */
export function suggestAll(pool: Verse[], opts: SuggestOptions = {}): Record<string, Suggestion[]> {
  const prepared = pool.map(prepare);
  return Object.fromEntries(prepared.map((p) => [p.key, suggestPrepared(p, prepared, opts)]));
}

interface SuggestOptions {
  limit?: number;
  minOverlap?: number;
  minShared?: number;
}

interface Prepared {
  key: string;
  tokens: string[];
  counts: Map<string, number>;
}

function prepare(v: Verse): Prepared {
  const tokens = v.words.map((w) => normalizeWord(w.t));
  return { key: v.key, tokens, counts: counts(tokens) };
}

function suggestPrepared(a: Prepared, pool: Prepared[], { limit = 3, minOverlap = 0.5, minShared = 4 }: SuggestOptions): Suggestion[] {
  if (a.tokens.length < minShared) return [];
  const out: Suggestion[] = [];
  for (const b of pool) {
    if (b.key === a.key || b.tokens.length < minShared) continue;
    const total = a.tokens.length + b.tokens.length;
    // Length alone can rule a pair out: overlap can never exceed 2·min/(sum).
    if ((2 * Math.min(a.tokens.length, b.tokens.length)) / total < minOverlap) continue;
    // Cheap upper bound (shared multiset size >= LCS) before the O(n·m) alignment.
    let common = 0;
    for (const [t, c] of b.counts) common += Math.min(c, a.counts.get(t) ?? 0);
    if ((2 * common) / total < minOverlap) continue;
    const { lcs } = align(a.tokens, b.tokens);
    const overlap = (2 * lcs) / total;
    if (overlap >= minOverlap && lcs >= minShared) out.push({ key: b.key, overlap, shared: lcs });
  }
  return out.sort((x, y) => y.overlap - x.overlap || y.shared - x.shared).slice(0, limit);
}

function counts(tokens: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of tokens) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
}
