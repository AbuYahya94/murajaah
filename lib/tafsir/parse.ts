import { lettersWord } from "../quran/normalize.ts";

/**
 * Tafsir text arrives as HTML. It is never injected as HTML: it is reduced to
 * blocks of plain-text runs, keeping only what the reader needs (headings,
 * paragraphs, and which runs are Qur'anic Arabic quotes), then rendered as
 * React text. Wording is untouched: tags are removed and entities decoded,
 * nothing else.
 */

export interface Run {
  text: string;
  /** A quoted Qur'anic or Arabic run (class "arabic" in the source). */
  arabic: boolean;
}

export interface Block {
  kind: "heading" | "paragraph" | "quote";
  runs: Run[];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
function decode(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const BLOCK_TAGS = new Set(["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote"]);

export function parseTafsir(html: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  // Stack of open elements: whether each is an Arabic run.
  const stack: Array<{ tag: string; arabic: boolean }> = [];
  const inArabic = () => stack.some((s) => s.arabic);

  const flush = () => {
    if (current) {
      // Merge adjacent runs of the same kind and trim the block.
      const runs: Run[] = [];
      for (const r of current.runs) {
        const last = runs[runs.length - 1];
        if (last && last.arabic === r.arabic) last.text += r.text;
        else runs.push({ ...r });
      }
      const cleaned = runs.map((r) => ({ ...r, text: r.text.replace(/\s+/g, " ") })).filter((r) => r.text.trim() !== "");
      if (cleaned.length) {
        cleaned[0]!.text = cleaned[0]!.text.trimStart();
        cleaned[cleaned.length - 1]!.text = cleaned[cleaned.length - 1]!.text.trimEnd();
        blocks.push({ kind: current.kind, runs: cleaned });
      }
    }
    current = null;
  };

  const re = /<\/?([a-zA-Z0-9]+)([^>]*)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  let skipping: string | null = null; // inside <script>/<style>: drop everything
  while ((m = re.exec(html))) {
    const [token, rawTag, attrs, text] = m;
    if (skipping) {
      if (rawTag?.toLowerCase() === skipping && token.startsWith("</")) skipping = null;
      continue;
    }
    if (rawTag && /^(script|style)$/i.test(rawTag) && !token.startsWith("</")) {
      skipping = rawTag.toLowerCase();
      continue;
    }
    if (text !== undefined) {
      const t = decode(text);
      if (!t) continue;
      current ??= { kind: "paragraph", runs: [] };
      current.runs.push({ text: t, arabic: inArabic() });
      continue;
    }
    const tag = rawTag!.toLowerCase();
    const closing = token.startsWith("</");
    if (tag === "br") {
      current?.runs.push({ text: " ", arabic: inArabic() });
      continue;
    }
    if (closing) {
      const i = stack.map((s) => s.tag).lastIndexOf(tag);
      if (i >= 0) stack.splice(i);
      if (BLOCK_TAGS.has(tag)) flush();
      continue;
    }
    const arabic = /class="[^"]*\barabic\b/.test(attrs ?? "");
    if (BLOCK_TAGS.has(tag)) {
      flush();
      current = { kind: /^h\d$/.test(tag) ? "heading" : arabic ? "quote" : "paragraph", runs: [] };
    }
    if (!/\/\s*$/.test(attrs ?? "")) stack.push({ tag, arabic });
  }
  flush();
  return blocks;
}

export interface Match {
  /** Block index, run index, and character range within the run. */
  block: number;
  run: number;
  start: number;
  end: number;
  /** Which search term it matched (index into `terms`). */
  term: number;
}

/**
 * Find whole-word occurrences of `terms` (Qur'anic words from the diff) in the
 * tafsir, by exact match on searchKeys (letters kept, vowels and marks
 * removed). No stemming, no prefixes removed, no meaning inferred: it is a
 * navigation aid only.
 */
/**
 * Search keys for a word. Unlike the lossy comparison key, these keep every
 * lexical letter distinction (standalone hamza, hamza seats, tāʾ marbūṭa vs
 * hāʾ, alif maqṣūra vs yāʾ): only vowels, tatweel and Qur'anic annotation
 * marks are removed, and alif waṣla is read as alif (a writing convention).
 * The dagger alif is tried both ways, as dropped and as a full alif, so
 * Uthmani spellings match the standard spelling tafsirs often use.
 */
export function searchKeys(word: string): string[] {
  const key = (w: string) => lettersWord(w).replace(/\u0671/g, "\u0627").normalize("NFC");
  const plain = key(word);
  const withAlif = key(word.replace(/\u0670/g, "\u0627"));
  return [...new Set([plain, withAlif].filter(Boolean))];
}

/** Letters (0621-064A, 066E-06D3, 06D5, 06EE-06FF), marks (064B-065F, 0670, 06D6-06ED, 08D3-08FF), tatweel. */
const ARABIC_WORD = /[ء-يً-ٟـٰٮ-ۓە-ۭۮ-ۿݐ-ݿࢠ-ࣉ࣓-ࣿ]+/;

/**
 * De-duplicate search terms with the SAME strict key the matcher uses, so
 * words the matcher treats as different (e.g. maa' and maa) stay separate.
 */
export function uniqueTerms(words: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of words) {
    const k = searchKeys(w)[0];
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(w);
  }
  return out;
}

export function findMentions(blocks: Block[], terms: string[]): Match[] {
  const keys = terms.map(searchKeys);
  const out: Match[] = [];
  blocks.forEach((b, bi) =>
    b.runs.forEach((r, ri) => {
      // Arabic "words": maximal runs of Arabic LETTERS and MARKS only, so
      // Arabic punctuation (\u060C \u061B \u061F \u06D4), digits and Latin punctuation split words.
      const wordRe = new RegExp(ARABIC_WORD.source, "g");
      let w: RegExpExecArray | null;
      while ((w = wordRe.exec(r.text))) {
        const ks = searchKeys(w[0]);
        const t = keys.findIndex((x) => x.some((k) => ks.includes(k)));
        if (t >= 0) out.push({ block: bi, run: ri, start: w.index, end: w.index + w[0].length, term: t });
      }
    }),
  );
  return out;
}
