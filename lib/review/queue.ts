/**
 * "Review again" list: pure functions over a plain array, so the rules are
 * unit-tested without a browser. Persistence lives in ./store.ts.
 *
 * An item is either one āyah ("2:48") or a confusion PAIR of two āyāt saved
 * from a comparison ("2:48|2:123", always in muṣḥaf order).
 */

export interface ReviewItem {
  /** "c:v" for an āyah, "c:v|c:v" for a pair. */
  key: string;
  /** YYYY-MM-DD the item was added. */
  added: string;
  /** YYYY-MM-DD the user last marked it revised. */
  revised?: string;
}

export const MAX_ITEMS = 500;

const VERSE_RE = /^\d{1,3}:\d{1,3}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function cmpKey(x: string, y: string): number {
  const [xc, xv] = x.split(":").map(Number);
  const [yc, yv] = y.split(":").map(Number);
  return xc! - yc! || xv! - yv!;
}

/** Canonical key for a pair, independent of argument order. */
export function pairKey(a: string, b: string): string {
  return cmpKey(a, b) <= 0 ? `${a}|${b}` : `${b}|${a}`;
}

export function isPair(key: string): boolean {
  return key.includes("|");
}

/** The āyāt an item refers to. */
export function versesOf(key: string): string[] {
  return key.split("|");
}

export function validKey(key: string): boolean {
  const parts = versesOf(key);
  if (parts.length === 1) return VERSE_RE.test(key);
  return parts.length === 2 && parts.every((p) => VERSE_RE.test(p)) && parts[0] !== parts[1] && pairKey(parts[0]!, parts[1]!) === key;
}

export function today(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function has(queue: readonly ReviewItem[], key: string): boolean {
  return queue.some((i) => i.key === key);
}

/** Add (or re-surface) an item. Re-adding clears "revised" so it comes back to the top. */
export function add(queue: readonly ReviewItem[], key: string, date: string): ReviewItem[] {
  if (!validKey(key)) return [...queue];
  return [{ key, added: date }, ...queue.filter((i) => i.key !== key)].slice(0, MAX_ITEMS);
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
    const { key, added, revised } = x as Record<string, unknown>;
    if (typeof key !== "string" || !validKey(key) || seen.has(key)) continue;
    if (typeof added !== "string" || !DATE_RE.test(added)) continue;
    seen.add(key);
    out.push({ key, added, ...(typeof revised === "string" && DATE_RE.test(revised) ? { revised } : {}) });
  }
  return out.slice(0, MAX_ITEMS);
}
