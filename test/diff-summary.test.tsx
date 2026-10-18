import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DiffSummary } from "@/components/DiffSummary";
import { compareExact } from "@/lib/compare/exact";
import { ALEF_WASLA, DAMMA, FATHA, HEH, LAM, SHADDA, cp, verse } from "./helpers";

const w = (name: string) => [...name].map((c) => cp(0x0628 + c.charCodeAt(0) - 97)).join("");

describe("DiffSummary wording (review 3)", () => {
  it("keeps a real space before 'and its vowels differ' (outside the flex container, which would drop it)", () => {
    const name = (v: number) => cp(ALEF_WASLA, LAM, LAM, SHADDA, FATHA, HEH, v);
    const a = verse("2:153", [w("aa"), name(FATHA), w("bb"), w("cc"), w("dd")]);
    const b = verse("2:257", [w("aa"), w("bb"), w("cc"), name(DAMMA), w("dd")]);
    const html = renderToStaticMarkup(<DiffSummary cmp={compareExact(a, b)} a={a} b={b} />);
    expect(html).toMatch(/in 2:257 <span class="also">and its vowels differ:/);
  });
});
