"use client";

import { useEffect } from "react";
import { updatePrefs, usePrefs, type Density } from "@/lib/review/store";

/** Density control. Applied before first paint by the inline script in <head>. */
export function DensityControl() {
  const { density } = usePrefs();
  useEffect(() => {
    document.documentElement.dataset.density = density;
  }, [density]);
  const options: Array<[Density, string]> = [
    ["comfortable", "Comfortable"],
    ["compact", "Compact"],
  ];
  return (
    <div className="segmented" role="radiogroup" aria-label="Reading density">
      {options.map(([value, label]) => (
        <button key={value} type="button" role="radio" aria-checked={density === value} onClick={() => updatePrefs({ density: value })}>
          {label}
        </button>
      ))}
    </div>
  );
}
