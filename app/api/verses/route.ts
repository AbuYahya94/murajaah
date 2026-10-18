import { NextResponse, type NextRequest } from "next/server";
import { resolveKey } from "@/lib/data";
import { QfError } from "@/lib/qf/client";
import { verseBundle } from "@/lib/verses";

const MAX_KEYS = 30;

/**
 * GET /api/verses?keys=2:48,2:123
 * Compact verse data for the review list. Served from the same cached chapter
 * blocks as the reader; responses are cacheable by browsers and CDNs for less
 * than the 7-day limit in QF's Developer Terms.
 */
export async function GET(req: NextRequest) {
  const raw = (req.nextUrl.searchParams.get("keys") ?? "").split(",").filter(Boolean);
  if (raw.length === 0 || raw.length > MAX_KEYS) {
    return NextResponse.json({ error: `Pass 1 to ${MAX_KEYS} verse keys, e.g. ?keys=2:48,2:123` }, { status: 400 });
  }
  try {
    const resolved = await Promise.all(raw.map((k) => resolveKey(k)));
    const verses = await Promise.all(
      resolved.map(async (r, i) => {
        if (!r) return { key: raw[i], error: "not-available" as const };
        const b = await verseBundle(r.chapter, r.verse, { audio: false });
        return b ? { key: r.key, chapter: r.chapter.name, verse: b.verse, translation: b.translation ?? null } : { key: r.key, error: "not-found" as const };
      }),
    );
    return NextResponse.json(
      { verses },
      { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400" } },
    );
  } catch (err) {
    const status = err instanceof QfError && err.status === 429 ? 503 : 502;
    return NextResponse.json({ error: "The Quran API could not be reached. Please try again shortly." }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
