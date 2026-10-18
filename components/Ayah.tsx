import { Fragment } from "react";
import type { Verse } from "@/lib/types";

/**
 * Renders an āyah verbatim from the API's words. Optional `marked` positions
 * are wrapped in <mark> (tint + underline, so the cue is not colour alone).
 * The Arabic run contains only API text and spaces; no Latin characters are
 * placed inside it, so the Qur'an font never falls back mid-āyah.
 */
export function Ayah({ verse, marked, as: Tag = "p", id }: { verse: Verse; marked?: ReadonlySet<number>; as?: "p" | "div"; id?: string }) {
  return (
    <Tag className="ayah" lang="ar" dir="rtl" translate="no" id={id}>
      {verse.words.map((w, i) => (
        <Fragment key={w.p}>
          {i > 0 ? " " : null}
          {marked?.has(w.p) ? <mark>{w.t}</mark> : w.t}
        </Fragment>
      ))}
      {verse.end ? (
        <>
          {" "}
          <span className="end">{verse.end}</span>
        </>
      ) : null}
    </Tag>
  );
}
