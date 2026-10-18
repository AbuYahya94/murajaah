import { resolveConfig, type QfConfig } from "./config.ts";

export class QfError extends Error {
  readonly status: number | null;
  readonly path: string;
  constructor(message: string, status: number | null, path: string) {
    super(message);
    this.name = "QfError";
    this.status = status;
    this.path = path;
  }
}

type FetchLike = (input: string, init?: RequestInit & { next?: { revalidate?: number | false; tags?: string[] } }) => Promise<Response>;

export interface QfClientOptions {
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

export interface GetOptions {
  /** Next.js data-cache lifetime in seconds. Kept under the 7-day limit in QF's Developer Terms. */
  revalidate?: number;
}

const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504]);
const MAX_RETRY_AFTER_MS = 30_000;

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
  private queue: Array<() => void> = [];

  /** Network requests actually sent (not cache hits). Used for measurements. */
  readonly stats = { requests: 0, retries: 0, tokenRequests: 0 };

  constructor(opts: QfClientOptions = {}) {
    this.config = opts.config ?? resolveConfig();
    this.fetchImpl = opts.fetch ?? ((input, init) => fetch(input, init));
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = opts.now ?? Date.now;
    this.random = opts.random ?? Math.random;
    this.maxRetries = opts.maxRetries ?? 3;
    this.concurrency = opts.concurrency ?? 4;
    this.timeoutMs = opts.timeoutMs ?? 15_000;
  }

  async get<T>(path: string, params: Record<string, string | number | boolean | undefined> = {}, opts: GetOptions = {}): Promise<T> {
    const url = new URL(this.config.contentBase + path);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
    return this.withSlot(() => this.request<T>(url.toString(), path, opts));
  }

  private async request<T>(url: string, path: string, opts: GetOptions): Promise<T> {
    let refreshedToken = false;
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        const headers: Record<string, string> = { accept: "application/json" };
        if (this.config.mode !== "public") {
          headers["x-auth-token"] = await this.getToken();
          headers["x-client-id"] = this.config.clientId!;
        }
        this.stats.requests++;
        res = await this.fetchImpl(url, {
          headers,
          signal: AbortSignal.timeout(this.timeoutMs),
          ...(opts.revalidate !== undefined ? { next: { revalidate: opts.revalidate } } : {}),
        });
      } catch (err) {
        if (err instanceof QfError) throw err;
        if (attempt >= this.maxRetries) throw new QfError(`Network error for ${path}: ${(err as Error).message}`, null, path);
        await this.backoff(attempt, null);
        continue;
      }

      if (res.ok) return (await res.json()) as T;

      if (res.status === 401 && this.config.mode !== "public" && !refreshedToken) {
        refreshedToken = true;
        this.token = null;
        continue;
      }
      if (RETRYABLE.has(res.status) && attempt < this.maxRetries) {
        await this.backoff(attempt, res.headers.get("retry-after"));
        continue;
      }
      throw new QfError(`Quran API ${res.status} for ${path}`, res.status, path);
    }
  }

  private async backoff(attempt: number, retryAfter: string | null) {
    this.stats.retries++;
    let ms = Math.min(8_000, 400 * 2 ** attempt) * (0.5 + this.random() / 2);
    if (retryAfter) {
      const secs = Number(retryAfter);
      const fromHeader = Number.isFinite(secs) ? secs * 1000 : Date.parse(retryAfter) - this.now();
      if (Number.isFinite(fromHeader) && fromHeader > 0) ms = Math.min(MAX_RETRY_AFTER_MS, fromHeader);
    }
    await this.sleep(ms);
  }

  private async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt - 60_000 > this.now()) return this.token.value;
    this.tokenInFlight ??= this.fetchToken().finally(() => {
      this.tokenInFlight = null;
    });
    return this.tokenInFlight;
  }

  private async fetchToken(): Promise<string> {
    const { authBase, clientId, clientSecret } = this.config;
    this.stats.tokenRequests++;
    const res = await this.fetchImpl(`${authBase}/oauth2/token`, {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: "grant_type=client_credentials&scope=content",
      cache: "no-store",
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) throw new QfError(`OAuth2 token request failed (${res.status})`, res.status, "/oauth2/token");
    const body = (await res.json()) as { access_token: string; expires_in?: number };
    this.token = { value: body.access_token, expiresAt: this.now() + (body.expires_in ?? 3600) * 1000 };
    return body.access_token;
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
