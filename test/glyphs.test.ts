import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The UI face (Figtree, latin + latin-ext subsets) lacks some transliteration
 * characters (ʿ U+02BF, ḥ U+1E25, ĥ U+0125...). Any of them in UI source would
 * silently pull in a system font for one glyph. Arabic belongs in [lang=ar]
 * runs only, which use the Qur'an font.
 */
const ROOTS = ["app", "components"];
const ALLOWED_EXTRA = new Set([..."āīūĀĪŪ‘’“”–—·…×"]); // checked against the shipped Figtree subsets

function* files(dir: string): Generator<string> {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(tsx?|css)$/.test(f)) yield p;
  }
}

describe("UI glyph coverage", () => {
  it("uses only characters the UI font provides (or Arabic)", () => {
    const bad: string[] = [];
    for (const root of ROOTS) {
      for (const f of files(root)) {
        for (const ch of readFileSync(f, "utf8")) {
          const c = ch.codePointAt(0)!;
          if (c < 0x80 || ALLOWED_EXTRA.has(ch) || (c >= 0x0600 && c <= 0x06ff)) continue;
          bad.push(`${f}: U+${c.toString(16).toUpperCase().padStart(4, "0")} ${ch}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
