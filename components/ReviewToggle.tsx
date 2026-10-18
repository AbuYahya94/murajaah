"use client";

import { add, has, remove, today } from "@/lib/review/queue";
import { updateQueue, useQueue } from "@/lib/review/store";
import { Icon } from "./Icon";

/** Adds or removes one āyah from the local "review again" list. */
export function ReviewToggle({ verseKey, partner, variant = "icon" }: { verseKey: string; partner?: string; variant?: "icon" | "button" }) {
  const queue = useQueue();
  const saved = has(queue, verseKey);
  const toggle = () => updateQueue((q) => (saved ? remove(q, verseKey) : add(q, verseKey, today(), partner)));
  const label = saved ? `Remove ${verseKey} from review again` : `Review ${verseKey} again`;
  if (variant === "button") {
    return (
      <button type="button" className="btn" aria-pressed={saved} onClick={toggle}>
        <Icon name={saved ? "bookmarkFilled" : "bookmark"} />
        {saved ? "In review list" : "Review again"}
      </button>
    );
  }
  return (
    <button type="button" className="icon-btn" aria-pressed={saved} aria-label={label} title={label} onClick={toggle}>
      <Icon name={saved ? "bookmarkFilled" : "bookmark"} />
    </button>
  );
}
