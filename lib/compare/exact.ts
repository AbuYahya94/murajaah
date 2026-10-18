import { exactWord, lettersWord, normalizeWord } from "../quran/normalize.ts";
import { alignPairs } from "./diff.ts";
import { cmpKey } from "./order.ts";
import type { Verse } from "../types.ts";

/**
 * Exact, symmetric, word-level comparison of two āyāt.
 *
 * Words are LINED UP with the lossy discovery key (so a word whose vowels
 * differ still finds its counterpart), then JUDGED with the exact key (the
 * verbatim word minus purely presentational marks). Every word of both āyāt
 * gets one of:
 *
 * - same:    the same word in the corresponding place;
 * - vowels:  the same letters in the corresponding place, but different
 *            vowels or recitation marks (letters compared exactly, unfolded);
 * - moved:   the word occurs in both āyāt, but in a different order
 *            (for example two clauses whose order is swapped);
 * - changed: a different word stands in the corresponding place, or the
 *            same word with a different letter (e.g. a different hamza seat);
 * - added:   the word has no counterpart in the other āyah.
 *
 * Moved words are judged exactly too: `detailA/detailB` say when a moved
 * word ALSO differs in vowels or letters from its counterpart.
 *
 * Symmetry: the result never depends on argument order. The pair is put in
 * muṣḥaf order before aligning, and moves are found as the common words that
 * are not in EVERY longest consistent ordering, so a swap marks both swapped
 * words instead of an arbitrary one of them.
 */

export type Kind = "same" | "vowels" | "moved" | "changed" | "added";

export interface Row {
  /** "same": identical run shown once; "diff": the corresponding stretch of each āyah. */
  kind: "same" | "diff";
  /** Word positions (API numbering) of each āyah in this row, in order. */
  a: number[];
  b: number[];
}

export interface Difference {
  type: "moved" | "changed" | "added" | "vowels";
  a: number[];
  b: number[];
  /** For a moved word: it also differs in vowels, or in letters, from its counterpart. */
  detail?: "vowels" | "changed";
}

export interface ExactComparison {
  /** Verbatim-identical texts (after removing presentational marks only). */
  identical: boolean;
  /** Same letters in the same order, but some vowels or marks differ. */
  sameLetters: boolean;
  marksA: Record<number, Kind>;
  marksB: Record<number, Kind>;
  /** Moved words that also differ from their counterpart, by position. */
  detailA: Record<number, "vowels" | "changed">;
  detailB: Record<number, "vowels" | "changed">;
  rows: Row[];
  differences: Difference[];
}

interface Tok {
  p: number;
  loose: string;
  letters: string;
  exact: string;
}

const toks = (v: Verse): Tok[] => v.words.map((w) => ({ p: w.p, loose: normalizeWord(w.t), letters: lettersWord(w.t), exact: exactWord(w.t) }));

/** Two corresponding words: identical, vowels/marks only, or a letter difference. */
function judge(x: Tok, y: Tok): "same" | "vowels" | "changed" {
  if (x.exact === y.exact) return "same";
  return x.letters === y.letters ? "vowels" : "changed";
}

/** Length of the longest strictly increasing subsequence. */
function lisLength(seq: number[]): number {
  const tails: number[] = [];
  for (const x of seq) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tails[mid]! < x) lo = mid + 1;
      else hi = mid;
    }
    tails[lo] = x;
  }
  return tails.length;
}

export function compareExact(a: Verse, b: Verse): ExactComparison {
  if (a.key !== b.key && cmpKey(a.key, b.key) > 0) return flip(compareExact(b, a));
  const A = toks(a);
  const B = toks(b);

  const identical = A.length === B.length && A.every((t, i) => t.exact === B[i]!.exact);
  const sameLetters = !identical && A.length === B.length && A.every((t, i) => t.letters === B[i]!.letters);

  // 1. Words that occur exactly once in each āyah (by discovery key) are unambiguous correspondences.
  const count = (ts: Tok[]) => ts.reduce((m, t) => m.set(t.loose, (m.get(t.loose) ?? 0) + 1), new Map<string, number>());
  const ca = count(A);
  const cb = count(B);
  const unique: Array<[number, number]> = [];
  A.forEach((t, i) => {
    if (t.loose && ca.get(t.loose) === 1 && cb.get(t.loose) === 1) unique.push([i, B.findIndex((u) => u.loose === t.loose)]);
  });

  // 2. Stable = in every longest order-consistent subset; the rest changed order.
  const js = unique.map(([, j]) => j);
  const L = lisLength(js);
  const stable: Array<[number, number]> = [];
  const moved: Array<[number, number]> = [];
  unique.forEach((pair, k) => {
    const without = js.slice(0, k).concat(js.slice(k + 1));
    (lisLength(without) < L ? stable : moved).push(pair);
  });

  // 3. Between stable anchors, align the remaining words in order.
  const isMovedA = new Set(moved.map(([i]) => i));
  const isMovedB = new Set(moved.map(([, j]) => j));
  const matched: Array<[number, number]> = [];
  const bounds: Array<[number, number]> = [[-1, -1], ...stable, [A.length, B.length]];
  for (let k = 0; k < bounds.length - 1; k++) {
    const [i0, j0] = bounds[k]!;
    const [i1, j1] = bounds[k + 1]!;
    const ga: number[] = [];
    const gb: number[] = [];
    for (let i = i0 + 1; i < i1; i++) if (!isMovedA.has(i)) ga.push(i);
    for (let j = j0 + 1; j < j1; j++) if (!isMovedB.has(j)) gb.push(j);
    for (const [x, y] of alignPairs(
      ga.map((i) => A[i]!.loose),
      gb.map((j) => B[j]!.loose),
    ))
      matched.push([ga[x]!, gb[y]!]);
    if (k < stable.length) matched.push(stable[k]!);
  }
  matched.sort((x, y) => x[0] - y[0]);

  // 4. Leftover words present on both sides (non-unique words) also moved.
  const usedA = new Set([...matched.map(([i]) => i), ...isMovedA]);
  const usedB = new Set([...matched.map(([, j]) => j), ...isMovedB]);
  for (let i = 0; i < A.length; i++) {
    if (usedA.has(i)) continue;
    const j = B.findIndex((u, jj) => !usedB.has(jj) && u.loose === A[i]!.loose && u.loose !== "");
    if (j >= 0) {
      moved.push([i, j]);
      usedA.add(i);
      usedB.add(j);
    }
  }

  // 5. Label every word.
  const kindA: Kind[] = A.map(() => "added");
  const kindB: Kind[] = B.map(() => "added");
  for (const [i, j] of matched) kindA[i] = kindB[j] = judge(A[i]!, B[j]!);
  const letterChanges = matched.filter(([i]) => kindA[i] === "changed");
  for (const [i, j] of moved) kindA[i] = kindB[j] = "moved";
  const detailA: Record<number, "vowels" | "changed"> = {};
  const detailB: Record<number, "vowels" | "changed"> = {};
  for (const [i, j] of moved) {
    const d = judge(A[i]!, B[j]!);
    if (d !== "same") detailA[A[i]!.p] = detailB[B[j]!.p] = d;
  }
  // Unmatched words: "changed" when the other āyah has unmatched words in the
  // same gap between matched words, otherwise "added".
  const gapOf = (x: number, side: 0 | 1) => matched.filter((m) => m[side] < x).length;
  const gapsA = new Map<number, number[]>();
  const gapsB = new Map<number, number[]>();
  kindA.forEach((k, i) => k === "added" && gapsA.set(gapOf(i, 0), [...(gapsA.get(gapOf(i, 0)) ?? []), i]));
  kindB.forEach((k, j) => k === "added" && gapsB.set(gapOf(j, 1), [...(gapsB.get(gapOf(j, 1)) ?? []), j]));
  const differences: Difference[] = [];
  const gaps = [...new Set([...gapsA.keys(), ...gapsB.keys()])].sort((x, y) => x - y);
  const changeAt = new Map<number, Difference>();
  for (const g of gaps) {
    const ia = gapsA.get(g) ?? [];
    const jb = gapsB.get(g) ?? [];
    if (ia.length && jb.length) {
      ia.forEach((i) => (kindA[i] = "changed"));
      jb.forEach((j) => (kindB[j] = "changed"));
      changeAt.set(g, { type: "changed", a: ia.map((i) => A[i]!.p), b: jb.map((j) => B[j]!.p) });
    } else {
      changeAt.set(g, { type: "added", a: ia.map((i) => A[i]!.p), b: jb.map((j) => B[j]!.p) });
    }
  }

  // 6. Differences in reading order of āyah A.
  const events: Array<[number, Difference]> = [];
  for (const [i, j] of [...moved].sort((x, y) => x[0] - y[0])) {
    const d = detailA[A[i]!.p];
    events.push([i, { type: "moved", a: [A[i]!.p], b: [B[j]!.p], ...(d ? { detail: d } : {}) }]);
  }
  for (const [i, j] of matched) if (kindA[i] === "vowels") events.push([i, { type: "vowels", a: [A[i]!.p], b: [B[j]!.p] }]);
  for (const [i, j] of letterChanges) events.push([i, { type: "changed", a: [A[i]!.p], b: [B[j]!.p] }]);
  for (const [g, d] of changeAt) {
    const firstA = d.a.length ? A.findIndex((t) => t.p === d.a[0]) : (matched[g - 1]?.[0] ?? -1) + 0.5;
    events.push([firstA, d]);
  }
  events.sort((x, y) => x[0] - y[0]);
  differences.push(...events.map(([, d]) => d));

  return {
    identical,
    sameLetters,
    marksA: Object.fromEntries(A.map((t, i) => [t.p, kindA[i]!])),
    marksB: Object.fromEntries(B.map((t, j) => [t.p, kindB[j]!])),
    detailA,
    detailB,
    rows: buildRows(A, B, matched, kindA, kindB, moved),
    differences,
  };
}

/**
 * Clause rows: maximal runs of identical words are shown once; everything
 * between them is shown side by side. A move that crosses identical words
 * pulls them into the same row, so a swapped clause is read as one unit.
 */
function buildRows(A: Tok[], B: Tok[], matched: Array<[number, number]>, kindA: Kind[], kindB: Kind[], moved: Array<[number, number]>): Row[] {
  const anchors = matched.filter(([i]) => kindA[i] === "same");
  const R = anchors.length;
  const gapA = (i: number) => anchors.filter(([x]) => x < i).length;
  const gapB = (j: number) => anchors.filter(([, y]) => y < j).length;

  // Intervals of gap indexes that must be shown together.
  const intervals: Array<[number, number]> = [];
  kindA.forEach((k, i) => k !== "same" && intervals.push([gapA(i), gapA(i)]));
  kindB.forEach((k, j) => k !== "same" && intervals.push([gapB(j), gapB(j)]));
  for (const [i, j] of moved) {
    const x = gapA(i);
    const y = gapB(j);
    intervals.push([Math.min(x, y), Math.max(x, y)]);
  }
  intervals.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const regions: Array<[number, number]> = [];
  for (const iv of intervals) {
    const last = regions[regions.length - 1];
    if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1]);
    else regions.push([iv[0], iv[1]]);
  }

  const rows: Row[] = [];
  const pushSame = (k: number) => {
    const [i, j] = anchors[k]!;
    const last = rows[rows.length - 1];
    if (last?.kind === "same") {
      last.a.push(A[i]!.p);
      last.b.push(B[j]!.p);
    } else rows.push({ kind: "same", a: [A[i]!.p], b: [B[j]!.p] });
  };
  let g = 0;
  while (g <= R) {
    const region = regions.find(([lo]) => lo === g);
    if (region) {
      const [lo, hi] = region;
      const inRegion = (kind: Kind, gap: number) => (kind === "same" ? gap >= lo && gap < hi : gap >= lo && gap <= hi);
      const a = A.map((t, i) => ({ t, i })).filter(({ i }) => inRegion(kindA[i]!, gapA(i)));
      const b = B.map((t, j) => ({ t, j })).filter(({ j }) => inRegion(kindB[j]!, gapB(j)));
      rows.push({ kind: "diff", a: a.map(({ t }) => t.p), b: b.map(({ t }) => t.p) });
      g = hi;
    }
    if (g < R) pushSame(g);
    g++;
  }
  return rows;
}

function flip(r: ExactComparison): ExactComparison {
  return {
    identical: r.identical,
    sameLetters: r.sameLetters,
    marksA: r.marksB,
    marksB: r.marksA,
    detailA: r.detailB,
    detailB: r.detailA,
    rows: r.rows.map((row) => ({ kind: row.kind, a: row.b, b: row.a })),
    differences: r.differences.map((d) => ({ ...d, a: d.b, b: d.a })),
  };
}
