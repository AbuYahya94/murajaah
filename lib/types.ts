/** Compact app models. Everything here is derived from API responses at request time. */

export interface Chapter {
  id: number;
  name: string;
  nameComplex: string;
  nameArabic: string;
  meaning: string;
  verses: number;
  place: "Makkah" | "Madinah";
  /** Whether the muṣḥaf opens this surah with the basmala (API: bismillah_pre). */
  bismillahPre: boolean;
}

export interface Word {
  /** 1-based word position in the āyah, as the API numbers it. */
  p: number;
  /** Displayed text, exactly as the API returned it. */
  t: string;
}

export interface Verse {
  key: string;
  n: number;
  chapter: number;
  page: number;
  words: Word[];
  /** The āyah-end marker as returned by the API. */
  end: string;
}

export interface ChapterTranslation {
  id: number;
  name: string;
  author: string;
  /** Plain text, index = verse number - 1. */
  texts: string[];
}
