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

describe("suggestSimilar never offers dissimilar pairs (review 3)", () => {
  const words = (s: string) => s.split(" ").map((x) => cp(0x0628 + x.charCodeAt(0) - 97));
  it("does not suggest a long āyah that merely contains a short āyah's few words (the 2:153/2:257 shape)", () => {
    // 10 words vs 24 words sharing 4: overlap 2*4/34 = 0.24, far below 0.5.
    const short = verse("2:153", words("a b c d e f g h i j"));
    const long = verse("2:257", words("a k l m b n o p c q r s t u d v w x y z a b c d"));
    expect(suggestSimilar(short, [short, long])).toEqual([]);
    expect(suggestSimilar(long, [short, long])).toEqual([]);
  });
  it("requires both at least half the words in common and at least 4 shared words", () => {
    const x = verse("2:1", words("a b c d e f"));
    expect(suggestSimilar(x, [verse("2:2", words("a b c q r s t"))])).toEqual([]); // 3 shared
    expect(suggestSimilar(x, [verse("2:3", words("a b c d q r s t u v w x"))])).toEqual([]); // overlap 0.44
    expect(suggestSimilar(x, [verse("2:4", words("a b c d e q"))]).map((s) => s.key)).toEqual(["2:4"]);
  });
});

describe("suggestAll (one normalization per āyah)", () => {
  it("returns exactly what suggestSimilar returns for each āyah", async () => {
    const { suggestAll } = await import("@/lib/compare/compare");
    const words = (s: string) => s.split(" ").map((x) => cp(0x0628 + x.charCodeAt(0) - 97));
    const pool = [verse("2:1", words("a b c d e f")), verse("2:2", words("a b c d e x")), verse("2:3", words("a b c d y z")), verse("2:4", words("q r s t u v")), verse("2:5", words("a b"))];
    const all = suggestAll(pool, { limit: 2 });
    for (const v of pool) expect(all[v.key]).toEqual(suggestSimilar(v, pool, { limit: 2 }));
  });
});
