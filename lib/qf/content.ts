import { QfClient } from "./client.ts";
import { audioUrl } from "./config.ts";
import type { RawAudioFilesResponse, RawChaptersResponse, RawTafsirResourcesResponse, RawTafsirResponse, RawTranslationsResponse, RawVerse, RawVersesResponse } from "./types.ts";
import type { Chapter, ChapterTranslation, Tafsir, TafsirResource, Verse } from "../types.ts";

/**
 * Single-request content functions. They do not cache; lib/cached.ts wraps
 * them in the Next data cache. One day: Quran Foundation's Developer Terms
 * forbid caching content longer than a week, so every layer stays well inside.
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
  shared ??= new QfClient({ sharedCooldown: cooldownProvider });
  return shared;
}

/** Set by lib/cached.ts so the client can share its cooldown (KV on Workers) without importing server-only modules here. */
let cooldownProvider: () => import("./client.ts").SharedCooldown | null = () => null;
export function setCooldownProvider(fn: typeof cooldownProvider) {
  cooldownProvider = fn;
}

export async function getChapters(client = qf()): Promise<Chapter[]> {
  const res = await client.get<RawChaptersResponse>("/chapters", { language: "en" });
  return res.chapters.map((c) => ({
    id: c.id,
    name: c.name_simple,
    nameComplex: c.name_complex,
    nameArabic: c.name_arabic,
    meaning: c.translated_name.name,
    verses: c.verses_count,
    place: c.revelation_place === "madinah" ? "Madinah" : "Makkah",
    bismillahPre: c.bismillah_pre,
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
  const res = await client.get<RawVersesResponse>(`/verses/by_chapter/${chapter}`, { ...VERSE_FIELDS, per_page: VERSE_BLOCK, page: block });
  return res.verses.map(toVerse);
}

/** Block numbers covering verses `from..to`. */
export function blocksFor(from: number, to: number): number[] {
  const first = blockOf(from);
  return Array.from({ length: blockOf(to) - first + 1 }, (_, i) => first + i);
}

/**
 * Verses `from..to` (inclusive) of a chapter, built from aligned blocks so
 * different ranges share cache entries. `block` is the (cached) block fetcher.
 */
export async function versesFrom(
  block: (chapter: number, n: number) => Promise<Verse[]>,
  chapter: number,
  from: number,
  to: number,
): Promise<Verse[]> {
  const blocks = await Promise.all(blocksFor(from, to).map((n) => block(chapter, n)));
  return blocks.flat().filter((v) => v.n >= from && v.n <= to);
}

export function getVerses(chapter: number, from: number, to: number, client = qf()): Promise<Verse[]> {
  return versesFrom((c, n) => getVerseBlock(c, n, client), chapter, from, to);
}

/**
 * Per-āyah audio URLs for one aligned block of 50 āyāt (same alignment as the
 * verse blocks), so a page or a single āyah costs one small cached request.
 */
export async function getAudioBlock(chapter: number, block: number, reciter = RECITATION_ID, client = qf()): Promise<Record<string, string>> {
  const res = await client.get<RawAudioFilesResponse>(`/recitations/${reciter}/by_chapter/${chapter}`, { per_page: VERSE_BLOCK, page: block });
  const out: Record<string, string> = {};
  for (const f of res.audio_files) out[f.verse_key] = audioUrl(f.url);
  return out;
}

export function blockOf(verse: number): number {
  return Math.floor((verse - 1) / VERSE_BLOCK) + 1;
}

export async function getChapterTranslation(chapter: number, id = TRANSLATION_ID, client = qf()): Promise<ChapterTranslation> {
  const res = await client.get<RawTranslationsResponse>(`/quran/translations/${id}`, { chapter_number: chapter });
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

/**
 * Tafsirs offered in the comparison: one English (default) and Arabic ones.
 * Only those the API lists are shown.
 */
export const TAFSIR_CHOICES = [169, 91, 16, 14] as const; // Ibn Kathir (Abridged, EN), al-Sa'di, al-Muyassar, Ibn Kathir (AR)
export const DEFAULT_TAFSIR = 169;

export async function getTafsirResources(client = qf()): Promise<TafsirResource[]> {
  const res = await client.get<RawTafsirResourcesResponse>("/resources/tafsirs");
  return res.tafsirs.map((t) => ({ id: t.id, name: t.translated_name?.name || t.name, author: t.author_name, language: t.language_name }));
}

export async function getTafsir(resourceId: number, key: string, client = qf()): Promise<Tafsir> {
  const res = await client.get<RawTafsirResponse>(`/tafsirs/${resourceId}/by_ayah/${key}`);
  const t = res.tafsir;
  return { resourceId: t.resource_id, name: t.translated_name?.name || t.resource_name, covers: Object.keys(t.verses ?? {}), html: t.text ?? "" };
}
