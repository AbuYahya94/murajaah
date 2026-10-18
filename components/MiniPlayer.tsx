"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cancel, cycleRepeat, stop, toggle, useAudio } from "./audio";
import { Icon } from "./Icon";

const RECITER = "Mishari Rashid al-‘Afasy";

/** Visible whenever an āyah is loaded: what is playing, play/pause, repeat, close. Pauses on navigation. */
export function MiniPlayer() {
  const a = useAudio();
  const path = usePathname();
  const first = useRef(path);
  useEffect(() => {
    if (path !== first.current) {
      first.current = path;
      cancel(); // abort any pending lookup and pause
    }
  }, [path]);
  if (!a.key) return null;
  const playing = a.status === "playing" || a.status === "loading";
  // The label is the player's own key, which only ever names the loaded or loading āyah.
  return (
    <div className="mini-player" role="region" aria-label="Audio player">
      <button type="button" className="icon-btn" onClick={() => toggle(a.key!)} aria-label={`${playing ? "Pause" : "Play"} ${a.key}`}>
        <Icon name={playing ? "pause" : "play"} />
      </button>
      <span className="mini-text">
        <strong>{a.key}</strong>
        <span className="muted">
          {a.status === "error" ? "Could not load audio" : RECITER}
          {a.repeat > 1 ? ` · ${Math.min(a.done + 1, a.repeat)} of ${a.repeat}` : ""}
        </span>
      </span>
      <button type="button" className="btn btn-quiet btn-sm" onClick={cycleRepeat} aria-label={`Repeat ${a.repeat}×, change`}>
        <Icon name="repeat" /> {a.repeat}×
      </button>
      <button type="button" className="icon-btn" onClick={stop} aria-label="Close player">
        <Icon name="close" />
      </button>
    </div>
  );
}
