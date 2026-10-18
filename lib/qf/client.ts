import { resolveConfig, type QfConfig } from "./config.ts";

export class QfError extends Error {
  readonly status: number | null;
  readonly path: string;
  /** Set when the API asked us to wait longer than we are willing to block a request. */
  readonly retryAfterMs: number | null;
  constructor(message: string, status: number | null, path: string, retryAfterMs: number | null = null) {
    super(message);
    this.name = "QfError";
    this.status = status;
    this.path = path;
    this.retryAfterMs = retryAfterMs;
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** A cooldown shared across isolates (Workers KV); see lib/kv-cache.ts KvCooldown. */
export interface SharedCooldown {
  get(): Promise<number>;
  set(until: number): Promise<void>;
}

export interface QfClientOptions {
  /** Share the throttling cooldown beyond this instance (e.g. all Workers isolates). Read per call. */
  sharedCooldown?: () => SharedCooldown | null;
  config?: QfConfig;
  fetch?: FetchLike;
  /** Injected for tests so backoff never really waits. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  random?: () => number;
  maxRetries?: number;
  /** Max requests in flight at once; a polite ceiling well under any quota. */
  concurrency?: number;
  timeoutMs?: number;
}

const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504]);
/**
 * The longest Retry-After we will wait inside a request. A longer one is not
 * cut short (that would just be rejected again): the request fails at once
 * with QfError.retryAfterMs so the UI can say how long to wait.
 */
export const MAX_RETRY_AFTER_MS = 10_000;
/** Cooldown after a 429 that carries no Retry-After. */
export const DEFAULT_429_COOLDOWN_MS = 30_000;

/**
 * Small typed client for the Quran Foundation Content API (and the public v4
 * endpoint, which shares routes and shapes).
 *
 * - OAuth2 client_credentials token, cached until 60 s before expiry, fetched
 *   once even under concurrent calls; refreshed once on a 401.
 * - Retries with exponential backoff + jitter on network errors, 429 and 5xx;
 *   honors Retry-After.
 * - A concurrency gate so a cold cache cannot burst the API.
 */
export class QfClient {
  readonly config: QfConfig;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly maxRetries: number;
  private readonly concurrency: number;
  private readonly timeoutMs: number;

  private token: { value: string; expiresAt: number } | null = null;
  private tokenInFlight: Promise<string> | null = null;
  private active = 0;
  /**
   * Shared across every request on this client (one per server process):
   * after QF says "wait" (429, or Retry-After), all content and token calls
   * fail fast until this time, without contacting QF.
   */
  private cooldownUntil = 0;
  private readonly sharedCooldown: () => SharedCooldown | null;
  private get shared(): SharedCooldown | null {
    try {
      return this.sharedCooldown();
    } catch {
      return null;
    }
  }
  private queue: Array<() => void> = [];

  /** Network requests actually sent (not cache hits). Used for measurements. */
  readonly stats = { requests: 0, retries: 0, tokenRequests: 0, cooledDown: 0 };

  constructor(opts: QfClientOptions = {}) {
    this.config = opts.config ?? resolveConfig();
    this.fetchImpl = opts.fetch ?? ((input, init) => fetch(input, init));
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = opts.now ?? Date.now;
    this.random = opts.random ?? Math.random;
    this.maxRetries = opts.maxRetries ?? 3;
    this.concurrency = opts.concurrency ?? 4;
    this.timeoutMs = opts.timeoutMs ?? 15_000;
    this.sharedCooldown = opts.sharedCooldown ?? (() => null);
  }

  /**
   * GET a content route. Caching is deliberately not done here: the caller
   * (lib/cached.ts) caches by route + params, so rotating access tokens never
   * become part of a cache key.
   */
  async get<T>(path: string, params: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
    const url = new URL(this.config.contentBase + path);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
    return this.withSlot(() => this.request<T>(url.toString(), path));
  }

  /** Fail fast while QF's requested wait is in effect (this isolate's, or one shared through KV). */
  private async checkCooldown(path: string) {
    if (this.shared) {
      const until = await this.shared.get();
      if (until > this.cooldownUntil) this.cooldownUntil = until;
    }
    const left = this.cooldownUntil - this.now();
    if (left > 0) {
      this.stats.cooledDown++;
      throw new QfError(`Quran API asked us to wait; ${Math.ceil(left / 1000)} s left (${path})`, 429, path, left);
    }
  }

  /**
   * Remember QF's requested wait for everyone. The shared (KV) write is
   * awaited before the request goes on to retry or throw, so the Workers
   * runtime cannot cancel it when the response ends; a failed write never
   * fails the request (this isolate's cooldown still applies).
   */
  private async noteThrottle(res: Response) {
    const asked = this.retryAfter(res.headers.get("retry-after"));
    const wait = asked ?? (res.status === 429 ? DEFAULT_429_COOLDOWN_MS : null);
    if (wait !== null) {
      this.cooldownUntil = Math.max(this.cooldownUntil, this.now() + wait);
      try {
        await this.shared?.set(this.cooldownUntil);
      } catch {
        /* best-effort across isolates */
      }
    }
  }

  private async request<T>(url: string, path: string): Promise<T> {
    let refreshedToken = false;
    for (let attempt = 0; ; attempt++) {
      // Before EVERY upstream attempt, including retries after sleeping: another
      // request may have been told to wait meanwhile. (A request that waited out
      // its own Retry-After finds the cooldown already over.)
      await this.checkCooldown(path);
      let res: Response;
      try {
        const headers: Record<string, string> = { accept: "application/json" };
        if (this.config.mode !== "public") {
          headers["x-auth-token"] = await this.getToken();
          headers["x-client-id"] = this.config.clientId!;
          // The token await can take a while; another request may have been told to wait meanwhile.
          await this.checkCooldown(path);
        }
        this.stats.requests++;
        res = await this.fetchImpl(url, { headers, signal: AbortSignal.timeout(this.timeoutMs) });
      } catch (err) {
        // Typed errors and framework control-flow errors (they carry a digest) pass through untouched.
        if (err instanceof QfError || (err && typeof err === "object" && "digest" in err)) throw err;
        if (attempt >= this.maxRetries) throw new QfError(`Network error for ${path}: ${(err as Error).message}`, null, path);
        await this.backoff(attempt, null, path);
        continue;
      }

      if (res.ok) return (await res.json()) as T;

      if (res.status === 429 || res.headers.has("retry-after")) await this.noteThrottle(res);
      if (res.status === 401 && this.config.mode !== "public" && !refreshedToken) {
        refreshedToken = true;
        this.token = null;
        continue;
      }
      if (RETRYABLE.has(res.status) && attempt < this.maxRetries) {
        await this.backoff(attempt, res.headers.get("retry-after"), path, res.status);
        continue;
      }
      throw new QfError(`Quran API ${res.status} for ${path}`, res.status, path, this.retryAfter(res.headers.get("retry-after")));
    }
  }

  /** Retry-After (seconds or HTTP date) in ms, or null. */
  private retryAfter(header: string | null): number | null {
    if (!header) return null;
    const secs = Number(header);
    const ms = Number.isFinite(secs) ? secs * 1000 : Date.parse(header) - this.now();
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }

  /** Wait before a retry: Retry-After exactly when given (up to the cap), else exponential backoff with jitter. */
  private async backoff(attempt: number, retryAfter: string | null, path = "", status: number | null = null) {
    const asked = this.retryAfter(retryAfter);
    if (asked !== null && asked > MAX_RETRY_AFTER_MS) {
      throw new QfError(`Quran API asked to wait ${Math.ceil(asked / 1000)} s for ${path}`, status, path, asked);
    }
    this.stats.retries++;
    await this.sleep(asked ?? Math.min(8_000, 400 * 2 ** attempt) * (0.5 + this.random() / 2));
  }

  private async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt - 60_000 > this.now()) return this.token.value;
    this.tokenInFlight ??= this.fetchToken().finally(() => {
      this.tokenInFlight = null;
    });
    return this.tokenInFlight;
  }

  /** client_credentials token, with the same retry policy as content calls (network errors, 429, 5xx, Retry-After). */
  private async fetchToken(): Promise<string> {
    const { authBase, clientId, clientSecret } = this.config;
    const path = "/oauth2/token";
    for (let attempt = 0; ; attempt++) {
      await this.checkCooldown(path);
      let res: Response;
      try {
        this.stats.tokenRequests++;
        res = await this.fetchImpl(`${authBase}${path}`, {
          method: "POST",
          headers: {
            authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
            "content-type": "application/x-www-form-urlencoded",
            accept: "application/json",
          },
          body: "grant_type=client_credentials&scope=content",
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (err) {
        if (err instanceof QfError || (err && typeof err === "object" && "digest" in err)) throw err;
        if (attempt >= this.maxRetries) throw new QfError(`Network error for ${path}: ${(err as Error).message}`, null, path);
        await this.backoff(attempt, null, path);
        continue;
      }
      if (res.status === 429 || res.headers.has("retry-after")) await this.noteThrottle(res);
      if (res.ok) {
        const body = (await res.json()) as { access_token: string; expires_in?: number };
        this.token = { value: body.access_token, expiresAt: this.now() + (body.expires_in ?? 3600) * 1000 };
        return body.access_token;
      }
      if (RETRYABLE.has(res.status) && attempt < this.maxRetries) {
        await this.backoff(attempt, res.headers.get("retry-after"), path, res.status);
        continue;
      }
      throw new QfError(`OAuth2 token request failed (${res.status})`, res.status, path, this.retryAfter(res.headers.get("retry-after")));
    }
  }

  private async withSlot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.concurrency) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }
}
