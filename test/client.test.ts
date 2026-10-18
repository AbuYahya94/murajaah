import { describe, expect, it, vi } from "vitest";
import { QfClient, QfError } from "@/lib/qf/client";
import type { QfConfig } from "@/lib/qf/config";

const PUBLIC: QfConfig = { mode: "public", contentBase: "https://api.example/v4" };
const PRELIVE: QfConfig = { mode: "prelive", contentBase: "https://gw.example/content/api/v4", authBase: "https://auth.example", clientId: "cid", clientSecret: "secret" };

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function setup(config: QfConfig, responder: (url: string, init?: RequestInit) => Response | Promise<Response>, extra = {}) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const sleeps: number[] = [];
  let now = 1_000_000;
  const client = new QfClient({
    config,
    fetch: async (url, init) => {
      calls.push({ url, init });
      return responder(url, init);
    },
    sleep: async (ms) => {
      sleeps.push(ms);
      now += ms; // time passes while a request waits
    },
    now: () => now,
    random: () => 1,
    ...extra,
  });
  return { client, calls, sleeps, advance: (ms: number) => (now += ms) };
}

describe("QfClient (public endpoint)", () => {
  it("builds the URL and sends no auth headers", async () => {
    const { client, calls } = setup(PUBLIC, () => json({ ok: 1 }));
    await expect(client.get("/chapters", { language: "en", skip: undefined })).resolves.toEqual({ ok: 1 });
    expect(calls[0]!.url).toBe("https://api.example/v4/chapters?language=en");
    expect((calls[0]!.init!.headers as Record<string, string>)["x-auth-token"]).toBeUndefined();
  });

  it("lets framework control-flow errors through untouched", async () => {
    const control = Object.assign(new Error("dynamic usage"), { digest: "DYNAMIC_SERVER_USAGE" });
    const { client, calls } = setup(PUBLIC, () => {
      throw control;
    });
    await expect(client.get("/x")).rejects.toBe(control);
    expect(calls).toHaveLength(1);
  });

  it("retries 503 with exponential backoff, then succeeds", async () => {
    let n = 0;
    const { client, sleeps } = setup(PUBLIC, () => (++n < 3 ? json({}, 503) : json({ ok: 1 })));
    await expect(client.get("/x")).resolves.toEqual({ ok: 1 });
    expect(sleeps).toEqual([400, 800]);
    expect(client.stats.retries).toBe(2);
  });

  it("honors Retry-After on 429", async () => {
    let n = 0;
    const { client, sleeps } = setup(PUBLIC, () => (++n === 1 ? json({}, 429, { "retry-after": "2" }) : json({ ok: 1 })));
    await client.get("/x");
    expect(sleeps).toEqual([2000]);
  });

  it("waits the full Retry-After when it is within the cap", async () => {
    let n = 0;
    const { client, sleeps } = setup(PUBLIC, () => (++n === 1 ? json({}, 503, { "retry-after": "9" }) : json({ ok: 1 })));
    await client.get("/x");
    expect(sleeps).toEqual([9000]);
  });

  it("does not cut a long Retry-After short: fails at once and reports the wait", async () => {
    const { client, calls, sleeps } = setup(PUBLIC, () => json({}, 429, { "retry-after": "300" }));
    const err = (await client.get("/x").catch((e: unknown) => e)) as QfError;
    expect(err).toBeInstanceOf(QfError);
    expect(err.retryAfterMs).toBe(300_000);
    expect(calls).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });

  it("shares the cooldown: after Retry-After: 300, two immediate calls make zero upstream requests", async () => {
    const { client, calls, advance } = setup(PUBLIC, () => json({}, 429, { "retry-after": "300" }));
    await client.get("/x").catch(() => {});
    expect(calls).toHaveLength(1);
    const errs = (await Promise.all([client.get("/a").catch((e: unknown) => e), client.get("/b").catch((e: unknown) => e)])) as QfError[];
    expect(calls).toHaveLength(1);
    expect(errs.map((e) => e.retryAfterMs)).toEqual([300_000, 300_000]);
    advance(300_000);
    await client.get("/c").catch(() => {});
    expect(calls).toHaveLength(2);
  });

  it("a 429 without Retry-After still cools down for a default period", async () => {
    let n = 0;
    const { client, calls, advance } = setup(PUBLIC, () => (++n === 1 ? json({}, 429) : json({ ok: 1 })), { maxRetries: 0 });
    await client.get("/x").catch(() => {});
    await client.get("/y").catch(() => {});
    expect(calls).toHaveLength(1);
    advance(30_000);
    await expect(client.get("/z")).resolves.toEqual({ ok: 1 });
  });

  it("gives up after maxRetries with a typed error (5xx)", async () => {
    const { client, calls } = setup(PUBLIC, () => json({}, 503));
    const err = (await client.get("/x").catch((e: unknown) => e)) as QfError;
    expect(err).toBeInstanceOf(QfError);
    expect(err.status).toBe(503);
    expect(calls).toHaveLength(4);
  });

  it("a bare 429 is not hammered: the shared cooldown stops the retry", async () => {
    const { client, calls } = setup(PUBLIC, () => json({}, 429));
    const err = (await client.get("/x").catch((e: unknown) => e)) as QfError;
    expect(err.status).toBe(429);
    expect(calls).toHaveLength(1);
    expect(err.retryAfterMs).toBeGreaterThan(29_000);
  });

  it("does not retry other 4xx", async () => {
    const { client, calls } = setup(PUBLIC, () => json({}, 404));
    await expect(client.get("/x")).rejects.toMatchObject({ status: 404 });
    expect(calls).toHaveLength(1);
  });

  it("retries network errors", async () => {
    let n = 0;
    const { client } = setup(PUBLIC, () => {
      if (++n === 1) throw new TypeError("fetch failed");
      return json({ ok: 1 });
    });
    await expect(client.get("/x")).resolves.toEqual({ ok: 1 });
  });

  it("never exceeds the concurrency ceiling", async () => {
    let active = 0;
    let peak = 0;
    const { client } = setup(
      PUBLIC,
      async () => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 5));
        active--;
        return json({ ok: 1 });
      },
      { concurrency: 2 },
    );
    await Promise.all(Array.from({ length: 8 }, (_, i) => client.get(`/x${i}`)));
    expect(peak).toBe(2);
  });
});

describe("QfClient shared cooldown during retries (review 3)", () => {
  it("a request sleeping before its retry re-checks the cooldown another request set meanwhile", async () => {
    let now = 0;
    const urls: string[] = [];
    let wake: (() => void) | null = null;
    const client = new QfClient({
      config: PUBLIC,
      now: () => now,
      random: () => 1,
      sleep: (ms) =>
        new Promise<void>((r) => {
          wake = () => {
            now += ms;
            r();
          };
        }),
      fetch: async (url) => {
        urls.push(url);
        if (url.endsWith("/a")) return json({}, 503); // /a will back off ~400 ms
        return json({}, 429, { "retry-after": "300" }); // /b: QF says wait 5 minutes
      },
    });
    const a = client.get("/a").catch((e: unknown) => e as QfError);
    await new Promise((r) => setTimeout(r, 0)); // /a is now sleeping
    await client.get("/b").catch(() => {}); // sets the shared cooldown
    wake!(); // /a wakes after 400 ms
    const err = await a;
    expect(urls.filter((u) => u.endsWith("/a"))).toHaveLength(1); // no second upstream attempt
    expect(err).toBeInstanceOf(QfError);
    expect((err as QfError).retryAfterMs).toBeGreaterThan(299_000);
  });
});

describe("QfClient (client credentials)", () => {
  const responder = (tokens: string[]) => (url: string, init?: RequestInit) => {
    if (url.endsWith("/oauth2/token")) {
      return json({ access_token: tokens.shift() ?? "t-last", expires_in: 3600 });
    }
    const h = init?.headers as Record<string, string>;
    return h["x-auth-token"] === "expired" ? json({}, 401) : json({ token: h["x-auth-token"], client: h["x-client-id"] });
  };

  it("fetches one token for concurrent requests and sends both headers", async () => {
    const { client, calls } = setup(PRELIVE, responder(["t1"]));
    const res = await Promise.all([client.get("/a"), client.get("/b"), client.get("/c")]);
    expect(res).toEqual([
      { token: "t1", client: "cid" },
      { token: "t1", client: "cid" },
      { token: "t1", client: "cid" },
    ]);
    const tokenCalls = calls.filter((c) => c.url.endsWith("/oauth2/token"));
    expect(tokenCalls).toHaveLength(1);
    expect(tokenCalls[0]!.url).toBe("https://auth.example/oauth2/token");
    const init = tokenCalls[0]!.init!;
    expect(init.body).toBe("grant_type=client_credentials&scope=content");
    expect((init.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from("cid:secret").toString("base64")}`);
  });

  it("reuses the token until 60 s before expiry, then refreshes", async () => {
    const { client, advance } = setup(PRELIVE, responder(["t1", "t2"]));
    expect(await client.get("/a")).toMatchObject({ token: "t1" });
    advance(3_500_000);
    expect(await client.get("/a")).toMatchObject({ token: "t1" });
    advance(50_000);
    expect(await client.get("/a")).toMatchObject({ token: "t2" });
    expect(client.stats.tokenRequests).toBe(2);
  });

  it("refreshes once on 401 and retries", async () => {
    const { client } = setup(PRELIVE, responder(["expired", "t2"]));
    expect(await client.get("/a")).toMatchObject({ token: "t2" });
  });

  it("retries the token endpoint on 429 and 503, honoring Retry-After", async () => {
    let n = 0;
    const { client, sleeps } = setup(PRELIVE, (url, init) => {
      if (url.endsWith("/oauth2/token")) {
        n++;
        if (n === 1) return json({}, 429, { "retry-after": "2" });
        if (n === 2) return json({}, 503);
        return json({ access_token: "t3", expires_in: 3600 });
      }
      return json({ token: (init?.headers as Record<string, string>)["x-auth-token"] });
    });
    expect(await client.get("/a")).toEqual({ token: "t3" });
    expect(sleeps).toEqual([2000, 800]);
  });

  it("a throttled token endpoint makes content calls fail fast too", async () => {
    const { client, calls } = setup(PRELIVE, (url) => (url.endsWith("/oauth2/token") ? json({}, 429, { "retry-after": "120" }) : json({ ok: 1 })));
    await client.get("/a").catch(() => {});
    const before = calls.length;
    const err = (await client.get("/b").catch((e: unknown) => e)) as QfError;
    expect(calls.length).toBe(before);
    expect(err.retryAfterMs).toBe(120_000);
  });

  it("surfaces a failed token request", async () => {
    const { client } = setup(PRELIVE, (url) => (url.endsWith("/oauth2/token") ? json({}, 400) : json({})));
    await expect(client.get("/a")).rejects.toMatchObject({ status: 400 });
  });
});

describe("QfClient shared cooldown during token acquisition (review 4)", () => {
  it("re-checks the cooldown after awaiting the token, before the content fetch", async () => {
    const now = 0;
    const urls: string[] = [];
    let releaseToken: (() => void) | null = null;
    const client = new QfClient({
      config: PRELIVE,
      now: () => now,
      random: () => 1,
      sleep: async () => {},
      fetch: async (url) => {
        urls.push(url);
        if (url.endsWith("/oauth2/token")) {
          await new Promise<void>((r) => (releaseToken = r));
          return json({ access_token: "t1", expires_in: 3600 });
        }
        return json({ ok: 1 });
      },
    });
    const a = client.get("/a").catch((e: unknown) => e);
    await new Promise((r) => setTimeout(r, 0)); // /a is awaiting the token
    // Meanwhile another, already-authenticated request was told by QF to wait 5 minutes.
    (client as unknown as { cooldownUntil: number }).cooldownUntil = now + 300_000;
    releaseToken!();
    const err = await a;
    expect(err).toBeInstanceOf(QfError);
    expect(urls.filter((u) => !u.endsWith("/oauth2/token"))).toEqual([]);
  });
});

vi.restoreAllMocks();
