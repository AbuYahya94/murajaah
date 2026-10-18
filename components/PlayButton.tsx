"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";

/**
 * One shared Audio object for the whole page. Nothing is downloaded until the
 * user presses play (no preload), and starting one āyah stops the previous.
 */
let audio: HTMLAudioElement | null = null;
let currentKey: string | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function player(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio();
    audio.preload = "none";
    for (const ev of ["play", "pause", "ended", "error"]) audio.addEventListener(ev, notify);
  }
  return audio;
}

export function PlayButton({ verseKey, src, reciter }: { verseKey: string; src: string | undefined; reciter: string }) {
  const [, force] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const l = () => {
      force((n) => n + 1);
      if (currentKey === verseKey && audio?.error) setFailed(true);
    };
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, [verseKey]);

  if (!src) return null;
  const playing = currentKey === verseKey && !!audio && !audio.paused && !audio.ended;
  const label = failed ? `Audio for ${verseKey} could not load. Try again` : `${playing ? "Pause" : "Play"} ${verseKey}, recited by ${reciter}`;

  const onClick = () => {
    const a = player();
    if (playing) {
      a.pause();
      return;
    }
    setFailed(false);
    if (currentKey !== verseKey) {
      a.src = src;
      currentKey = verseKey;
    }
    a.play().catch(() => setFailed(true));
    notify();
  };

  return (
    <button type="button" className="icon-btn" aria-label={label} title={label} onClick={onClick}>
      <Icon name={failed ? "alert" : playing ? "pause" : "play"} />
    </button>
  );
}
