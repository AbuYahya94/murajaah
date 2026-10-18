import { describe, expect, it } from "vitest";
import { findMentions, parseTafsir } from "@/lib/tafsir/parse";
import { ALEF, BEH, DAMMA, FATHA, KASRA, LAM, NOON, SHADDA, TEH_MARBUTA, cp } from "./helpers";

// Synthetic Arabic words from code points (no Qur'anic text in tests).
const wordUthmani = cp(BEH, FATHA, NOON, 0x0670, TEH_MARBUTA, DAMMA); // with dagger alif and vowels
const wordImlaei = cp(BEH, NOON, ALEF, TEH_MARBUTA); // same letters, written with a full alif, no vowels
const other = cp(LAM, SHADDA, NOON);

describe("parseTafsir", () => {
  it("reduces HTML to blocks of plain text runs, keeping headings and Arabic quotes", () => {
    const html = `<h2>Title &amp; more</h2><p>Intro <b>bold</b> text,</p><div class="arabic uthmani">${wordUthmani}</div><p>He said <span class="arabic qpc-hafs brown">{ ${other} }</span> then&nbsp;more.</p><script>x</script>`;
    const blocks = parseTafsir(html);
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "paragraph", "quote", "paragraph"]);
    expect(blocks[0]!.runs).toEqual([{ text: "Title & more", arabic: false }]);
    expect(blocks[1]!.runs).toEqual([{ text: "Intro bold text,", arabic: false }]);
    expect(blocks[2]!.runs[0]!.arabic).toBe(true);
    expect(blocks[3]!.runs.map((r) => r.arabic)).toEqual([false, true, false]);
    expect(blocks[3]!.runs[2]!.text).toBe(" then more.");
  });

  it("never lets markup through: tags are removed, text is kept verbatim", () => {
    const blocks = parseTafsir(`<p onclick="evil()">a <img src=x onerror=alert(1)> b</p>`);
    expect(blocks).toEqual([{ kind: "paragraph", runs: [{ text: "a b", arabic: false }] }]);
  });
});

describe("findMentions", () => {
  it("finds a differing word written differently in the tafsir (normalized exact match)", () => {
    const blocks = parseTafsir(`<p>x <span class="arabic">${wordImlaei}</span> y</p><div class="arabic">${other} ${wordImlaei}</div>`);
    const m = findMentions(blocks, [wordUthmani]);
    expect(m).toHaveLength(2);
    expect(m.map((x) => [x.block, x.term])).toEqual([
      [0, 0],
      [1, 0],
    ]);
    const run = blocks[1]!.runs[m[1]!.run]!;
    expect(run.text.slice(m[1]!.start, m[1]!.end)).toBe(wordImlaei);
  });

  it("also matches the spelling without the dagger alif", () => {
    const noAlif = cp(BEH, NOON, TEH_MARBUTA);
    expect(findMentions(parseTafsir(`<p>${noAlif}</p>`), [wordUthmani])).toHaveLength(1);
  });

  it("does not match by prefix or substring (no stemming, no inference)", () => {
    const withPrefix = cp(0x0648) + wordImlaei; // wa- attached
    const blocks = parseTafsir(`<p>${withPrefix} ${wordImlaei.slice(0, 2)}</p>`);
    expect(findMentions(blocks, [wordUthmani])).toEqual([]);
  });

  it("reports nothing when the words are absent", () => {
    expect(findMentions(parseTafsir("<p>Only English here.</p>"), [wordUthmani])).toEqual([]);
  });
});

describe("find-in-tafsir keeps lexical letters distinct (review 6)", () => {
  const MEEM = 0x0645;
  const HAMZA = 0x0621;
  it("maa' (with its final hamza) does not match maa (the 2:21/2:22 case)", () => {
    const maaWater = cp(MEEM, FATHA, ALEF, HAMZA); // مَاء
    const maa = cp(MEEM, ALEF); // ما
    expect(findMentions(parseTafsir(`<p>${maa} x ${maa}</p>`), [maaWater])).toEqual([]);
    expect(findMentions(parseTafsir(`<p>${cp(MEEM, ALEF, HAMZA)}</p>`), [maaWater])).toHaveLength(1);
  });
  it("tāʾ marbūṭa and hāʾ stay distinct", () => {
    expect(findMentions(parseTafsir(`<p>${cp(BEH, NOON, 0x0647)}</p>`), [cp(BEH, NOON, TEH_MARBUTA)])).toEqual([]);
  });
  it("alif waṣla still matches a plain alif (a writing convention, not a different letter)", () => {
    expect(findMentions(parseTafsir(`<p>${cp(ALEF, LAM, NOON)}</p>`), [cp(0x0671, LAM, SHADDA, NOON)])).toHaveLength(1);
  });
});

describe("review 7: punctuation and term de-duplication", () => {
  const MEEM = 0x0645;
  const HAMZA = 0x0621;
  const maaWater = cp(MEEM, FATHA, ALEF, HAMZA);
  it("finds a word followed or wrapped by Arabic or Latin punctuation", () => {
    const w = cp(MEEM, ALEF, HAMZA);
    const html = `<p>${w}، x ${w}؟ y (${w}) z «${w}» ${w}. ${w}؛</p>`;
    expect(findMentions(parseTafsir(html), [maaWater])).toHaveLength(6);
  });
  it("keeps strictly different words as separate search terms (ma' vs ma)", async () => {
    const { uniqueTerms } = await import("@/lib/tafsir/parse");
    const maa = cp(MEEM, ALEF);
    expect(uniqueTerms([maaWater, maa, cp(MEEM, KASRA, ALEF, HAMZA)])).toEqual([maaWater, maa]);
  });
});
