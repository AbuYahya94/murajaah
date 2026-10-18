import { Fragment } from "react";
import type { Kind } from "@/lib/compare/exact";
import type { Verse } from "@/lib/types";

/**
 * Renders an āyah (or a run of its words) verbatim from the API's words.
 * `kinds` marks differences by type; each type has its own shape (tint,
 * outline, underline style), so the cue never relies on colour alone.
 * The Arabic run holds only API text and spaces (no Latin characters), so the
 * Qur'an font never falls back mid-āyah. The last word and the āyah-end
 * marker stay together so the marker never sits alone on a line.
 */
export function Ayah({
  verse,
  kinds,
  details,
  positions,
  as: Tag = "p",
  className = "ayah",
  end = true,
  revealed,
}: {
  verse: Verse;
  kinds?: Record<number, Kind>;
  /** For moved words that also differ in vowels or letters. */
  details?: Record<number, "vowels" | "changed">;
  /** Render only these word positions (a clause row). The end marker shows if the last word is included. */
  positions?: number[];
  as?: "p" | "div" | "span";
  className?: string;
  /** Show the āyah-end marker when the last word is included. */
  end?: boolean;
  /** Rehearsal: only the first `revealed` words are visible; the rest keep their shape but are concealed. */
  revealed?: number;
}) {
  const only = positions ? new Set(positions) : null;
  const ws = only ? verse.words.filter((w) => only.has(w.p)) : verse.words;
  const showEnd = end && !!verse.end && (!only || only.has(verse.words[verse.words.length - 1]?.p ?? -1));
  const hiddenFrom = revealed === undefined ? Infinity : revealed;
  const word = (w: Verse["words"][number], i: number) => {
    if (i >= hiddenFrom)
      return (
        <span className="concealed" aria-hidden="true">
          {w.t}
        </span>
      );
    const k = kinds?.[w.p];
    const extra = k === "moved" ? details?.[w.p] : undefined;
    return k && k !== "same" ? (
      <mark className={`d-${k}${extra ? ` also-${extra}` : ""}`} data-kind={k} data-detail={extra} data-p={w.p}>
        {w.t}
      </mark>
    ) : (
      w.t
    );
  };
  const last = ws[ws.length - 1];
  return (
    <Tag className={className} lang="ar" dir="rtl" translate="no">
      {ws.slice(0, -1).map((w, i) => (
        <Fragment key={w.p}>{word(w, i)} </Fragment>
      ))}
      {last ? (
        <span className="ayah-tail">
          {word(last, ws.length - 1)}
          {showEnd && ws.length <= hiddenFrom ? (
            <>
              {" "}
              <span className="end">{verse.end}</span>
            </>
          ) : null}
        </span>
      ) : null}
    </Tag>
  );
}
