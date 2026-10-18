import { describe, expect, it } from "vitest";
import { availableChapters, parseKey } from "@/lib/scope";
import { audioUrl, resolveConfig } from "@/lib/qf/config";

describe("scope", () => {
  it("defaults to the pre-live dataset (1 and 2)", () => {
    expect(availableChapters({})).toEqual([1, 2]);
  });
  it("parses lists and ranges, ignoring junk", () => {
    expect(availableChapters({ QF_CHAPTERS: "1-3, 112, 200, x" })).toEqual([1, 2, 3, 112]);
  });
  it("parses verse keys", () => {
    expect(parseKey("2:255")).toEqual({ chapter: 2, verse: 255 });
    expect(parseKey("115:1")).toBeNull();
    expect(parseKey("2:0")).toBeNull();
    expect(parseKey("2-255")).toBeNull();
  });
});

describe("config", () => {
  it("uses the public endpoint without credentials", () => {
    expect(resolveConfig({})).toEqual({ mode: "public", contentBase: "https://api.quran.com/api/v4" });
  });
  it("uses pre-live by default with credentials, production on request", () => {
    const pre = resolveConfig({ QF_CLIENT_ID: "id", QF_CLIENT_SECRET: "s" });
    expect(pre.mode).toBe("prelive");
    expect(pre.contentBase).toBe("https://apis-prelive.quran.foundation/content/api/v4");
    expect(pre.authBase).toBe("https://prelive-oauth2.quran.foundation");
    const prod = resolveConfig({ QF_CLIENT_ID: "id", QF_CLIENT_SECRET: "s", QF_ENV: "production" });
    expect(prod.contentBase).toBe("https://apis.quran.foundation/content/api/v4");
  });
  it("honors a content-base override (measurement proxy)", () => {
    expect(resolveConfig({ QF_CONTENT_BASE: "http://localhost:9999/" }).contentBase).toBe("http://localhost:9999");
  });
  it("makes audio URLs absolute", () => {
    expect(audioUrl("Alafasy/mp3/001001.mp3")).toBe("https://verses.quran.com/Alafasy/mp3/001001.mp3");
    expect(audioUrl("//cdn.example/x.mp3")).toBe("https://cdn.example/x.mp3");
    expect(audioUrl("https://cdn.example/x.mp3")).toBe("https://cdn.example/x.mp3");
  });
});
