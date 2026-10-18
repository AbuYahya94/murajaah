import type { Verse } from "@/lib/types";

/** Build an Arabic string from code points so tests never contain typed Qur'anic text. */
export const cp = (...points: number[]) => String.fromCodePoint(...points);

// Letters
export const ALEF = 0x0627, BEH = 0x0628, TEH = 0x062a, JEEM = 0x062c, DAL = 0x062f, REH = 0x0631, SEEN = 0x0633,
  AIN = 0x0639, FEH = 0x0641, QAF = 0x0642, KAF = 0x0643, LAM = 0x0644, MEEM = 0x0645, NOON = 0x0646, HEH = 0x0647, WAW = 0x0648, YEH = 0x064a;
export const ALEF_WASLA = 0x0671, ALEF_MAQSURA = 0x0649, TEH_MARBUTA = 0x0629, HAMZA_ABOVE_ALEF = 0x0623;
// Marks
export const FATHA = 0x064e, DAMMA = 0x064f, KASRA = 0x0650, SHADDA = 0x0651, SUKUN = 0x0652, DAGGER_ALEF = 0x0670,
  SMALL_HIGH_MEEM = 0x06e2, SMALL_WAW = 0x06e5, QURANIC_SUKUN = 0x06e1, TATWEEL = 0x0640, OPEN_FATHATAN = 0x08f0;

/** A synthetic verse from placeholder word strings. */
export function verse(key: string, words: string[]): Verse {
  const [c, n] = key.split(":").map(Number);
  return { key, n: n!, chapter: c!, page: 1, words: words.map((t, i) => ({ p: i + 1, t })), end: "" };
}
