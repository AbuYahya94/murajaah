"use client";

import { toggle, useAudio } from "./audio";
import { Icon } from "./Icon";

/** Play/pause for one āyah through the shared player. `src` is optional: without it the URL is looked up on first press. */
export function PlayButton({ verseKey, src, reciter }: { verseKey: string; src?: string; reciter: string }) {
  const a = useAudio();
  const mine = a.key === verseKey;
  const playing = mine && (a.status === "playing" || a.status === "loading");
  const failed = mine && a.status === "error";
  const label = failed ? `Audio for ${verseKey} could not load. Try again` : `${playing ? "Pause" : "Play"} ${verseKey}, recited by ${reciter}`;
  return (
    <button type="button" className={`icon-btn${playing ? " is-active" : ""}`} aria-label={label} title={label} onClick={() => toggle(verseKey, src)}>
      <Icon name={failed ? "alert" : playing ? "pause" : "play"} />
    </button>
  );
}
