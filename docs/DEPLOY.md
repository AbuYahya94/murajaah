# Deploying Murājaʿah to Cloudflare Workers

Live at **https://murajaah.inheritingislam.com**, a Worker on the Cloudflare account that holds the inheritingislam.com zone.

## How it runs

- **Runtime.** Next.js 16 runs on Cloudflare Workers through the OpenNext adapter (`@opennextjs/cloudflare` 1.20.12, `wrangler` 4.151.1, both pinned). Config is in `wrangler.jsonc` and `open-next.config.ts`.
- **Content cache: Workers KV** (binding `CONTENT_CACHE`, `lib/kv-cache.ts`).
  - Each entry stores its acquisition time.
  - Entries are refreshed in the background after 1 day (`ctx.waitUntil`).
  - An entry is **never served at or past 6 days**, whatever KV holds. If no fresh copy can be fetched, the page shows an error instead of old content.
  - Every write sets `expirationTtl` = 6 days, so KV deletes entries even if nobody reads them. This replaces the Node sweep timer.
- **De-duplication.** Single-flight is per isolate. De-duplication across isolates is best-effort, and KV is eventually consistent (writes can take about 60 s to appear everywhere).
- **QF throttling cooldown.** Shared by all isolates through KV, with TTL = the requested wait.
- **OAuth token.** Cached per isolate, in memory only. It is never written to KV, logged or exposed.
- **Browser side.** Pages carry the content's acquisition time and stop showing it at the same limit (`components/ContentAge.tsx`).
- **No ISR.** No incremental cache or R2 is used: content pages render per request.
- **Logs.** Workers Logs are on for errors only (`invocation_logs: false`), so request URLs, which contain verse references, are not logged per request.

## Measured locally (`wrangler dev`: workerd and local KV)

| | Value | Workers limit |
|---|---|---|
| Upload size (dry run) | 5,571 KiB raw, **1,151 KiB gzip** | 3 MB gzip on Free, 10 MB on Paid: fits both |
| Warm page, total time (KV hit) | 21–49 ms | |
| Cold page (empty KV, upstream fetch) | 34–522 ms; 522 ms is Al-Baqarah page 1, which also loads the whole surah for the "Similar" chips | |
| Heaviest CPU step | Whole-surah similarity for Al-Baqarah: about 50 ms (Node; it was about 1.2 s before this port optimized it) | Free: 10 ms CPU per request, so too small. Paid: 30 s default |
| Upstream requests, 7-screen session | 17 cold, **0 warm** (`docs/measurements-cf.json`) | |

Local `wrangler dev` cannot report billed CPU time. After deploying, read real CPU per request in the dashboard (Workers → murajaah → Metrics) or with `wrangler tail`.

**Plan.** The cold Al-Baqarah page needs well over 10 ms of CPU, so this app needs the **Workers Paid** plan. `wrangler.jsonc` caps CPU at 5,000 ms per request (`limits.cpu_ms`); that setting only applies on Paid.

## Deploy

Run these from the repo. Steps 0 to 2 are one-time setup and are already done for the live Worker; a routine deploy is `pnpm cf:deploy`.

```bash
pnpm install

# 0. Use the account that owns the inheritingislam.com zone (dashboard → Overview → Account ID).
export CLOUDFLARE_ACCOUNT_ID=<that account id>

# 1. Create the KV namespace (once) and put its id in wrangler.jsonc ("kv_namespaces" → "id").
pnpm cf:setup

# 2. Store the client secret (once). It is piped from the macOS Keychain, so it never touches a file or the screen.
security find-generic-password -s quran-foundation-murajaah -a client-secret -w | pnpm exec wrangler secret put QF_CLIENT_SECRET

# 3. Build and deploy. The custom domain murajaah.inheritingislam.com is attached automatically ("routes" in wrangler.jsonc).
pnpm cf:deploy
```

- **Step 2 on a new Worker.** If `wrangler secret put` complains that the Worker does not exist yet, run step 3 once first. It will stop on the missing required secret; then run step 2 and step 3 again.
- **Vars.** These are already in `wrangler.jsonc`: `QF_CLIENT_ID` (not secret), `QF_ENV=prelive`, `NEXT_PUBLIC_SITE_URL=https://murajaah.inheritingislam.com`. Switch `QF_ENV` to `production` (and widen `QF_CHAPTERS`) only after QF grants production access.

## Checks before and after deploying

```bash
pnpm lint && pnpm typecheck && pnpm test     # 157 unit tests
pnpm e2e:cf                                   # 43 checks on wrangler dev against the stand-in gateway
QF_CLIENT_SECRET="$(security find-generic-password -s quran-foundation-murajaah -a client-secret -w)" pnpm e2e:real
                                              # 9 checks on wrangler dev against the REAL pre-live API
```

After deploying:
- open the site and check `https://murajaah.inheritingislam.com/compare/2:48/2:123`;
- watch errors with `pnpm exec wrangler tail murajaah`;
- check CPU time in the dashboard metrics.

## Edge settings

- **HTTPS.** A zone redirect rule sends `http://murajaah.inheritingislam.com/*` to HTTPS with a 301, scoped to this hostname only.
- **Security headers** (`next.config.ts`): HSTS, `frame-ancestors 'none'` and `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a locked-down permissions policy.

## Operations

- **Secret rotation.** Rotate the QF client secret at least every 90 days (step 2 with the new value), as the privacy policy promises.
- **Accounts.** MFA on the Cloudflare and Quran Foundation accounts.

## Fallback: a single Node process

The same code still runs as a long-running Node process (`pnpm build && pnpm start`). There it uses the in-memory cache with its 15-minute sweep timer instead of KV. That needs about 220 MB of memory on any small always-on host.
