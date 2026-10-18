"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { markRevised, ordered, remove, today } from "@/lib/review/queue";
import { updateQueue, useQueue, useStorageHealthy } from "@/lib/review/store";
import type { Verse } from "@/lib/types";
import { Ayah } from "./Ayah";
import { useHydrated } from "./hooks";
import { Icon } from "./Icon";

type Loaded = { key: string; chapter?: string; verse?: Verse; translation?: string | null; error?: string };
type Failure = { request: string; message: string };

export function ReviewList() {
  const queue = useQueue();
  const healthy = useStorageHealthy();
  const items = useMemo(() => ordered(queue), [queue]);
  const [byKey, setByKey] = useState<Record<string, Loaded>>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const hydrated = useHydrated();

  // Fetch only keys not already loaded: one batched request per change.
  const missingKey = items
    .map((i) => i.key)
    .filter((k) => !byKey[k])
    .slice(0, 30)
    .join(",");
  const request = missingKey ? `${missingKey}#${attempt}` : "";
  const error = failure && failure.request === request ? failure.message : null;
  const loading = !!request && !error;
  useEffect(() => {
    if (!missingKey) return;
    const ctrl = new AbortController();
    const req = `${missingKey}#${attempt}`;
    fetch(`/api/verses?keys=${missingKey}`, { signal: ctrl.signal })
      .then(async (r) => {
        const body = (await r.json()) as { verses?: Loaded[]; error?: string };
        if (!r.ok || !body.verses) throw new Error(body.error ?? "Request failed");
        setByKey((s) => ({ ...s, ...Object.fromEntries(body.verses!.map((v) => [v.key, v])) }));
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        setFailure({ request: req, message: navigator.onLine ? e.message : "You are offline. The list is saved; the āyāt will load when you reconnect." });
      });
    return () => ctrl.abort();
  }, [missingKey, attempt]);

  if (!hydrated) return <div className="skeleton" aria-hidden="true" />;

  if (items.length === 0) {
    return (
      <div className="empty card">
        <Icon name="bookmark" />
        <p>
          <strong>Nothing to review yet.</strong>
        </p>
        <p className="muted">Use the bookmark beside any āyah, or “Review again” on a comparison, to add it here.</p>
        <Link prefetch={false} className="btn btn-primary" href="/surah/2">
          Open Al-Baqarah
        </Link>
      </div>
    );
  }

  const day = today();
  return (
    <>
      {!healthy && (
        <p className="notice notice-error" role="alert">
          This browser is not allowing local storage, so changes last only until you close the tab.
        </p>
      )}
      {error && (
        <div className="notice notice-error" role="alert" style={{ display: "flex", gap: "1rem", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <span>{error}</span>
          <button className="btn" type="button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}
      <ol className="verses" aria-busy={loading}>
        {items.map((item) => {
          const loaded = byKey[item.key];
          const [c, v] = item.key.split(":").map(Number);
          const page = Math.floor((v! - 1) / 50) + 1;
          const readHref = `/surah/${c}${page > 1 ? `/${page}` : ""}#v${v}`;
          const revisedToday = item.revised === day;
          return (
            <li key={item.key} className="verse">
              <div className="verse-bar">
                <Link className="verse-key" prefetch={false} href={readHref}>
                  {item.key}
                </Link>
                <span className="muted" style={{ fontSize: "0.9rem" }}>
                  {loaded?.chapter ?? ""}
                  {item.revised ? ` · revised ${friendly(item.revised, day)}` : ` · added ${friendly(item.added, day)}`}
                </span>
                <span className="spacer" />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${item.key} from the list`}
                  title="Remove"
                  onClick={() => updateQueue((q) => remove(q, item.key))}
                >
                  <Icon name="close" />
                </button>
              </div>
              {loaded?.verse ? (
                <Ayah verse={loaded.verse} />
              ) : loaded?.error ? (
                <p className="muted">This āyah is not available in this environment.</p>
              ) : (
                <div className="skeleton" style={{ minHeight: "5rem", margin: "0.5rem 0" }} aria-hidden="true" />
              )}
              {loaded?.translation ? (
                <div className="translation-block">
                  <p className="translation" lang="en" translate="no">
                    {loaded.translation}
                  </p>
                </div>
              ) : null}
              <div className="chips" style={{ marginTop: "0.75rem" }}>
                <button type="button" className="btn" aria-pressed={revisedToday} onClick={() => updateQueue((q) => markRevised(q, item.key, day))} disabled={revisedToday}>
                  <Icon name="check" />
                  {revisedToday ? "Revised today" : "Mark revised"}
                </button>
                {item.with ? (
                  <Link className="btn" prefetch={false} href={`/compare/${item.key}/${item.with}`}>
                    <Icon name="compare" /> Compare with {item.with}
                  </Link>
                ) : (
                  <Link className="btn" prefetch={false} href={`/compare/${item.key}`}>
                    <Icon name="compare" /> Compare
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function friendly(date: string, day: string): string {
  if (date === day) return "today";
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString("en", { day: "numeric", month: "short" });
}
