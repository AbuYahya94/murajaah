import { describe, expect, it } from "vitest";
import { KvContentCache, KvCooldown, type KVLike } from "@/lib/kv-cache";
import { QfClient, QfError } from "@/lib/qf/client";

const DAY = 24 * 3600 * 1000;

/** In-memory stand-in for Workers KV that honours expirationTtl against a fake clock. */
class FakeKV implements KVLike {
  store = new Map<string, { value: string; expiresAt: number | null }>();
  puts: Array<{ key: string; ttl?: number }> = [];
  constructor(private readonly now: () => number) {}
  async get(key: string) {
    const e = this.store.get(key);
    if (!e) return null;
    if (e.expiresAt !== null && this.now() >= e.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return JSON.parse(e.value);
  }
  async put(key: string, value: string, opts?: { expirationTtl?: number }) {
    this.puts.push({ key, ttl: opts?.expirationTtl });
    this.store.set(key, { value, expiresAt: opts?.expirationTtl ? this.now() + opts.expirationTtl * 1000 : null });
  }
}

function setup() {
  let now = 1_000_000;
  const kv = new FakeKV(() => now);
  const waits: Promise<unknown>[] = [];
  const inflight = new Map<string, Promise<unknown>>();
  const make = () => new KvContentCache({ kv, refreshAfterMs: DAY, maxAgeMs: 6 * DAY, now: () => now, waitUntil: (p) => waits.push(p), inflight });
  let calls = 0;
  let fail = false;
  const load = async () => {
    calls++;
    if (fail) throw new Error("API down");
    return `v${calls}`;
  };
  return { kv, make, load, waits, advance: (ms: number) => (now += ms), calls: () => calls, setFail: (f: boolean) => (fail = f) };
}

describe("KvContentCache", () => {
  it("stores the acquisition time with the value and a TTL equal to the age limit", async () => {
    const t = setup();
    const e = await t.make().getEntry("k", t.load);
    expect(e).toEqual({ value: "v1", fetchedAt: 1_000_000 });
    expect(t.kv.puts).toEqual([{ key: "k", ttl: 6 * 24 * 3600 }]);
    expect(await t.kv.get("k")).toEqual({ v: "v1", t: 1_000_000 });
  });

  it("serves fresh entries from KV across instances (isolates) without calling the API", async () => {
    const t = setup();
    await t.make().getEntry("k", t.load);
    t.advance(DAY - 1);
    expect(await t.make().get("k", t.load)).toBe("v1");
    expect(t.calls()).toBe(1);
  });

  it("serves a stale entry once and refreshes it in the background (waitUntil), single-flight per isolate", async () => {
    const t = setup();
    await t.make().getEntry("k", t.load);
    t.advance(DAY + 1);
    const c = t.make();
    const [a, b] = await Promise.all([c.getEntry("k", t.load), c.getEntry("k", t.load)]);
    expect([a.value, b.value]).toEqual(["v1", "v1"]);
    expect(a.fetchedAt).toBe(1_000_000); // its true age travels with it
    await Promise.all(t.waits);
    expect(t.calls()).toBe(2);
    expect(await t.make().get("k", t.load)).toBe("v2");
  });

  it("never serves an entry at or past the age limit, even if KV still holds it, and fails closed when the API is down", async () => {
    const t = setup();
    // Simulate an entry KV did not expire (e.g. a longer TTL from a test limit): its stored time is what counts.
    await t.kv.put("k", JSON.stringify({ v: "old", t: 1_000_000 }));
    t.advance(6 * DAY);
    t.setFail(true);
    await expect(t.make().get("k", t.load)).rejects.toThrow("API down");
    t.setFail(false);
    expect(await t.make().get("k", t.load)).toBe("v2");
  });

  it("is deleted by KV's TTL without any reads (replaces the sweep timer)", async () => {
    const t = setup();
    await t.make().getEntry("k", t.load);
    t.advance(6 * DAY);
    expect(await t.kv.get("k")).toBeNull();
  });

  it("treats a KV read failure as a miss (goes to the API, never to an older copy)", async () => {
    const t = setup();
    const broken: KVLike = { get: async () => Promise.reject(new Error("KV down")), put: async () => {} };
    const c = new KvContentCache({ kv: broken, refreshAfterMs: DAY, maxAgeMs: 6 * DAY });
    expect(await c.get("k", t.load)).toBe("v1");
  });
});

describe("shared throttling cooldown through KV", () => {
  it("a Retry-After seen by one isolate makes another isolate fail fast with zero upstream requests", async () => {
    let now = 0;
    const kv = new FakeKV(() => now);
    const urls: string[] = [];
    const cooldown = new KvCooldown(kv, "qf:cooldown-until", () => now);
    const isolate = () =>
      new QfClient({
        config: { mode: "public", contentBase: "https://api.example/v4" },
        now: () => now,
        sleep: async () => {},
        sharedCooldown: () => cooldown,
        fetch: async (url) => {
          urls.push(url);
          return new Response("{}", { status: 429, headers: { "retry-after": "300" } });
        },
      });
    await isolate().get("/a").catch(() => {});
    await new Promise((r) => setTimeout(r, 0)); // let the KV write settle
    const err = (await isolate().get("/b").catch((e: unknown) => e)) as QfError;
    expect(urls).toHaveLength(1);
    expect(err.retryAfterMs).toBe(300_000);
    expect(kv.puts.at(-1)?.ttl).toBe(300);
    now += 300_000;
    await isolate().get("/c").catch(() => {});
    expect(urls).toHaveLength(2);
  });
});

describe("review 10", () => {
  it("callers that join a pending fetch get the same, true acquisition time", async () => {
    // A clock that moves on every reading, so any second reading shows up.
    let tick = 0;
    const now = () => ++tick * 1000;
    const kv = new FakeKV(now);
    const inflight = new Map<string, Promise<unknown>>();
    const make = () => new KvContentCache({ kv, refreshAfterMs: DAY, maxAgeMs: 6 * DAY, now, inflight });
    let release!: (v: string) => void;
    const slow = () => new Promise<string>((r) => (release = r));
    const first = make().getEntry("k", slow); // one isolate, two request-scoped instances
    const second = make().getEntry("k", slow);
    await new Promise((r) => setTimeout(r, 0));
    release("v");
    const [a, b] = await Promise.all([first, second]);
    expect(a.value).toBe("v");
    expect(b).toEqual(a); // same acquisition time for every caller of one fetch
  });

  it("the shared cooldown never shortens a deadline it can see", async () => {
    const now = 0;
    const kv = new FakeKV(() => now);
    const c = new KvCooldown(kv, "qf:cooldown-until", () => now);
    await c.set(300_000);
    await c.set(30_000);
    expect(await c.get()).toBe(300_000);
  });

  it("the cooldown write is finished before a throttled request throws", async () => {
    let written = false;
    const client = new QfClient({
      config: { mode: "public", contentBase: "https://api.example/v4" },
      sleep: async () => {},
      sharedCooldown: () => ({
        get: async () => 0,
        set: () => new Promise<void>((r) => setTimeout(() => ((written = true), r()), 20)),
      }),
      fetch: async () => new Response("{}", { status: 429, headers: { "retry-after": "300" } }),
    });
    await client.get("/x").catch(() => {});
    expect(written).toBe(true);
  });
});
