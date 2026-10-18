import { normalizeWord } from "../quran/normalize.ts";
import { align, runs } from "./diff.ts";
import type { Verse } from "../types.ts";

export interface Comparison {
  /** Word positions (API numbering) in A that have no counterpart in B. */
  onlyA: number[];
  /** Word positions in B that have no counterpart in A. */
  onlyB: number[];
  /** Words matched in order (longest common subsequence). */
  shared: number;
  /** Shared words as a share of all words, 0..1 (Dice coefficient). */
  overlap: number;
  /** Contiguous groups of differing words, for screen-reader summaries. */
  groupsA: number[][];
  groupsB: number[][];
}

/**
 * Textual comparison of two āyāt at the word level. Words are matched on a
 * comparison key (marks stripped, letter variants folded), but positions refer
 * to the API's words, so the UI highlights the verbatim text.
 */
export function compareVerses(a: Verse, b: Verse): Comparison {
  const ta = a.words.map((w) => normalizeWord(w.t));
  const tb = b.words.map((w) => normalizeWord(w.t));
  const { lcs, onlyA, onlyB } = align(ta, tb);
  const pa = onlyA.map((i) => a.words[i]!.p);
  const pb = onlyB.map((i) => b.words[i]!.p);
  const total = ta.length + tb.length;
  return {
    onlyA: pa,
    onlyB: pb,
    shared: lcs,
    overlap: total === 0 ? 0 : (2 * lcs) / total,
    groupsA: runs(pa),
    groupsB: runs(pb),
  };
}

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
export function suggestSimilar(target: Verse, pool: Verse[], { limit = 3, minOverlap = 0.5, minShared = 4 } = {}): Suggestion[] {
  if (target.words.length < minShared) return [];
  const ta = target.words.map((w) => normalizeWord(w.t));
  const countA = counts(ta);
  const out: Suggestion[] = [];
  for (const v of pool) {
    if (v.key === target.key || v.words.length < minShared) continue;
    const tb = v.words.map((w) => normalizeWord(w.t));
    // Cheap upper bound (shared multiset size >= LCS) before the O(n·m) alignment.
    let common = 0;
    for (const [t, c] of counts(tb)) common += Math.min(c, countA.get(t) ?? 0);
    if ((2 * common) / (ta.length + tb.length) < minOverlap) continue;
    const { lcs } = align(ta, tb);
    const overlap = (2 * lcs) / (ta.length + tb.length);
    if (overlap >= minOverlap && lcs >= minShared) out.push({ key: v.key, overlap, shared: lcs });
  }
  return out.sort((x, y) => y.overlap - x.overlap || y.shared - x.shared).slice(0, limit);
}

function counts(tokens: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of tokens) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
}
