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

  async getEntry<T>(key: string, load: () => Promise<T>): Promise<{ value: T; fetchedAt: number }> {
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
    const value = await this.load(key, load);
    return { value, fetchedAt: this.lastFetchedAt.get(key) ?? this.now() };
  }

  private readonly lastFetchedAt = new Map<string, number>();

  private load<T>(key: string, load: () => Promise<T>): Promise<T> {
    let p = this.inflight.get(key) as Promise<T> | undefined;
    if (!p) {
      p = (async () => {
        const value = await load();
        const t = this.now();
        this.lastFetchedAt.set(key, t);
        const ttl = Math.max(KV_MIN_TTL_S, Math.floor(this.maxAge / 1000));
        try {
          await this.kv.put(key, JSON.stringify({ v: value, t } satisfies Stored), { expirationTtl: ttl });
        } catch {
          /* a failed write only costs a refetch next time */
        }
        return value;
      })().finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    return p;
  }
}

/**
 * The QF throttling cooldown, shared by every isolate through KV: after a 429
 * or Retry-After, all isolates fail fast until it ends.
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
    const seconds = Math.ceil((until - this.now()) / 1000);
    if (seconds <= 0) return;
    try {
      await this.kv.put(this.key, JSON.stringify({ until }), { expirationTtl: Math.max(KV_MIN_TTL_S, seconds) });
    } catch {
      /* the isolate-local cooldown still applies */
    }
  }
}
