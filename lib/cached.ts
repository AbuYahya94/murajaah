import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { cache as perRender } from "react";
import { ContentCache } from "./content-cache";
import { suggestSimilar, type Suggestion } from "./compare/compare";
import * as qf from "./qf/content";
import type { Verse } from "./types";

/**
 * The app's only route to content: single-request API functions behind one
 * per-process ContentCache.
 *
 * Retention (QF Developer Terms: no caching beyond one week):
 * - refreshed in the background after 1 day;
 * - hard limit 6 days: older items are purged and never served; if the API
 *   cannot be reached by then, pages fail with a friendly error;
 * - a sweep every 15 minutes purges expired items even when nobody reads them;
 * - the cache lives only in this process's memory (never on disk), so a
 *   restart wipes it;
 * - pages that show content are rendered per request and sent no-store;
 * - every page and API response that carries content also carries WHEN that
 *   content was acquired (the oldest item used), so the browser can drop it
 *   at the same limit (components/ContentAge.tsx, ReviewList), including
 *   copies restored from history or kept in an open tab.
 *
 * Cache keys name the schema version, the API environment and base URL, the
 * resource and its parameters; never an access token.
 */
const SIX_DAYS = 6 * 24 * 3600 * 1000;
/**
 * The age limit. QF_CONTENT_MAX_AGE_MS can only SHORTEN it (used by the
 * end-to-end test to exercise expiry in seconds); it can never exceed 6 days.
 */
export const MAX_AGE_MS = Math.min(SIX_DAYS, Number(process.env.QF_CONTENT_MAX_AGE_MS) || SIX_DAYS);
export const REFRESH_AFTER_MS = Math.min(24 * 3600 * 1000, Math.floor(MAX_AGE_MS / 2));
/** Bump when the shape of cached values changes. */
const SCHEMA = 2;

const GLOBAL = Symbol.for("murajaah.contentCache");
type G = typeof globalThis & { [GLOBAL]?: ContentCache };
const cache = ((globalThis as G)[GLOBAL] ??= new ContentCache({
  refreshAfterMs: REFRESH_AFTER_MS,
  maxAgeMs: MAX_AGE_MS,
  maxEntries: 500,
  sweepEveryMs: Math.min(15 * 60 * 1000, Math.floor(MAX_AGE_MS / 4)),
}));

function keyFor(resource: string, params: Array<string | number>): string {
  const c = qf.qf().config;
  return `v${SCHEMA}|${c.mode}|${c.contentBase}|${resource}|${params.join(",")}`;
}

// --- Acquisition-time tracking -------------------------------------------
// Route handlers wrap their work in trackAcquisition (AsyncLocalStorage);
// server-component renders use a per-render scope (React cache).
const als = new AsyncLocalStorage<{ oldest: number }>();
const renderScope = perRender(() => ({ oldest: Number.POSITIVE_INFINITY }));

function track(fetchedAt: number) {
  const s = als.getStore();
  if (s) s.oldest = Math.min(s.oldest, fetchedAt);
  else {
    const r = renderScope();
    r.oldest = Math.min(r.oldest, fetchedAt);
  }
}

/** Oldest acquisition time of the content used so far in this render (ms epoch), or null. */
export function contentAcquiredAt(): number | null {
  const t = renderScope().oldest;
  return Number.isFinite(t) ? t : null;
}

/** Run `fn` and report the oldest acquisition time of the content it used. */
export async function trackAcquisition<T>(fn: () => Promise<T>): Promise<{ result: T; acquiredAt: number | null }> {
  const scope = { oldest: Number.POSITIVE_INFINITY };
  const result = await als.run(scope, fn);
  return { result, acquiredAt: Number.isFinite(scope.oldest) ? scope.oldest : null };
}

async function content<T>(key: string, load: () => Promise<T>): Promise<T> {
  const { value, fetchedAt } = await cache.getEntry(key, load);
  track(fetchedAt);
  return value;
}

export const getChapters = () => content(keyFor("chapters", []), () => qf.getChapters());
export const getVerseBlock = (chapter: number, block: number) => content(keyFor("verse-block", [chapter, block]), () => qf.getVerseBlock(chapter, block));
export const getAudioBlock = (chapter: number, block: number) => content(keyFor("audio-block", [chapter, block]), () => qf.getAudioBlock(chapter, block));
export const getChapterTranslation = (chapter: number) => content(keyFor("translation", [chapter]), () => qf.getChapterTranslation(chapter));
export const getTafsirResources = () => content(keyFor("tafsir-resources", []), () => qf.getTafsirResources());
export const getTafsir = (resourceId: number, key: string) => content(keyFor("tafsir", [resourceId, key]), () => qf.getTafsir(resourceId, key));

export function getVerses(chapter: number, from: number, to: number): Promise<Verse[]> {
  return qf.versesFrom(getVerseBlock, chapter, from, to);
}

export async function getVerse(chapter: number, verse: number): Promise<Verse | null> {
  return (await getVerses(chapter, verse, verse))[0] ?? null;
}

/**
 * Best look-alike for every āyah of a surah, computed from the cached text and
 * memoized with the same age limit (it holds only verse keys).
 */
export async function similarInSurah(chapter: number, verses: number): Promise<Record<string, Suggestion | undefined>> {
  // Derived (verse keys only): not tracked as content, but it expires with the same limit.
  return cache.get(keyFor("similar", [chapter]), async () => {
    const all = await getVerses(chapter, 1, verses);
    return Object.fromEntries(all.map((v) => [v.key, suggestSimilar(v, all, { limit: 1 })[0]]));
  });
}

export function cacheStats() {
  return cache.stats;
}
