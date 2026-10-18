import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { QfClient } from "@/lib/qf/client";
import { getChapterTranslation, getVerses, plainText, toVerse } from "@/lib/qf/content";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

function recorded(map: Record<string, string>) {
  const urls: string[] = [];
  const client = new QfClient({
    config: { mode: "public", contentBase: "https://api.example/v4" },
    fetch: async (url) => {
      urls.push(url);
      const hit = Object.entries(map).find(([k]) => url.includes(k));
      return hit ? new Response(hit[1], { status: 200 }) : new Response("{}", { status: 404 });
    },
    sleep: async () => {},
  });
  return { client, urls };
}

describe("content mapping", () => {
  it("keeps word positions and API text, separating the end marker", () => {
    const raw = JSON.parse(fixture("verses-block.json"));
    expect(toVerse(raw.verses[1])).toEqual({
      key: "2:2",
      n: 2,
      chapter: 2,
      page: 2,
      words: [
        { p: 1, t: "w2-2-1" },
        { p: 2, t: "w2-2-2" },
      ],
      end: "e2",
    });
  });

  it("fetches aligned blocks of 50 and filters to the range", async () => {
    const { client, urls } = recorded({ "/verses/by_chapter/2": fixture("verses-block.json") });
    const vs = await getVerses(2, 2, 2, client);
    expect(vs.map((v) => v.key)).toEqual(["2:2"]);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("per_page=50");
    expect(urls[0]).toContain("page=1");
    expect(urls[0]).toContain("word_fields=text_qpc_hafs");
  });

  it("requests two blocks when a range crosses a boundary", async () => {
    const { client, urls } = recorded({ "/verses/by_chapter/2": fixture("verses-block.json") });
    await getVerses(2, 49, 51, client);
    expect(urls.map((u) => new URL(u).searchParams.get("page"))).toEqual(["1", "2"]);
  });

  it("reduces translation HTML to plain text", async () => {
    const { client } = recorded({ "/quran/translations/20": fixture("translations.json") });
    const t = await getChapterTranslation(2, 20, client);
    expect(t.texts).toEqual(["First line.", 'Second "quoted" line & more']);
    expect(t.name).toBe("Example Translation");
    expect(plainText("<b>a</b>&nbsp;b")).toBe("a b");
  });
});
