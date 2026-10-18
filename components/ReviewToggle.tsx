"use client";

import { add, has, pairKey, remove, today } from "@/lib/review/queue";
import { updateQueue, useQueue } from "@/lib/review/store";
import { Icon } from "./Icon";

/** Adds or removes one āyah from the local "review again" list. */
export function ReviewToggle({ verseKey }: { verseKey: string }) {
  const queue = useQueue();
  const saved = has(queue, verseKey);
  const label = saved ? `Remove ${verseKey} from review again` : `Review ${verseKey} again`;
  return (
    <button
      type="button"
      className={`icon-btn${saved ? " is-active" : ""}`}
      aria-pressed={saved}
      aria-label={label}
      title={label}
      onClick={() => updateQueue((q) => (saved ? remove(q, verseKey) : add(q, verseKey, today())))}
    >
      <Icon name={saved ? "bookmarkFilled" : "bookmark"} />
    </button>
  );
}

/** Saves a comparison as a confusion pair to rehearse later. */
export function PairToggle({ a, b }: { a: string; b: string }) {
  const queue = useQueue();
  const key = pairKey(a, b);
  const saved = has(queue, key);
  return (
    <button
      type="button"
      className={`btn ${saved ? "btn-quiet" : "btn-primary"}`}
      aria-pressed={saved}
      onClick={() => updateQueue((q) => (saved ? remove(q, key) : add(q, key, today())))}
    >
      <Icon name={saved ? "bookmarkFilled" : "bookmark"} />
      {saved ? "Pair saved for review" : "Save this pair to review"}
    </button>
  );
}
