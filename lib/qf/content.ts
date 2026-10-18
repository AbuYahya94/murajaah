import { QfClient } from "./client.ts";
import { audioUrl } from "./config.ts";
import type { RawAudioFilesResponse, RawChaptersResponse, RawTranslationsResponse, RawVerse, RawVerseResponse, RawVersesResponse } from "./types.ts";
import type { Chapter, ChapterTranslation, Verse } from "../types.ts";

/**
 * One day. Quran Foundation's Developer Terms forbid caching content longer
 * than a week, so every cache layer (Next data cache, CDN, browser) stays
 * well inside that.
 */
export const REVALIDATE_SECONDS = 86_400;
/** Verses are fetched in aligned blocks of 50 so pages and comparisons share cache entries. */
export const VERSE_BLOCK = 50;
/** Saheeh International (English). */
export const TRANSLATION_ID = 20;
/** Mishari Rashid al-ʿAfasy, per-āyah files. */
export const RECITATION_ID = 7;

let shared: QfClient | null = null;
export function qf(): QfClient {
  shared ??= new QfClient();
  return shared;
}

const cache = { revalidate: REVALIDATE_SECONDS };

export async function getChapters(client = qf()): Promise<Chapter[]> {
  const res = await client.get<RawChaptersResponse>("/chapters", { language: "en" }, cache);
  return res.chapters.map((c) => ({
    id: c.id,
    name: c.name_simple,
    nameComplex: c.name_complex,
    nameArabic: c.name_arabic,
    meaning: c.translated_name.name,
    verses: c.verses_count,
    place: c.revelation_place === "madinah" ? "Madinah" : "Makkah",
  }));
}

/** Keep only what the UI renders: word position + the API's own QPC Hafs text. */
export function toVerse(v: RawVerse): Verse {
  const words = v.words ?? [];
  return {
    key: v.verse_key,
    n: v.verse_number,
    chapter: Number(v.verse_key.split(":")[0]),
    page: v.page_number,
    words: words.filter((w) => w.char_type_name === "word").map((w) => ({ p: w.position, t: w.text_qpc_hafs ?? "" })),
    end: words.find((w) => w.char_type_name === "end")?.text_qpc_hafs ?? "",
  };
}

const VERSE_FIELDS = { words: true, word_fields: "text_qpc_hafs", fields: "text_qpc_hafs" } as const;

export async function getVerseBlock(chapter: number, block: number, client = qf()): Promise<Verse[]> {
  const res = await client.get<RawVersesResponse>(`/verses/by_chapter/${chapter}`, { ...VERSE_FIELDS, per_page: VERSE_BLOCK, page: block }, cache);
  return res.verses.map(toVerse);
}

/** Verses `from..to` (inclusive) of a chapter, fetched as 1+ aligned, cacheable blocks. */
export async function getVerses(chapter: number, from: number, to: number, client = qf()): Promise<Verse[]> {
  const first = Math.floor((from - 1) / VERSE_BLOCK) + 1;
  const last = Math.floor((to - 1) / VERSE_BLOCK) + 1;
  const blocks = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => getVerseBlock(chapter, first + i, client)));
  return blocks.flat().filter((v) => v.n >= from && v.n <= to);
}

/** One verse. Served from its chapter block so it shares the reader's cache entry. */
export async function getVerse(chapter: number, verse: number, client = qf()): Promise<Verse | null> {
  const [v] = await getVerses(chapter, verse, verse, client);
  return v ?? null;
}

/** Direct by-key lookup (used by the baseline measurement; the app prefers getVerse). */
export async function getVerseByKey(key: string, client = qf()): Promise<Verse> {
  const res = await client.get<RawVerseResponse>(`/verses/by_key/${key}`, VERSE_FIELDS, cache);
  return toVerse(res.verse);
}

/** Per-āyah audio file URLs for one reciter and chapter. */
export async function getChapterAudio(chapter: number, reciter = RECITATION_ID, client = qf()): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (let page = 1; page <= 20; page++) {
    const res = await client.get<RawAudioFilesResponse>(`/recitations/${reciter}/by_chapter/${chapter}`, { per_page: VERSE_BLOCK, page }, cache);
    for (const f of res.audio_files) out[f.verse_key] = audioUrl(f.url);
    if (!res.pagination?.next_page) break;
  }
  return out;
}

export async function getChapterTranslation(chapter: number, id = TRANSLATION_ID, client = qf()): Promise<ChapterTranslation> {
  const res = await client.get<RawTranslationsResponse>(`/quran/translations/${id}`, { chapter_number: chapter }, cache);
  return { id, name: res.meta?.translation_name ?? "", author: res.meta?.author_name ?? "", texts: res.translations.map((t) => plainText(t.text)) };
}

/** Translation text arrives as HTML with footnote markers; keep plain text only. */
export function plainText(html: string): string {
  return html
    .replace(/<sup\b[^>]*>.*?<\/sup>/gis, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
