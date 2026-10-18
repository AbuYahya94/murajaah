/** Raw response shapes from the Content API (only the fields this app reads). */

export interface RawChapter {
  id: number;
  revelation_place: string;
  bismillah_pre: boolean;
  name_simple: string;
  name_complex: string;
  name_arabic: string;
  verses_count: number;
  translated_name: { name: string };
}
export interface RawChaptersResponse {
  chapters: RawChapter[];
}

export interface RawWord {
  position: number;
  char_type_name: "word" | "end" | string;
  text_qpc_hafs?: string;
  text_uthmani?: string;
}
export interface RawVerse {
  verse_number: number;
  verse_key: string;
  page_number: number;
  text_qpc_hafs?: string;
  words?: RawWord[];
}
export interface Pagination {
  per_page: number;
  current_page: number;
  next_page: number | null;
  total_pages: number;
  total_records: number;
}
export interface RawVersesResponse {
  verses: RawVerse[];
  pagination?: Pagination;
}
export interface RawVerseResponse {
  verse: RawVerse;
}

export interface RawAudioFilesResponse {
  audio_files: Array<{ verse_key: string; url: string; segments?: unknown }>;
  pagination?: Pagination;
}

export interface RawTranslationsResponse {
  translations: Array<{ resource_id: number; text: string }>;
  meta?: { translation_name?: string; author_name?: string };
}

export interface RawTafsirResponse {
  tafsir: {
    verses: Record<string, unknown>;
    resource_id: number;
    resource_name: string;
    language_id?: number;
    slug?: string;
    translated_name?: { name: string; language_name: string };
    text: string;
  };
}

export interface RawTafsirResourcesResponse {
  tafsirs: Array<{ id: number; name: string; author_name: string; slug: string; language_name: string; translated_name?: { name: string } }>;
}
