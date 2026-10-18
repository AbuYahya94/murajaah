import { NextResponse } from "next/server";
import { QfError } from "./qf/client";

/** A failure the review list can explain: how long to wait, when the API said so. */
export function apiError(err: unknown) {
  const wait = err instanceof QfError && err.retryAfterMs ? Math.ceil(err.retryAfterMs / 1000) : null;
  const message = wait ? `The Quran API asked us to wait about ${wait} seconds. Please try again then.` : "The Quran API could not be reached. Please try again shortly.";
  return NextResponse.json({ error: message }, { status: wait ? 503 : 502, headers: { "Cache-Control": "no-store", ...(wait ? { "Retry-After": String(wait) } : {}) } });
}
