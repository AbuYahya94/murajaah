"use client";

import { useEffect, useState } from "react";
import type { Verse } from "@/lib/types";
import { Ayah } from "./Ayah";
import { Icon } from "./Icon";
import { PlayButton } from "./PlayButton";

const RECITER = "Mishari Rashid al-‘Afasy";

/**
 * Recite from memory, then check: the āyah starts concealed (each word keeps
 * its shape as a soft bar), and can be revealed word by word or all at once.
 * The translation appears only once the whole āyah is revealed.
 */
export function Rehearse({
  verse,
  translation,
  conceal,
  label,
  onRevealed,
}: {
  verse: Verse;
  translation?: string | null;
  conceal: boolean;
  label?: string;
  /** Told whether the whole āyah is showing. */
  onRevealed?: (all: boolean) => void;
}) {
  const total = verse.words.length;
  const [shown, setShown] = useState(conceal ? 0 : total);
  const [prevConceal, setPrevConceal] = useState(conceal);
  if (prevConceal !== conceal) {
    // The global "hide text" switch changed: follow it.
    setPrevConceal(conceal);
    setShown(conceal ? 0 : total);
  }
  const all = shown >= total;
  useEffect(() => {
    onRevealed?.(all);
  }, [all, onRevealed]);
  return (
    <div className="rehearse">
      {label ? <p className="rehearse-label">{label}</p> : null}
      <Ayah verse={verse} revealed={all ? undefined : shown} as="div" />
      <p className="sr-only" aria-live="polite">
        {all ? `${verse.key} fully shown` : `${shown} of ${total} words of ${verse.key} shown`}
      </p>
      <div className="rehearse-bar">
        <PlayButton verseKey={verse.key} reciter={RECITER} />
        {!all ? (
          <>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => setShown((n) => Math.min(total, n + 1))}>
              Next word
            </button>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => setShown(total)}>
              <Icon name="eye" /> Show all
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => setShown(0)}>
            Hide again
          </button>
        )}
        {!all ? (
          <span className="rehearse-count" aria-hidden="true">
            {shown}/{total}
          </span>
        ) : null}
      </div>
      {all && translation ? (
        <div className="translation-block">
          <p className="translation" lang="en" translate="no">
            {translation}
          </p>
        </div>
      ) : null}
    </div>
  );
}
