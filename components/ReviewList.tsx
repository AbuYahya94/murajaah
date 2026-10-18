"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { isPair, markRevised, ordered, remove, today, versesOf } from "@/lib/review/queue";
import { updatePrefs, updateQueue, useNotes, usePrefs, useQueue, useStorageHealthy } from "@/lib/review/store";
import type { Verse } from "@/lib/types";
import { useHydrated } from "./hooks";
import { Icon } from "./Icon";
import { Rehearse } from "./Rehearse";

type Loaded = { key: string; chapter?: string; verse?: Verse; translation?: string | null; error?: string; acquiredAt?: number | null };
type Failure = { request: string; message: string };

export function ReviewList() {
  const queue = useQueue();
  const healthy = useStorageHealthy();
  const { conceal } = usePrefs();
  const items = useMemo(() => ordered(queue), [queue]);
  const [byKey, setByKey] = useState<Record<string, Loaded>>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const hydrated = useHydrated();
  const notes = useNotes();
  // Which āyāt are fully revealed, per item ("itemKey|verseKey"): a pair's note appears once both are.
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const onRevealed = useCallback((id: string, all: boolean) => setRevealed((r) => (r[id] === all ? r : { ...r, [id]: all })), []);
  const [maxAgeMs, setMaxAgeMs] = useState<number | null>(null);

  // Browser-side age limit: drop any āyah whose content reached the limit, so
  // it is fetched again (or, if the API is down, shown as unavailable).
  useEffect(() => {
    if (!maxAgeMs) return;
    const sweep = () =>
      setByKey((s) => {
        const now = Date.now();
        const keep = Object.fromEntries(Object.entries(s).filter(([, v]) => !v.acquiredAt || now - v.acquiredAt < maxAgeMs));
        return Object.keys(keep).length === Object.keys(s).length ? s : keep;
      });
    const next = Math.min(...Object.values(byKey).map((v) => (v.acquiredAt ? v.acquiredAt + maxAgeMs : Infinity)));
    const timer = window.setTimeout(sweep, Number.isFinite(next) ? Math.max(0, next - Date.now()) + 50 : 60_000);
    window.addEventListener("pageshow", sweep);
    document.addEventListener("visibilitychange", sweep);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", sweep);
      document.removeEventListener("visibilitychange", sweep);
    };
  }, [byKey, maxAgeMs]);

  // Fetch only āyāt not already loaded: one batched request per change.
  const missingKey = [...new Set(items.flatMap((i) => versesOf(i.key)))]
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
    fetch(`/api/verses?keys=${missingKey}`, { signal: ctrl.signal, cache: "no-store" })
      .then(async (r) => {
        const body = (await r.json()) as { verses?: Loaded[]; error?: string; maxAgeMs?: number };
        if (!r.ok || !body.verses) throw new Error(body.error ?? "Request failed");
        if (body.maxAgeMs) setMaxAgeMs(body.maxAgeMs);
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
        <p className="muted">Save an āyah with the bookmark beside it, or save a confusion pair from any comparison.</p>
        <Link prefetch={false} className="btn btn-primary" href="/compare/2:48/2:123">
          Try a comparison
        </Link>
      </div>
    );
  }

  const day = today();
  return (
    <>
      <div className="toolbar">
        <button type="button" role="switch" aria-checked={conceal} className="switch" onClick={() => updatePrefs({ conceal: !conceal })}>
          <span className="switch-track" aria-hidden="true">
            <span className="switch-thumb" />
          </span>
          Hide text until I reveal it
        </button>
        <span className="muted" style={{ fontSize: "0.875rem" }}>
          {items.length} {items.length === 1 ? "item" : "items"}
        </span>
      </div>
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
      <ol className="review-list" aria-busy={loading}>
        {items.map((item) => {
          const keys = versesOf(item.key);
          const pair = isPair(item.key);
          const revisedToday = item.revised === day;
          const first = byKey[keys[0]!];
          const title = pair ? `${keys[0]} and ${keys[1]}` : item.key;
          return (
            <li key={item.key} className="review-item">
              <div className="verse-bar">
                <span className="review-title">
                  {pair ? <span className="tag tag-moved">Pair</span> : null}
                  <strong>{title}</strong>
                  <span className="muted">
                    {first?.chapter ? ` · ${first.chapter}` : ""}
                    {item.revised ? ` · revised ${friendly(item.revised, day)}` : ` · added ${friendly(item.added, day)}`}
                  </span>
                </span>
                <span className="spacer" />
                <button type="button" className="icon-btn" aria-label={`Remove ${title} from the list`} title="Remove" onClick={() => updateQueue((q) => remove(q, item.key))}>
                  <Icon name="close" />
                </button>
              </div>
              {keys.map((k) => {
                const loaded = byKey[k];
                if (loaded?.verse)
                  return (
                    <RehearseItem key={k} id={`${item.key}|${k}`} verse={loaded.verse} translation={loaded.translation} conceal={conceal} label={pair ? k : undefined} onRevealed={onRevealed} />
                  );
                if (loaded?.error) return <p key={k} className="muted">{k} is not available in this environment.</p>;
                return <div key={k} className="skeleton" style={{ minHeight: "5rem", margin: "0.5rem 0" }} aria-hidden="true" />;
              })}
              {pair && notes[item.key] && keys.every((k) => revealed[`${item.key}|${k}`]) ? (
                <p className="review-note">
                  <span className="review-note-label">Your note</span>
                  {notes[item.key]!.text}
                </p>
              ) : null}
              <div className="chips" style={{ marginTop: "0.5rem" }}>
                <button type="button" className={`btn btn-sm${revisedToday ? " btn-quiet" : ""}`} aria-pressed={revisedToday} onClick={() => updateQueue((q) => markRevised(q, item.key, day))} disabled={revisedToday}>
                  <Icon name="check" />
                  {revisedToday ? "Revised today" : "Mark revised"}
                </button>
                <Link className="btn btn-sm btn-quiet" prefetch={false} href={pair ? `/compare/${keys[0]}/${keys[1]}` : `/compare/${item.key}`}>
                  <Icon name="compare" /> {pair ? "Open comparison" : "Compare"}
                </Link>
                {!pair ? (
                  <Link className="btn btn-sm btn-quiet" prefetch={false} href={readHref(item.key)}>
                    In context
                  </Link>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function readHref(key: string): string {
  const [c, v] = key.split(":").map(Number);
  const page = Math.floor((v! - 1) / 50) + 1;
  return `/surah/${c}${page > 1 ? `/${page}` : ""}#v${v}`;
}

function friendly(date: string, day: string): string {
  if (date === day) return "today";
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString("en", { day: "numeric", month: "short" });
}

function RehearseItem({
  id,
  onRevealed,
  ...rest
}: {
  id: string;
  verse: Verse;
  translation?: string | null;
  conceal: boolean;
  label?: string;
  onRevealed: (id: string, all: boolean) => void;
}) {
  const report = useCallback((all: boolean) => onRevealed(id, all), [id, onRevealed]);
  return <Rehearse {...rest} onRevealed={report} />;
}
