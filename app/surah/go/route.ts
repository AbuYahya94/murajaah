import { NextResponse, type NextRequest } from "next/server";
import { servedChapters } from "@/lib/data";
import { VERSE_BLOCK } from "@/lib/qf/content";

/** "Go to āyah" form target; works without client JavaScript. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const chapters = await servedChapters();
  const chapter = chapters.find((c) => c.id === Number(q.get("chapter")));
  if (!chapter) return NextResponse.redirect(new URL("/", req.url), 303);
  const verse = Math.min(chapter.verses, Math.max(1, Math.trunc(Number(q.get("verse")) || 1)));
  const page = Math.floor((verse - 1) / VERSE_BLOCK) + 1;
  const path = `/surah/${chapter.id}${page > 1 ? `/${page}` : ""}#v${verse}`;
  return NextResponse.redirect(new URL(path, req.url), 303);
}
