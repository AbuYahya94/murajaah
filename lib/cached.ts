import "server-only";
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
 * - pages that show content are rendered per request (no stored HTML), and
 *   the only HTTP-cacheable content responses allow at most 1 hour.
 * So no content shown to a user is older than 6 days + 1 hour.
 *
 * Cache keys name the schema version, the API environment and base URL, the
 * resource and its parameters; never an access token.
 */
export const REFRESH_AFTER_MS = 24 * 3600 * 1000;
export const MAX_AGE_MS = 6 * 24 * 3600 * 1000;
/** Bump when the shape of cached values changes. */
const SCHEMA = 2;

const GLOBAL = Symbol.for("murajaah.contentCache");
type G = typeof globalThis & { [GLOBAL]?: ContentCache };
const cache = ((globalThis as G)[GLOBAL] ??= new ContentCache({ refreshAfterMs: REFRESH_AFTER_MS, maxAgeMs: MAX_AGE_MS, maxEntries: 500, sweepEveryMs: 15 * 60 * 1000 }));

function keyFor(resource: string, params: Array<string | number>): string {
  const c = qf.qf().config;
  return `v${SCHEMA}|${c.mode}|${c.contentBase}|${resource}|${params.join(",")}`;
}

export const getChapters = () => cache.get(keyFor("chapters", []), () => qf.getChapters());
export const getVerseBlock = (chapter: number, block: number) => cache.get(keyFor("verse-block", [chapter, block]), () => qf.getVerseBlock(chapter, block));
export const getAudioBlock = (chapter: number, block: number) => cache.get(keyFor("audio-block", [chapter, block]), () => qf.getAudioBlock(chapter, block));
export const getChapterTranslation = (chapter: number) => cache.get(keyFor("translation", [chapter]), () => qf.getChapterTranslation(chapter));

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
export function similarInSurah(chapter: number, verses: number): Promise<Record<string, Suggestion | undefined>> {
  return cache.get(keyFor("similar", [chapter]), async () => {
    const all = await getVerses(chapter, 1, verses);
    return Object.fromEntries(all.map((v) => [v.key, suggestSimilar(v, all, { limit: 1 })[0]]));
  });
}

export function cacheStats() {
  return cache.stats;
}
