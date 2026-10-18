import { NextResponse, type NextRequest } from "next/server";
import { resolveKey, servedChapters } from "@/lib/data";

/** Form target for the āyah picker; works without client JavaScript. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const a = await resolveKey(q.get("a") ?? "");
  if (!a) return NextResponse.redirect(new URL("/", req.url), 303);
  const chapters = await servedChapters();
  const chapter = chapters.find((c) => c.id === Number(q.get("chapter"))) ?? a.chapter;
  const verse = Math.min(chapter.verses, Math.max(1, Math.trunc(Number(q.get("verse")) || 1)));
  const b = `${chapter.id}:${verse}`;
  const target = b === a.key ? `/compare/${a.key}` : `/compare/${a.key}/${b}`;
  return NextResponse.redirect(new URL(target, req.url), 303);
}
