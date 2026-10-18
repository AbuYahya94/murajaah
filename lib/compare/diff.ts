/**
 * Word-level alignment of two token sequences by longest common subsequence.
 * Returns the indexes (0-based) of tokens on each side that are NOT part of
 * the common subsequence: the words a ḥāfiẓ has to keep apart.
 */
export interface Alignment {
  lcs: number;
  onlyA: number[];
  onlyB: number[];
}

export function align(a: readonly string[], b: readonly string[]): Alignment {
  const n = a.length;
  const m = b.length;
  // (n+1) x (m+1) table in one typed array; verses are at most ~130 words.
  const w = m + 1;
  const t = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1]! + 1 : Math.max(t[(i + 1) * w + j]!, t[i * w + j + 1]!);
    }
  }
  const onlyA: number[] = [];
  const onlyB: number[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else if (t[(i + 1) * w + j]! >= t[i * w + j + 1]!) {
      onlyA.push(i++);
    } else {
      onlyB.push(j++);
    }
  }
  while (i < n) onlyA.push(i++);
  while (j < m) onlyB.push(j++);
  return { lcs: t[0]!, onlyA, onlyB };
}

/**
 * Matched index pairs of a longest common subsequence, in order. Ties are
 * broken deterministically (prefer advancing in `a`); callers that need
 * symmetry canonicalize the argument order first.
 */
export function alignPairs(a: readonly string[], b: readonly string[]): Array<[number, number]> {
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const t = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1]! + 1 : Math.max(t[(i + 1) * w + j]!, t[i * w + j + 1]!);
    }
  }
  const out: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) out.push([i++, j++]);
    else if (t[(i + 1) * w + j]! >= t[i * w + j + 1]!) i++;
    else j++;
  }
  return out;
}

/** Group sorted indexes into contiguous runs: [1,2,5] -> [[1,2],[5]]. */
export function runs(indexes: readonly number[]): number[][] {
  const out: number[][] = [];
  for (const x of indexes) {
    const last = out[out.length - 1];
    if (last && last[last.length - 1] === x - 1) last.push(x);
    else out.push([x]);
  }
  return out;
}
