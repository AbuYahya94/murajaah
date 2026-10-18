import "server-only";
import { notFound } from "next/navigation";
import { getChapters } from "./qf/content";
import { availableChapters, parseKey } from "./scope";
import type { Chapter } from "./types";

/** Chapters this deployment serves (see lib/scope.ts), with API metadata. */
export async function servedChapters(): Promise<Chapter[]> {
  const allowed = new Set(availableChapters());
  return (await getChapters()).filter((c) => allowed.has(c.id));
}

export async function chapterOr404(id: number): Promise<Chapter> {
  if (!Number.isInteger(id)) notFound();
  const c = (await servedChapters()).find((x) => x.id === id);
  if (!c) notFound();
  return c;
}

/** Validate a "c:v" key against served chapters and verse counts. */
export async function resolveKey(raw: string): Promise<{ chapter: Chapter; verse: number; key: string } | null> {
  const k = parseKey(decodeURIComponent(raw));
  if (!k) return null;
  const chapter = (await servedChapters()).find((c) => c.id === k.chapter);
  if (!chapter || k.verse > chapter.verses) return null;
  return { chapter, verse: k.verse, key: `${k.chapter}:${k.verse}` };
}
