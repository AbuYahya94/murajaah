import { NextResponse, type NextRequest } from "next/server";
import { resolveKey } from "@/lib/data";
import { apiError } from "@/lib/api-error";
import { MAX_AGE_MS, trackAcquisition } from "@/lib/cached";
import { verseBundle } from "@/lib/verses";

const MAX_KEYS = 30;

/**
 * GET /api/verses?keys=2:48,2:123
 * Compact verse data for the review list. Served from the same cached chapter
 * blocks as the reader. Each verse carries `acquiredAt` (when its content was
 * fetched from QF) and the response carries `maxAgeMs`, so the review list
 * drops anything that reaches the limit. Not cacheable by browsers or CDNs.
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
        const { result: b, acquiredAt } = await trackAcquisition(() => verseBundle(r.chapter, r.verse, { audio: false }));
        return b ? { key: r.key, chapter: r.chapter.name, verse: b.verse, translation: b.translation ?? null, acquiredAt } : { key: r.key, error: "not-found" as const };
      }),
    );
    return NextResponse.json({ verses, maxAgeMs: MAX_AGE_MS }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiError(err);
  }
}
