import "server-only";
import { unstable_cache } from "next/cache";
import * as qf from "./qf/content";
import type { Verse } from "./types";

/**
 * The app's only route to content.
 *
 * - Each upstream request is cached in the Next data cache, keyed by route and
 *   parameters (never by access token), for one day.
 * - Concurrent misses for the same key share one in-flight request, so a
 *   burst of readers (or one page asking for three āyāt of the same block)
 *   costs one upstream call, not one per caller.
 *
 * Everything else composes these, so the reader, comparisons and the review
 * list share entries: a block fetched for one screen is free for the next.
 */
const opts = { revalidate: qf.REVALIDATE_SECONDS, tags: ["qf-content"] };

const inflight = new Map<string, Promise<unknown>>();
function shared<A extends unknown[], R>(name: string, fn: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  // unstable_cache folds cb.toString() into its key, and the same source is
  // minified differently in page and route-handler bundles, so those would
  // never share entries. A stable toString makes the key route + params only.
  const cb = Object.assign((...args: A) => fn(...args), { toString: () => `qf:${name}` });
  const cached = unstable_cache(cb, ["qf", name, "v1"], opts);
  return (...args: A) => {
    const key = `${name}:${JSON.stringify(args)}`;
    let p = inflight.get(key) as Promise<R> | undefined;
    if (!p) {
      p = cached(...args).finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    return p;
  };
}

export const getChapters = shared("chapters", () => qf.getChapters());
export const getVerseBlock = shared("verse-block", (chapter: number, block: number) => qf.getVerseBlock(chapter, block));
export const getAudioBlock = shared("audio-block", (chapter: number, block: number) => qf.getAudioBlock(chapter, block));
export const getChapterTranslation = shared("translation", (chapter: number) => qf.getChapterTranslation(chapter));

export function getVerses(chapter: number, from: number, to: number): Promise<Verse[]> {
  return qf.versesFrom(getVerseBlock, chapter, from, to);
}

export async function getVerse(chapter: number, verse: number): Promise<Verse | null> {
  return (await getVerses(chapter, verse, verse))[0] ?? null;
}
