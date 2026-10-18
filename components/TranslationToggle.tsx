"use client";

import { useEffect } from "react";
import { updatePrefs, usePrefs } from "@/lib/review/store";

/**
 * Shows or hides every translation on the page. The preference is applied by
 * an inline script in <head> before first paint, so hiding causes no shift.
 */
export function TranslationToggle() {
  const { translation } = usePrefs();
  useEffect(() => {
    document.documentElement.dataset.translation = translation ? "on" : "off";
  }, [translation]);
  return (
    <button type="button" className="btn" aria-pressed={translation} onClick={() => updatePrefs({ translation: !translation })}>
      Translation
      <span className="sr-only">{translation ? " shown" : " hidden"}</span>
    </button>
  );
}
