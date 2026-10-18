"use client";

import { useEffect } from "react";

/**
 * Browser-side half of the content age limit. The server says when the
 * content on this page was acquired from the API; this component makes sure
 * the browser never keeps showing it past the limit, however the page got
 * here: an open tab, the Next.js router's history cache, or the browser's
 * back/forward cache. When the limit is reached it hides the content and
 * reloads; the server then serves fresh content or, if it cannot, an error.
 * Uses the device clock.
 */
export function ContentAge({ acquiredAt, maxAgeMs }: { acquiredAt: number | null; maxAgeMs: number }) {
  useEffect(() => {
    if (acquiredAt === null) return;
    const expiresAt = acquiredAt + maxAgeMs;
    let done = false;
    const check = () => {
      if (done || Date.now() < expiresAt) return;
      done = true;
      document.documentElement.dataset.contentExpired = "true";
      window.location.reload();
    };
    check();
    const timer = window.setTimeout(check, Math.max(0, expiresAt - Date.now()) + 50);
    const onShow = () => check();
    window.addEventListener("pageshow", onShow);
    window.addEventListener("popstate", onShow);
    window.addEventListener("focus", onShow);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("popstate", onShow);
      window.removeEventListener("focus", onShow);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [acquiredAt, maxAgeMs]);
  return <span hidden data-content-acquired-at={acquiredAt ?? ""} />;
}
