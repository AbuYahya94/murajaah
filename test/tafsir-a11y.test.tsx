import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TafsirColumn } from "@/components/TafsirColumn";
import { BEH, FATHA, LAM, NOON, cp, verse } from "./helpers";

describe("find-in-tafsir links are distinguishable to screen readers (review 6)", () => {
  it("each link's accessible name includes its Arabic word and count", () => {
    const w1 = cp(BEH, FATHA, NOON);
    const w2 = cp(LAM, FATHA, NOON);
    const html = renderToStaticMarkup(
      <TafsirColumn
        verse={verse("2:48", [w1, w2])}
        tafsir={{ resourceId: 169, name: "Example", covers: ["2:48"], html: `<p>a ${w1} b ${w2} c</p>` }}
        resource={{ id: 169, name: "Example", author: "Author", language: "english" }}
        terms={[w1, w2]}
        idPrefix="ta"
      />,
    );
    const labels = [...html.matchAll(/<a [^>]*aria-label="([^"]+)"/g)].map((m) => m[1]);
    expect(labels).toEqual([`${w1}, 1 mention, jump to the first`, `${w2}, 1 mention, jump to the first`]);
  });
});
