import { describe, expect, it } from "vitest";
import { align, runs } from "@/lib/compare/diff";
import { suggestSimilar } from "@/lib/compare/compare";
import { cp, verse } from "./helpers";

describe("align (LCS)", () => {
  it("finds the words only in each side", () => {
    const r = align(["a", "b", "c", "d"], ["a", "x", "c", "d", "y"]);
    expect(r.lcs).toBe(3);
    expect(r.onlyA).toEqual([1]);
    expect(r.onlyB).toEqual([1, 4]);
  });
  it("handles identical and disjoint sequences", () => {
    expect(align(["a", "b"], ["a", "b"])).toEqual({ lcs: 2, onlyA: [], onlyB: [] });
    expect(align(["a"], ["b"])).toEqual({ lcs: 0, onlyA: [0], onlyB: [0] });
    expect(align([], ["b"])).toEqual({ lcs: 0, onlyA: [], onlyB: [0] });
  });
  it("groups contiguous runs", () => {
    expect(runs([1, 2, 5, 7, 8])).toEqual([[1, 2], [5], [7, 8]]);
    expect(runs([])).toEqual([]);
  });
});

describe("suggestSimilar", () => {
  // Placeholder letters a..z -> distinct Arabic letters (built from code points).
  const words = (s: string) => s.split(" ").map((x) => cp(0x0628 + x.charCodeAt(0) - 97));
  it("ranks the most overlapping verses and skips short or unrelated ones", () => {
    const target = verse("2:1", words("a b c d e f"));
    const pool = [
      target,
      verse("2:2", words("a b c d e x")), // 5 shared
      verse("2:3", words("a b c q r s")), // 3 shared: below minShared
      verse("2:4", words("a b")), // too short
      verse("2:5", words("a b c d y z")), // 4 shared
    ];
    const s = suggestSimilar(target, pool);
    expect(s.map((x) => x.key)).toEqual(["2:2", "2:5"]);
    expect(s[0]!.shared).toBe(5);
  });
  it("returns nothing for a short target", () => {
    expect(suggestSimilar(verse("1:1", ["a", "b"]), [verse("1:2", ["a", "b"])])).toEqual([]);
  });
});
