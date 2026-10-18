import { NextResponse, type NextRequest } from "next/server";
import { resolveKey } from "@/lib/data";
import { audioFor } from "@/lib/verses";

/**
 * GET /api/audio?key=2:48 -> { key, url }
 * Called only when someone presses play on a screen that did not already
 * know the URL (the review list). Served from the cached audio block.
 */
export async function GET(req: NextRequest) {
  const r = await resolveKey(req.nextUrl.searchParams.get("key") ?? "");
  if (!r) return NextResponse.json({ error: "Unknown or unavailable āyah" }, { status: 404 });
  try {
    const url = await audioFor(r.chapter, r.verse);
    if (!url) return NextResponse.json({ error: "No recitation for this āyah" }, { status: 404 });
    return NextResponse.json({ key: r.key, url }, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=3600" } });
  } catch {
    return NextResponse.json({ error: "The Quran API could not be reached." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
