import { Fragment } from "react";
import type { Verse } from "@/lib/types";

/**
 * Renders an āyah verbatim from the API's words. Optional `marked` positions
 * are wrapped in <mark> (tint + underline, so the cue is not colour alone).
 * The Arabic run contains only API text and spaces; no Latin characters are
 * placed inside it, so the Qur'an font never falls back mid-āyah. The last
 * word and the āyah-end marker are kept together so the marker never sits
 * alone on a line.
 */
export function Ayah({ verse, marked, as: Tag = "p", id }: { verse: Verse; marked?: ReadonlySet<number>; as?: "p" | "div"; id?: string }) {
  const word = (w: Verse["words"][number]) => (marked?.has(w.p) ? <mark>{w.t}</mark> : w.t);
  const last = verse.words[verse.words.length - 1];
  return (
    <Tag className="ayah" lang="ar" dir="rtl" translate="no" id={id}>
      {verse.words.slice(0, -1).map((w) => (
        <Fragment key={w.p}>
          {word(w)}{" "}
        </Fragment>
      ))}
      {last ? (
        <span className="ayah-tail">
          {word(last)}
          {verse.end ? (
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
