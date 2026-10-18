import { describe, expect, it } from "vitest";
import { ContentCache } from "@/lib/content-cache";

const DAY = 24 * 3600 * 1000;

function setup() {
  let now = 0;
  const cache = new ContentCache({ refreshAfterMs: DAY, maxAgeMs: 6 * DAY, now: () => now, maxEntries: 3 });
  let calls = 0;
  let fail = false;
  const load = () =>
    new Promise<string>((resolve, reject) => {
      calls++;
      const n = calls;
      queueMicrotask(() => (fail ? reject(new Error("API down")) : resolve(`v${n}`)));
    });
  return {
    cache,
    load,
    advance: (ms: number) => (now += ms),
    calls: () => calls,
    setFail: (f: boolean) => (fail = f),
  };
}

describe("ContentCache", () => {
  it("serves fresh items without calling the API again", async () => {
    const t = setup();
    expect(await t.cache.get("k", t.load)).toBe("v1");
    t.advance(DAY - 1);
    expect(await t.cache.get("k", t.load)).toBe("v1");
    expect(t.calls()).toBe(1);
  });

  it("coalesces concurrent misses into one request", async () => {
    const t = setup();
    const r = await Promise.all([t.cache.get("k", t.load), t.cache.get("k", t.load), t.cache.get("k", t.load)]);
    expect(r).toEqual(["v1", "v1", "v1"]);
    expect(t.calls()).toBe(1);
  });

  it("serves stale items once, refreshing in the background with one shared request", async () => {
    const t = setup();
    await t.cache.get("k", t.load);
    t.advance(DAY + 1);
    const r = await Promise.all([t.cache.get("k", t.load), t.cache.get("k", t.load)]);
    expect(r).toEqual(["v1", "v1"]);
    expect(t.calls()).toBe(2); // one background refresh, shared
    await new Promise((res) => setTimeout(res, 0));
    expect(await t.cache.get("k", t.load)).toBe("v2");
    expect(t.cache.ageOf("k")).toBe(0);
  });

  it("keeps the stale copy when a background refresh fails, but only until the age limit", async () => {
    const t = setup();
    await t.cache.get("k", t.load);
    t.setFail(true);
    t.advance(2 * DAY);
    expect(await t.cache.get("k", t.load)).toBe("v1");
    await new Promise((res) => setTimeout(res, 0));
    expect(t.cache.stats.failedRefreshes).toBe(1);
    t.advance(4 * DAY); // now exactly 6 days old
    await expect(t.cache.get("k", t.load)).rejects.toThrow("API down");
    expect(t.cache.ageOf("k")).toBeNull();
  });

  it("never serves an item at or past the age limit, even when the API recovers", async () => {
    const t = setup();
    await t.cache.get("k", t.load);
    t.advance(6 * DAY);
    expect(await t.cache.get("k", t.load)).toBe("v2");
    expect(t.cache.stats.expired).toBe(1);
  });

  it("purges expired items on every read, whatever the key", async () => {
    const t = setup();
    await t.cache.get("a", t.load);
    t.advance(6 * DAY);
    await t.cache.get("b", t.load);
    expect(t.cache.ageOf("a")).toBeNull();
  });

  it("evicts least recently used items beyond its size", async () => {
    const t = setup();
    for (const k of ["a", "b", "c"]) await t.cache.get(k, t.load);
    await t.cache.get("a", t.load); // touch a
    await t.cache.get("d", t.load);
    expect(t.cache.ageOf("b")).toBeNull();
    expect(t.cache.ageOf("a")).not.toBeNull();
  });

  it("purges idle content on a timer, with no reads at all", async () => {
    let now = 0;
    let tick: (() => void) | null = null;
    let unrefd = false;
    const cache = new ContentCache({
      refreshAfterMs: DAY,
      maxAgeMs: 6 * DAY,
      now: () => now,
      sweepEveryMs: 15 * 60 * 1000,
      setInterval: (fn) => {
        tick = fn;
        return { unref: () => (unrefd = true) };
      },
    });
    await cache.get("idle", async () => "v");
    expect(cache.size).toBe(1);
    now = 6 * DAY - 1;
    tick!();
    expect(cache.size).toBe(1);
    now = 6 * DAY;
    tick!(); // no get() between: the sweep alone must delete it
    expect(cache.size).toBe(0);
    expect(unrefd).toBe(true);
  });

  it("reports when the served copy was acquired, including a stale copy", async () => {
    const t = setup();
    expect((await t.cache.getEntry("k", t.load)).fetchedAt).toBe(0);
    t.advance(2 * DAY);
    const stale = await t.cache.getEntry("k", t.load);
    expect(stale).toEqual({ value: "v1", fetchedAt: 0 }); // served stale, so its true age travels with it
  });

  it("rejects a configuration whose refresh is not before the limit", () => {
    expect(() => new ContentCache({ refreshAfterMs: DAY, maxAgeMs: DAY })).toThrow();
  });
});
