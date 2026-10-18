/**
 * "Review again" queue: pure functions over a plain array, so the rules are
 * unit-tested without a browser. Persistence lives in ./store.ts.
 */

export interface ReviewItem {
  /** Verse key, e.g. "2:48". */
  key: string;
  /** Optional partner when queued from a comparison, e.g. "2:123". */
  with?: string;
  /** YYYY-MM-DD the item was added. */
  added: string;
  /** YYYY-MM-DD the user last marked it revised. */
  revised?: string;
}

export const MAX_ITEMS = 500;

const KEY_RE = /^\d{1,3}:\d{1,3}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function today(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function has(queue: readonly ReviewItem[], key: string): boolean {
  return queue.some((i) => i.key === key);
}

/** Add (or re-surface) a verse. Re-adding clears "revised" so it comes back to the top. */
export function add(queue: readonly ReviewItem[], key: string, date: string, partner?: string): ReviewItem[] {
  if (!KEY_RE.test(key)) return [...queue];
  const rest = queue.filter((i) => i.key !== key);
  const item: ReviewItem = { key, added: date, ...(partner && KEY_RE.test(partner) ? { with: partner } : {}) };
  return [item, ...rest].slice(0, MAX_ITEMS);
}

export function remove(queue: readonly ReviewItem[], key: string): ReviewItem[] {
  return queue.filter((i) => i.key !== key);
}

export function markRevised(queue: readonly ReviewItem[], key: string, date: string): ReviewItem[] {
  return queue.map((i) => (i.key === key ? { ...i, revised: date } : i));
}

/**
 * Order for revision: never-revised first (newest added first), then the
 * ones revised longest ago. Items revised today sink to the bottom.
 */
export function ordered(queue: readonly ReviewItem[]): ReviewItem[] {
  return [...queue].sort((a, b) => {
    if (!a.revised !== !b.revised) return a.revised ? 1 : -1;
    if (!a.revised && !b.revised) return b.added.localeCompare(a.added);
    return a.revised!.localeCompare(b.revised!);
  });
}

/** Defensive parse of whatever is in storage: drop anything malformed. */
export function parse(raw: string | null): ReviewItem[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const out: ReviewItem[] = [];
  for (const x of data) {
    if (!x || typeof x !== "object") continue;
    const { key, added, revised, with: partner } = x as Record<string, unknown>;
    if (typeof key !== "string" || !KEY_RE.test(key) || seen.has(key)) continue;
    if (typeof added !== "string" || !DATE_RE.test(added)) continue;
    seen.add(key);
    out.push({
      key,
      added,
      ...(typeof revised === "string" && DATE_RE.test(revised) ? { revised } : {}),
      ...(typeof partner === "string" && KEY_RE.test(partner) ? { with: partner } : {}),
    });
  }
  return out.slice(0, MAX_ITEMS);
}
