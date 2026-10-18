/**
 * Two keys for Qur'anic words; neither is ever displayed.
 *
 * - `normalizeWord` is the DISCOVERY key, deliberately lossy: it is used only
 *   to find candidate look-alikes and to line up corresponding words. It drops every vowel,
 * Qur'anic annotation and stop mark, and folds letter variants (alif waṣla,
 * hamza seats, tāʾ marbūṭa, alif maqṣūra) so that two spellings of the same
 * word compare equal. The UI always shows the API's own words.
 *
 * Built from code points, not typed Arabic, so nothing depends on how an
 * editor happened to order combining marks.
 */

const STRIP_RANGES: Array<[number, number]> = [
  [0x0610, 0x061a], // Arabic signs above/below (honorifics, small high letters)
  [0x064b, 0x065f], // ḥarakāt, tanwīn, shadda, sukūn, other marks
  [0x0670, 0x0670], // superscript (dagger) alif
  [0x06d6, 0x06ed], // Qur'anic annotation: pause marks, small letters, small mīm, etc.
  [0x08d3, 0x08ff], // extended marks used by QPC Hafs (open tanwīn, etc.)
  [0x0640, 0x0640], // tatweel
  [0x200c, 0x200f], // zero-width joiners and direction marks
];

const ALEF = 0x0627;
const YEH = 0x064a;
const HEH = 0x0647;
const WAW = 0x0648;

const FOLD = new Map<number, number | null>([
  [0x0671, ALEF], // alif waṣla
  [0x0622, ALEF], // alif madda
  [0x0623, ALEF], // hamza above alif
  [0x0625, ALEF], // hamza below alif
  [0x0672, ALEF],
  [0x0673, ALEF],
  [0x0649, YEH], // alif maqṣūra
  [0x06cc, YEH], // Farsi yeh
  [0x0626, YEH], // yeh with hamza
  [0x0624, WAW], // waw with hamza
  [0x0629, HEH], // tāʾ marbūṭa
  [0x0621, null], // lone hamza: dropped
]);

function stripped(cp: number): boolean {
  for (const [lo, hi] of STRIP_RANGES) if (cp >= lo && cp <= hi) return true;
  return false;
}

/** Normalize one word to its comparison key. */
export function normalizeWord(word: string): string {
  let out = "";
  for (const ch of word) {
    const cp = ch.codePointAt(0)!;
    if (stripped(cp)) continue;
    if (FOLD.has(cp)) {
      const to = FOLD.get(cp);
      if (to != null) out += String.fromCodePoint(to);
      continue;
    }
    // keep Arabic letters only; drop digits, spaces, punctuation
    if ((cp >= 0x0620 && cp <= 0x064a) || (cp >= 0x066e && cp <= 0x06d3)) out += ch;
  }
  return out;
}

/**
 * Code points that are presentational in the KFGQPC Hafs text: pause (waqf)
 * marks, the rub' al-hizb ornament, the sajdah sign, spacing and joiners.
 * Everything else, including every vowel, shadda, sukun, madd, small letter
 * and the small high sin, is part of what is recited and is kept.
 */
const PRESENTATIONAL: Array<[number, number]> = [
  [0x06d6, 0x06db], // small high ligatures and three dots: pause marks
  [0x06de, 0x06de], // rub' al-hizb
  [0x06e9, 0x06e9], // place of sajdah
  [0x0020, 0x0020],
  [0x00a0, 0x00a0],
  [0x200b, 0x200f],
];

/**
 * The EXACT key: the verbatim word with only presentational marks removed.
 * Two words with equal exact keys are recited the same; words whose
 * discovery keys match but exact keys differ have the same letters with
 * different vowels or marks.
 */
export function exactWord(word: string): string {
  let out = "";
  for (const ch of word) {
    const cp = ch.codePointAt(0)!;
    if (PRESENTATIONAL.some(([lo, hi]) => cp >= lo && cp <= hi)) continue;
    out += ch;
  }
  return out.normalize("NFC");
}

/** Diacritics that do not change which letters are written (hamza marks are letters, so 0654/0655 stay). */
const DIACRITIC: Array<[number, number]> = [
  [0x0610, 0x061a],
  [0x064b, 0x0653], // ḥarakāt, tanwīn, shadda, sukūn, madda
  [0x0656, 0x065f],
  [0x0670, 0x0670], // dagger alif
  [0x06d6, 0x06ed], // Qur'anic marks, small letters
  [0x08d3, 0x08ff],
  [0x0640, 0x0640], // tatweel (a carrier, not a letter)
];

/**
 * The LETTERS key: the word's letters exactly as written (no folding of alif
 * forms, hamza seats, tāʾ marbūṭa or alif maqṣūra), with vowels and marks
 * removed. Two words with equal letters keys but different exact keys differ
 * only in vowels or marks; different letters keys mean different letters.
 */
export function lettersWord(word: string): string {
  let out = "";
  for (const ch of exactWord(word).normalize("NFD")) {
    const cp = ch.codePointAt(0)!;
    if (DIACRITIC.some(([lo, hi]) => cp >= lo && cp <= hi)) continue;
    out += ch;
  }
  return out;
}

/** Normalize a list of words, dropping any that become empty. */
export function normalizeWords(words: string[]): string[] {
  return words.map(normalizeWord).filter((w) => w.length > 0);
}
