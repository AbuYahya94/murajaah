import { describe, expect, it } from "vitest";
import { normalizeWord } from "@/lib/quran/normalize";
import * as A from "./helpers";
const { cp } = A;

describe("normalizeWord", () => {
  it("strips ḥarakāt, shadda and sukūn", () => {
    expect(normalizeWord(cp(A.QAF, A.DAMMA, A.LAM, A.QURANIC_SUKUN))).toBe(cp(A.QAF, A.LAM));
    expect(normalizeWord(cp(A.REH, A.FATHA, A.BEH, A.SHADDA, A.KASRA))).toBe(cp(A.REH, A.BEH));
  });

  it("strips the dagger alif, tatweel and Qur'anic annotation marks", () => {
    expect(normalizeWord(cp(A.REH, A.TATWEEL, A.DAGGER_ALEF, A.NOON))).toBe(cp(A.REH, A.NOON));
    expect(normalizeWord(cp(A.NOON, A.SMALL_HIGH_MEEM, A.HEH, A.SMALL_WAW))).toBe(cp(A.NOON, A.HEH));
    expect(normalizeWord(cp(A.SEEN, A.OPEN_FATHATAN))).toBe(cp(A.SEEN));
  });

  it("folds letter variants so different spellings compare equal", () => {
    expect(normalizeWord(cp(A.ALEF_WASLA, A.LAM))).toBe(cp(A.ALEF, A.LAM));
    expect(normalizeWord(cp(A.HAMZA_ABOVE_ALEF, A.MEEM))).toBe(cp(A.ALEF, A.MEEM));
    expect(normalizeWord(cp(A.AIN, A.LAM, A.ALEF_MAQSURA))).toBe(cp(A.AIN, A.LAM, A.YEH));
    expect(normalizeWord(cp(A.JEEM, A.NOON, A.TEH_MARBUTA))).toBe(cp(A.JEEM, A.NOON, A.HEH));
  });

  it("drops digits, punctuation and Latin", () => {
    expect(normalizeWord(cp(0x0661, 0x0662))).toBe("");
    expect(normalizeWord("abc" + cp(A.BEH))).toBe(cp(A.BEH));
  });

  it("is idempotent", () => {
    const w = cp(A.ALEF_WASLA, A.LAM, A.REH, A.FATHA, A.TATWEEL, A.DAGGER_ALEF, A.NOON, A.KASRA);
    expect(normalizeWord(normalizeWord(w))).toBe(normalizeWord(w));
  });
});
