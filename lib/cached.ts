import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { cache as perRender } from "react";
import { cfContext } from "./cf";
import { ContentCache } from "./content-cache";
import { KvContentCache, KvCooldown } from "./kv-cache";
import { suggestAll, type Suggestion } from "./compare/compare";
import * as qf from "./qf/content";
import type { Verse } from "./types";

/**
 * The app's only route to content: single-request API functions behind an
 * age-limited cache. On Cloudflare Workers that cache is Workers KV
 * (lib/kv-cache.ts: same guarantees, KV TTL instead of a sweep timer); in a
 * plain Node process it is the in-memory ContentCache.
 *
 * Retention (QF Developer Terms: no caching beyond one week):
 * - refreshed in the background after 1 day;
 * - hard limit 6 days: older items are purged and never served; if the API
 *   cannot be reached by then, pages fail with a friendly error;
 * - expired items are deleted even when nobody reads them: by the KV TTL on
 *   Workers, by a 15-minute sweep in Node;
 * - in Node the cache lives only in process memory (a restart wipes it); on
 *   Workers it lives in KV, which deletes each entry at the age limit;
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
export function maxAgeMs(): number {
  return Math.min(SIX_DAYS, Number(process.env.QF_CONTENT_MAX_AGE_MS) || SIX_DAYS);
}
export function refreshAfterMs(): number {
  return Math.min(24 * 3600 * 1000, Math.floor(maxAgeMs() / 2));
}
/** Bump when the shape of cached values changes. */
const SCHEMA = 2;

interface CacheLike {
  get<T>(key: string, load: () => Promise<T>): Promise<T>;
  getEntry<T>(key: string, load: () => Promise<T>): Promise<{ value: T; fetchedAt: number }>;
}

const GLOBAL = Symbol.for("murajaah.contentCache");
const INFLIGHT = Symbol.for("murajaah.kvInflight");
type G = typeof globalThis & { [GLOBAL]?: ContentCache; [INFLIGHT]?: Map<string, Promise<unknown>> };

/** The cache for this request: KV on Workers, otherwise one in-memory cache per process (created lazily, so no timer runs at module load). */
function cache(): CacheLike {
  const cf = cfContext();
  if (cf?.env.CONTENT_CACHE) {
    return new KvContentCache({
      kv: cf.env.CONTENT_CACHE,
      refreshAfterMs: refreshAfterMs(),
      maxAgeMs: maxAgeMs(),
      waitUntil: (p) => cf.ctx.waitUntil(p),
      inflight: ((globalThis as G)[INFLIGHT] ??= new Map()), // single-flight per isolate
    });
  }
  return ((globalThis as G)[GLOBAL] ??= new ContentCache({
    refreshAfterMs: refreshAfterMs(),
    maxAgeMs: maxAgeMs(),
    maxEntries: 500,
    sweepEveryMs: Math.min(15 * 60 * 1000, Math.floor(maxAgeMs() / 4)),
  }));
}

/** On Workers, the QF throttling cooldown is shared by all isolates through KV. */
qf.setCooldownProvider(() => {
  const kv = cfContext()?.env.CONTENT_CACHE;
  return kv ? new KvCooldown(kv) : null;
});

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
  const { value, fetchedAt } = await cache().getEntry(key, load);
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
  return cache().get(keyFor("similar", [chapter]), async () => {
    const all = await getVerses(chapter, 1, verses);
    const best = suggestAll(all, { limit: 1 });
    return Object.fromEntries(all.map((v) => [v.key, best[v.key]?.[0]]));
  });
}


