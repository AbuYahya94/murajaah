/**
 * Content cache on Cloudflare Workers KV, with the same guarantees as the
 * in-process ContentCache (lib/content-cache.ts):
 *
 * - every entry stores its acquisition time (`t`, ms epoch) next to the value;
 * - FRESH (age < refreshAfter): served;
 * - STALE (refreshAfter <= age < maxAge): served, plus one background refresh
 *   per isolate (ctx.waitUntil) that rewrites the entry;
 * - EXPIRED (age >= maxAge): never served, whatever KV still holds. The request
 *   waits for a fresh copy; if the API cannot supply one, it fails closed;
 * - every write sets expirationTtl to the age limit, so KV itself deletes the
 *   entry by then even if nobody reads it (this replaces the sweep timer). KV
 *   cannot expire anything sooner than 60 s, so with a test limit under a
 *   minute the read-time age check is what enforces it.
 *
 * Single-flight is per isolate (an in-memory map of pending loads). Different
 * isolates or locations may fetch the same item at the same time: cross-isolate
 * de-duplication is best-effort, and KV is eventually consistent (a write can
 * take up to about 60 s to be visible everywhere).
 */

export interface KVLike {
  get(key: string, type: "json"): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface KvCacheOptions {
  kv: KVLike;
  refreshAfterMs: number;
  maxAgeMs: number;
  now?: () => number;
  /** Keeps a background refresh alive after the response (ctx.waitUntil on Workers). */
  waitUntil?: (p: Promise<unknown>) => void;
  /** Shared per isolate; pass the same map to every instance in an isolate. */
  inflight?: Map<string, Promise<unknown>>;
}

export interface Fetched<T> {
  value: T;
  fetchedAt: number;
}

interface Stored {
  v: unknown;
  t: number;
}

const KV_MIN_TTL_S = 60;

export class KvContentCache {
  private readonly kv: KVLike;
  private readonly refreshAfter: number;
  private readonly maxAge: number;
  private readonly now: () => number;
  private readonly waitUntil: (p: Promise<unknown>) => void;
  private readonly inflight: Map<string, Promise<unknown>>;

  constructor(o: KvCacheOptions) {
    if (o.refreshAfterMs >= o.maxAgeMs) throw new Error("refreshAfterMs must be below maxAgeMs");
    this.kv = o.kv;
    this.refreshAfter = o.refreshAfterMs;
    this.maxAge = o.maxAgeMs;
    this.now = o.now ?? Date.now;
    this.waitUntil = o.waitUntil ?? ((p) => void p.catch(() => {}));
    this.inflight = o.inflight ?? new Map();
  }

  async get<T>(key: string, load: () => Promise<T>): Promise<T> {
    return (await this.getEntry(key, load)).value;
  }

  async getEntry<T>(key: string, load: () => Promise<T>): Promise<Fetched<T>> {
    let stored: Stored | null = null;
    try {
      const raw = (await this.kv.get(key, "json")) as Stored | null;
      if (raw && typeof raw === "object" && typeof raw.t === "number" && "v" in raw) stored = raw;
    } catch {
      stored = null; // KV unavailable: go to the API, never to an older copy
    }
    if (stored) {
      const age = this.now() - stored.t;
      if (age >= 0 && age < this.maxAge) {
        if (age >= this.refreshAfter) this.waitUntil(this.load(key, load).catch(() => undefined));
        return { value: stored.v as T, fetchedAt: stored.t };
      }
      // At or past the limit (or from the future): never served.
    }
    return this.load(key, load);
  }

  /**
   * One fetch per key per isolate. The pending promise carries the value AND
   * its acquisition time, so every caller that joins it reports the same,
   * true fetchedAt (not the time it happened to join).
   */
  private load<T>(key: string, load: () => Promise<T>): Promise<Fetched<T>> {
    let p = this.inflight.get(key) as Promise<Fetched<T>> | undefined;
    if (!p) {
      p = (async () => {
        const value = await load();
        const fetchedAt = this.now();
        const ttl = Math.max(KV_MIN_TTL_S, Math.floor(this.maxAge / 1000));
        try {
          await this.kv.put(key, JSON.stringify({ v: value, t: fetchedAt } satisfies Stored), { expirationTtl: ttl });
        } catch {
          /* a failed write only costs a refetch next time */
        }
        return { value, fetchedAt };
      })().finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    return p;
  }
}

/**
 * The QF throttling cooldown, shared by every isolate through KV: after a 429
 * or Retry-After, other isolates fail fast until it ends.
 *
 * Best-effort across isolates: KV is eventually consistent (a write can take
 * about 60 s to be visible elsewhere, and reads may be cached), so another
 * isolate can miss a short cooldown or see it late. Within one isolate the
 * cooldown is strict (QfClient keeps its own deadline). A write never
 * shortens a deadline it can see: it keeps the later of the two.
 * Strongly consistent coordination would need a Durable Object; not used.
 */
export class KvCooldown {
  constructor(
    private readonly kv: KVLike,
    private readonly key = "qf:cooldown-until",
    private readonly now: () => number = Date.now,
  ) {}

  async get(): Promise<number> {
    try {
      const v = (await this.kv.get(this.key, "json")) as { until?: number } | null;
      return typeof v?.until === "number" ? v.until : 0;
    } catch {
      return 0;
    }
  }

  async set(until: number): Promise<void> {
    until = Math.max(until, await this.get()); // never shorten a visible deadline
    const seconds = Math.ceil((until - this.now()) / 1000);
    if (seconds <= 0) return;
    try {
      await this.kv.put(this.key, JSON.stringify({ until }), { expirationTtl: Math.max(KV_MIN_TTL_S, seconds) });
    } catch {
      /* the isolate-local cooldown still applies */
    }
  }
}
