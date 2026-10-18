# Deploying Murājaʿah

Nothing has been deployed. These notes cover what this architecture needs and which hosts fit it.

## What the app needs

- **One long-running Node.js process** (Node ≥ 22.13) running `pnpm build && pnpm start`.
  - The content cache (`lib/content-cache.ts`) lives in that process's memory.
  - A 15-minute timer sweeps it so nothing outlives the 6-day content limit, even when idle.
  - In-flight request coalescing and the QF throttling cooldown are also per process.
- **Memory.** Measured on this machine: about 220 MB resident after warming every page of surahs 1–2 plus the tafsir. A 512 MB instance is comfortable; 256 MB is too tight for Next.js.
- **Secrets as server environment variables:** `QF_CLIENT_ID`, `QF_CLIENT_SECRET`, `QF_ENV`. Optionally `QF_CHAPTERS`, and `NEXT_PUBLIC_SITE_URL` (absolute share-preview URLs). Never put secrets in `NEXT_PUBLIC_*`.
- **HTTPS**, which the privacy policy promises.
- **Outbound access** to `apis[-prelive].quran.foundation`, `[prelive-]oauth2.quran.foundation` and `verses.quran.com`.
- **No database or disk.** A restart simply starts with an empty cache. That is safe: it is the retention design.

## Recommended: one small always-on instance

Prices below were reported by third-party comparisons on 18 October 2026. Confirm them on each provider's own pricing page before choosing.

| Host | Fit | Cost (as reported) | Notes |
|---|---|---|---|
| **Fly.io** (one `shared-cpu-1x` machine, 512 MB, one region) | Very good | A few dollars a month. The 256 MB machine was reported at about $2.19/month after an October 2026 price change; 512 MB costs more. No ongoing free allowance for new accounts. | Set `min_machines_running = 1` and turn auto-stop off, so the cache and sweep timer stay alive. Put secrets in `fly secrets`. |
| **Render** (Starter web service) | Very good | Reported $7/month for an always-on Starter instance | The **free** tier spins down after 15 minutes idle and takes about a minute to wake. That works for a demo, but every wake-up is a cold cache (more QF requests, slower first page), and Render advises against free instances for production. |
| **Railway** (Hobby) | Good | Reported $5/month minimum, including $5 of usage credit | Simple Git deploys; one always-on service. |
| **A small VPS** (any provider) | Good, more work | Typically the lowest price for always-on | Run under systemd or Docker behind Caddy (automatic HTTPS). You own patching and restarts. |

For a portfolio demo that people will actually click, I would use **Fly.io (512 MB) or Render Starter**: always on, HTTPS by default, secrets management, and no code changes.

## Serverless (Vercel, Cloudflare): what would change

The app runs on Vercel or Cloudflare unchanged, but the cache design stops holding:

- **Each instance has its own short-lived memory.** Serverless instances are created and destroyed constantly, so the in-memory cache is mostly cold. Upstream requests to QF go up, which works against the request budget the report measures.
- **No long-lived timer.** The 15-minute sweep would not run reliably. Retention would still hold, because content is checked on every read and instances are short-lived, but it would no longer be the mechanism the report describes.
- **To do it properly,** move the cache to a shared store with TTL (Vercel KV/Upstash Redis, or Cloudflare KV/D1).
  - Store the acquisition time with each item and keep the 6-day hard limit, using a TTL of at most 6 days.
  - Keep cache keys free of tokens.
  - Coalescing would then need a lock or a "stale while revalidate" flag in the store.
- **Cloudflare Workers** would also need the OpenNext Cloudflare adapter and a check that Node APIs used here (`AsyncLocalStorage`, `Buffer`) are available with `nodejs_compat`.

**In short:** serverless is possible, but it needs a shared TTL cache to keep the request budget and retention story honest. A single small always-on process needs nothing.

## Checklist before going live

1. Production credentials from the QF Developer Console, then `QF_ENV=production`.
2. Fill the privacy-policy placeholders: hosting provider and its privacy link, log retention, hosting region, postal address.
3. Confirm the security commitments: MFA, secret rotation, Security Rule 6.9.
4. Set `NEXT_PUBLIC_SITE_URL`, then re-run `pnpm brand` so the share image matches.
5. Run `pnpm e2e` against real pre-live credentials.
