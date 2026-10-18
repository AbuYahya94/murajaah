import "server-only";
import { getAudioBlock, getChapterTranslation, getVerse, getVerses } from "./cached";
import { blockOf } from "./qf/content";
import type { Chapter, Verse } from "./types";

export interface VerseBundle {
  verse: Verse;
  translation: string | undefined;
  audio: string | undefined;
}

/**
 * A verse plus its translation and audio URL. Every call goes through the
 * chapter-level cached fetches the reader already made, so opening a
 * comparison after reading costs no extra upstream requests.
 */
export async function verseBundle(chapter: Chapter, n: number, { audio: withAudio = true } = {}): Promise<VerseBundle | null> {
  const [verse, tr, audio] = await Promise.all([
    getVerse(chapter.id, n),
    getChapterTranslation(chapter.id).catch(() => null),
    withAudio ? getAudioBlock(chapter.id, blockOf(n)).catch(() => ({}) as Record<string, string>) : Promise.resolve({} as Record<string, string>),
  ]);
  if (!verse) return null;
  return { verse, translation: tr?.texts[n - 1], audio: audio[verse.key] };
}

export function wholeChapter(chapter: Chapter): Promise<Verse[]> {
  return getVerses(chapter.id, 1, chapter.verses);
}

/** One āyah's audio URL, from the cached audio block (looked up only when someone presses play). */
export async function audioFor(chapter: Chapter, n: number): Promise<string | null> {
  const block = await getAudioBlock(chapter.id, blockOf(n));
  return block[`${chapter.id}:${n}`] ?? null;
}
