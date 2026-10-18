/**
 * In-process content cache with a hard age limit.
 *
 * Quran Foundation's Developer Terms do not allow content to be cached or
 * stored for longer than one week. This cache records when each item was
 * acquired from the API and enforces, in code:
 *
 * - FRESH   (age < refreshAfter): served.
 * - STALE   (refreshAfter <= age < maxAge): served, and one background refresh
 *           starts; concurrent readers share it until it settles.
 * - EXPIRED (age >= maxAge): purged and never served. The request waits for a
 *           fresh copy; if the API cannot provide one, it FAILS CLOSED with an
 *           error instead of serving old content.
 *
 * Concurrent misses for the same key share one in-flight request.
 *
 * Expiry does not depend on traffic: a periodic sweep (timer unref'd, so it
 * never keeps the process alive) purges anything at or past the limit even if
 * nobody reads it. This in-memory map is the only place content is stored;
 * nothing is written to disk, so a restart starts empty.
 */

export interface ContentCacheOptions {
  refreshAfterMs: number;
  maxAgeMs: number;
  maxEntries?: number;
  now?: () => number;
  /** Run purge() this often without any reads. Omit to disable (tests). */
  sweepEveryMs?: number;
  /** Injected for tests. */
  setInterval?: (fn: () => void, ms: number) => { unref?: () => void };
}

interface Entry {
  value: unknown;
  fetchedAt: number;
}

export class ContentCache {
  private readonly entries = new Map<string, Entry>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly refreshAfter: number;
  private readonly maxAge: number;
  private readonly maxEntries: number;
  private readonly now: () => number;
  readonly stats = { hits: 0, staleHits: 0, misses: 0, expired: 0, loads: 0, failedRefreshes: 0 };

  constructor(opts: ContentCacheOptions) {
    if (opts.refreshAfterMs >= opts.maxAgeMs) throw new Error("refreshAfterMs must be below maxAgeMs");
    this.refreshAfter = opts.refreshAfterMs;
    this.maxAge = opts.maxAgeMs;
    this.maxEntries = opts.maxEntries ?? 1000;
    this.now = opts.now ?? Date.now;
    this.purge(); // nothing is restored on startup, but purge regardless
    if (opts.sweepEveryMs) {
      const every = opts.setInterval ?? ((fn, ms) => setInterval(fn, ms));
      const timer = every(() => this.purge(), opts.sweepEveryMs);
      timer.unref?.();
    }
  }

  /** Number of items held (for tests and diagnostics). */
  get size(): number {
    return this.entries.size;
  }

  async get<T>(key: string, load: () => Promise<T>): Promise<T> {
    return (await this.getEntry(key, load)).value;
  }

  /** Like get(), plus when the served copy was acquired from the API. */
  async getEntry<T>(key: string, load: () => Promise<T>): Promise<{ value: T; fetchedAt: number }> {
    this.purge();
    const e = this.entries.get(key);
    if (e) {
      const age = this.now() - e.fetchedAt;
      // Touch for LRU order.
      this.entries.delete(key);
      this.entries.set(key, e);
      if (age < this.refreshAfter) {
        this.stats.hits++;
        return { value: e.value as T, fetchedAt: e.fetchedAt };
      }
      this.stats.staleHits++;
      this.load(key, load).catch(() => {
        this.stats.failedRefreshes++;
      });
      return { value: e.value as T, fetchedAt: e.fetchedAt };
    }
    this.stats.misses++;
    const value = await this.load(key, load);
    return { value, fetchedAt: this.entries.get(key)?.fetchedAt ?? this.now() };
  }

  /** Age in ms of a cached item, or null. For diagnostics and tests. */
  ageOf(key: string): number | null {
    const e = this.entries.get(key);
    return e ? this.now() - e.fetchedAt : null;
  }

  /** Remove everything at or past the age limit. Runs on every read. */
  purge() {
    const now = this.now();
    for (const [k, e] of this.entries) {
      if (now - e.fetchedAt >= this.maxAge) {
        this.entries.delete(k);
        this.stats.expired++;
      }
    }
  }

  private load<T>(key: string, load: () => Promise<T>): Promise<T> {
    let p = this.inflight.get(key) as Promise<T> | undefined;
    if (!p) {
      this.stats.loads++;
      p = load()
        .then((value) => {
          this.entries.delete(key);
          this.entries.set(key, { value, fetchedAt: this.now() });
          while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value!);
          return value;
        })
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    return p;
  }
}
