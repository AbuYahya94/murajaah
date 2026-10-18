import { describe, expect, it } from "vitest";
import { compareExact } from "@/lib/compare/exact";
import { exactWord, normalizeWord } from "@/lib/quran/normalize";
import { cp, verse, ALEF, ALEF_WASLA, BEH, DAMMA, FATHA, HEH, KASRA, LAM, MEEM, NOON, SHADDA, TEH_MARBUTA } from "./helpers";

/**
 * Placeholder words: each name maps to a distinct string of Arabic letters
 * built from code points (a..z -> U+0628..). Tests never contain Qur'anic text.
 */
const w = (name: string) => [...name].map((c) => cp(0x0628 + c.charCodeAt(0) - 97)).join("");
const words = (s: string) => s.split(" ").map(w);
const positions = (marks: Record<number, string>, kind: string) =>
  Object.entries(marks)
    .filter(([, k]) => k === kind)
    .map(([p]) => Number(p));

// The shape of 2:48 and 2:123: a shared opening, then two nouns in swapped
// order with a different verb phrase between them, then a shared close.
const A = verse("2:48", words("aa ab ac ad ae af ag ah wala yuq minha shaf wala yukh minha adl wala hum yuns"));
const B = verse("2:123", words("aa ab ac ad ae af ag ah wala yuq minha adl wala tanf shaf wala hum yuns"));

describe("compareExact on the 2:48 / 2:123 shape", () => {
  const c = compareExact(A, B);

  it("marks the swapped nouns as moved in both, at exact positions", () => {
    expect(positions(c.marksA, "moved")).toEqual([12, 16]);
    expect(positions(c.marksB, "moved")).toEqual([12, 15]);
  });

  it("marks the verb phrase as changed", () => {
    expect(positions(c.marksA, "changed")).toEqual([14, 15]);
    expect(positions(c.marksB, "changed")).toEqual([14]);
  });

  it("leaves every other word unmarked", () => {
    expect(positions(c.marksA, "same")).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 17, 18, 19]);
    expect(positions(c.marksB, "same")).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 16, 17, 18]);
    expect(c.identical).toBe(false);
  });

  it("groups the swap into one clause row between identical runs", () => {
    expect(c.rows).toEqual([
      { kind: "same", a: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], b: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
      { kind: "diff", a: [12, 13, 14, 15, 16], b: [12, 13, 14, 15] },
      { kind: "same", a: [17, 18, 19], b: [16, 17, 18] },
    ]);
  });

  it("lists the differences in reading order", () => {
    expect(c.differences).toEqual([
      { type: "moved", a: [12], b: [15] },
      { type: "changed", a: [14, 15], b: [14] },
      { type: "moved", a: [16], b: [12] },
    ]);
  });

  it("is symmetric: swapping the arguments mirrors the result exactly", () => {
    const r = compareExact(B, A);
    expect(r.marksA).toEqual(c.marksB);
    expect(r.marksB).toEqual(c.marksA);
    expect(r.rows.map((row) => ({ kind: row.kind, a: row.b, b: row.a }))).toEqual(c.rows);
  });
});

describe("compareExact edge cases", () => {
  it("reports vowel-only differences and never calls them identical", () => {
    const x = verse("2:1", [cp(BEH, FATHA, NOON), cp(MEEM, DAMMA)]);
    const y = verse("2:2", [cp(BEH, KASRA, NOON), cp(MEEM, DAMMA)]);
    expect(normalizeWord(x.words[0]!.t)).toBe(normalizeWord(y.words[0]!.t));
    const c = compareExact(x, y);
    expect(c.identical).toBe(false);
    expect(c.sameLetters).toBe(true);
    expect(c.marksA).toEqual({ 1: "vowels", 2: "same" });
    expect(c.differences).toEqual([{ type: "vowels", a: [1], b: [1] }]);
  });

  it("treats only presentational marks as ignorable", () => {
    const PAUSE = 0x06d7;
    const RUB = 0x06de;
    expect(exactWord(cp(RUB, 0x00a0, BEH, FATHA, NOON, PAUSE))).toBe(cp(BEH, FATHA, NOON));
    const x = verse("2:3", [cp(BEH, FATHA, NOON, PAUSE)]);
    const y = verse("2:4", [cp(BEH, FATHA, NOON)]);
    expect(compareExact(x, y).identical).toBe(true);
  });

  it("detects a single word moved across the āyah", () => {
    const c = compareExact(verse("2:5", words("x a b c d")), verse("2:6", words("a b c d x")));
    expect(positions(c.marksA, "moved")).toEqual([1]);
    expect(positions(c.marksB, "moved")).toEqual([5]);
    expect(positions(c.marksA, "same")).toEqual([2, 3, 4, 5]);
  });

  it("separates additions from substitutions", () => {
    const c = compareExact(verse("2:7", words("a b c d")), verse("2:8", words("a b e c d f")));
    expect(c.marksB).toEqual({ 1: "same", 2: "same", 3: "added", 4: "same", 5: "same", 6: "added" });
    const s = compareExact(verse("2:9", words("a b c d")), verse("2:10", words("a x c d")));
    expect(s.differences).toEqual([{ type: "changed", a: [2], b: [2] }]);
  });

  it("reports identical texts as identical with one row", () => {
    const c = compareExact(verse("2:11", words("a b c")), verse("2:12", words("a b c")));
    expect(c.identical).toBe(true);
    expect(c.rows).toEqual([{ kind: "same", a: [1, 2, 3], b: [1, 2, 3] }]);
    expect(c.differences).toEqual([]);
  });
});

describe("compareExact: moved words and folded letters (review 2)", () => {
  // The shape of 2:153 / 2:257: the divine name moves AND its case vowel differs
  // (fatha in one, damma in the other). Built from code points.
  const allahWith = (vowel: number) => cp(ALEF_WASLA, LAM, LAM, SHADDA, FATHA, HEH, vowel);

  it("judges a moved word exactly: moved AND vowels differ", () => {
    const a = verse("2:153", [w("aa"), allahWith(FATHA), w("bb"), w("cc"), w("dd")]);
    const b = verse("2:257", [w("aa"), w("bb"), w("cc"), allahWith(DAMMA), w("dd")]);
    const c = compareExact(a, b);
    expect(c.marksA[2]).toBe("moved");
    expect(c.marksB[4]).toBe("moved");
    expect(c.detailA).toEqual({ 2: "vowels" });
    expect(c.detailB).toEqual({ 4: "vowels" });
    expect(c.differences).toEqual([{ type: "moved", a: [2], b: [4], detail: "vowels" }]);
    const r = compareExact(b, a);
    expect(r.detailA).toEqual(c.detailB);
  });

  it("reports a moved word with identical text as moved only", () => {
    const g = allahWith(DAMMA);
    const c = compareExact(verse("2:20", [g, w("bb"), w("cc")]), verse("2:21", [w("bb"), w("cc"), g]));
    expect(c.detailA).toEqual({});
    expect(c.differences).toEqual([{ type: "moved", a: [1], b: [3] }]);
  });

  it("never calls a letter difference hidden by folding 'vowels' (tāʾ marbūṭa vs hāʾ)", () => {
    const a = verse("2:30", [w("aa"), cp(BEH, FATHA, NOON, TEH_MARBUTA)]);
    const b = verse("2:31", [w("aa"), cp(BEH, FATHA, NOON, HEH)]);
    const c = compareExact(a, b);
    expect(c.marksA[2]).toBe("changed");
    expect(c.differences).toEqual([{ type: "changed", a: [2], b: [2] }]);
    expect(c.sameLetters).toBe(false);
  });

  it("treats alif waṣla vs plain alif as a letter difference, not vowels", () => {
    const c = compareExact(verse("2:32", [cp(ALEF_WASLA, LAM, MEEM)]), verse("2:33", [cp(ALEF, LAM, MEEM)]));
    expect(c.marksA[1]).toBe("changed");
  });

  it("keeps genuine diacritic-only differences as vowels", () => {
    const c = compareExact(verse("2:34", [cp(BEH, KASRA, NOON)]), verse("2:35", [cp(BEH, FATHA, NOON)]));
    expect(c.marksA[1]).toBe("vowels");
    expect(c.sameLetters).toBe(true);
  });
});
