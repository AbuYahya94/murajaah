import "server-only";
import { unstable_cache } from "next/cache";
import * as qf from "./qf/content";
import type { Verse } from "./types";

/**
 * The app's only route to content. Each upstream request is cached in the
 * Next data cache, keyed by route and parameters (never by access token), for
 * one day. Everything else composes these, so the reader, comparisons and the
 * review list share entries: a verse fetched for one screen is free for the next.
 */
const opts = { revalidate: qf.REVALIDATE_SECONDS, tags: ["qf-content"] };

export const getChapters = unstable_cache(() => qf.getChapters(), ["qf", "chapters", "v1"], opts);
export const getVerseBlock = unstable_cache((chapter: number, block: number) => qf.getVerseBlock(chapter, block), ["qf", "verse-block", "v1"], opts);
export const getAudioBlock = unstable_cache((chapter: number, block: number) => qf.getAudioBlock(chapter, block), ["qf", "audio-block", "v1"], opts);
export const getChapterTranslation = unstable_cache((chapter: number) => qf.getChapterTranslation(chapter), ["qf", "translation", "v1"], opts);

export function getVerses(chapter: number, from: number, to: number): Promise<Verse[]> {
  return qf.versesFrom(getVerseBlock, chapter, from, to);
}

export async function getVerse(chapter: number, verse: number): Promise<Verse | null> {
  return (await getVerses(chapter, verse, verse))[0] ?? null;
}
