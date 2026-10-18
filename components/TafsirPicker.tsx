"use client";

import type { TafsirResource } from "@/lib/types";

/** Tafsir selector; a plain GET form, so it also works without JavaScript. */
export function TafsirPicker({ options, current }: { options: TafsirResource[]; current: number }) {
  return (
    <form className="tafsir-picker" method="get" action="#understand">
      <label className="field">
        <span>Tafsir</span>
        <select name="tafsir" defaultValue={current} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} ({o.language === "arabic" ? "Arabic" : "English"})
            </option>
          ))}
        </select>
      </label>
      <noscript>
        <button className="btn btn-quiet btn-sm" type="submit">
          Show
        </button>
      </noscript>
    </form>
  );
}
