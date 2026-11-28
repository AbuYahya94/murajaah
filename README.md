# Murājaʿah · مراجعة

A small Qur'an revision aid built on [Quran Foundation's Content APIs](https://api-docs.quran.foundation/).

- **Read** Al-Fātiḥah and Al-Baqarah, verbatim from the API: basmala, translation, per-āyah recitation, reading density, and a quiet "Similar" chip on āyāt with a look-alike in the surah.
- **Compare** any two āyāt word by word. Differences are labelled (order swapped, different words, only in one āyah, vowels differ) and corresponding clauses sit side by side. The comparison is textual and symmetric.
- **Understand and reflect** under each comparison: the tafsir of both āyāt, verbatim with attribution, with the differing words found in it (a text search, not interpretation); links to QuranReflect reflections; and a private note on the pair that returns in Review.
- **Rehearse** a private list of āyāt and confusion pairs: text starts concealed, reveal it word by word, repeat the recitation. Stored in your browser.

The demo is scoped to surahs 1–2, the dataset of QF's pre-live environment. Read [docs/REPORT.md](docs/REPORT.md) for the approach and measured numbers, [docs/DEPLOY.md](docs/DEPLOY.md) for hosting, and [docs/API-NOTES.md](docs/API-NOTES.md) for the API research and how to get credentials.

An [Inheriting Islam](https://inheritingislam.com) project · Built by Hamza Abdul-Tawwaab. Not an official Quran.com or Quran Foundation product.

![Murāja‘ah: the مراجعة wordmark beside an abstract diagram of two āyāt with words that moved and one that changed](public/og.png)

Screenshots of the app show Qur'anic text from the API, which QF's terms do not allow to be stored beyond a week, so none are committed. Generate them locally with `pnpm screenshots` (they go to the git-ignored `docs/screenshots/`).

## Run it

Requirements: Node ≥ 22.13 and pnpm 11.

```bash
pnpm install
pnpm dev                      # http://localhost:3000
# or a production build:
pnpm build && pnpm start
```

Deploying to Cloudflare Workers (OpenNext, Workers KV): see [docs/DEPLOY.md](docs/DEPLOY.md) (`pnpm cf:setup`, `pnpm cf:secret`, `pnpm cf:deploy`). It is live at [murajaah.inheritingislam.com](https://murajaah.inheritingislam.com). Local Workers runtime: `pnpm cf:preview`.

With no environment variables, the app uses the credential-free public endpoint (`api.quran.com/api/v4`), which has the same routes and response shapes. To use Quran Foundation's Content API, create a **Backend/server app** in the [Developer Console](https://dev-console.quran.foundation/projects/new) and add these lines to `.env.local`:

```bash
QF_CLIENT_ID=...
QF_CLIENT_SECRET=...      # server-side only
QF_ENV=prelive            # or production, once approved
# QF_CHAPTERS=1-114       # widen beyond surahs 1–2 when the dataset allows
```

## Checks

| Command | What it does |
|---|---|
| `pnpm lint` / `pnpm typecheck` | ESLint (next/core-web-vitals + TypeScript), strict `tsc` |
| `pnpm test` | 157 unit tests (Vitest): exact comparison, API client incl. shared throttling cooldown, age-limited cache with sweep, audio controller, review list, privacy-policy and report checks, glyph coverage; synthetic fixtures, no network |
| `pnpm e2e` | Builds and runs the production app in pre-live mode against a local stand-in gateway, then drives it in headless Chrome (43 checks, including a fail-closed outage and browser copies aged past the limit) |
| `pnpm e2e:cf` | The same e2e on the Cloudflare build, served by `wrangler dev` (workerd, local KV) |
| `pnpm e2e:real` | 9 checks on the Cloudflare build against Quran Foundation's REAL pre-live API (needs `QF_CLIENT_SECRET` in the environment; see the script header) |
| `pnpm screenshots [url] [dir]` | Phone, desktop and 200% zoom screenshots, light and dark, with Arabic font and ink-clipping checks |
| `pnpm brand` | Rebuilds the icon PNGs, favicon sources and the brand-only 1200×630 share image (wordmark and an abstract diff motif; no Qur'anic text) from `public/brand` |
| `pnpm measure` | Upstream requests, bytes and timings for a scripted session, written to `docs/measurements.json` |

`pnpm e2e`, `screenshots` and `measure` need Google Chrome. Set `CHROME_PATH` if it is not at the macOS default location.

## Architecture

```mermaid
flowchart LR
  B[Browser] -- "HTML, rendered per request" --> N[Next.js 16 App Router<br/>server components]
  B -- "/api/verses, /api/audio (review list)" --> N
  B -. "mp3 on play" .-> A[(verses.quran.com)]
  B -. "UthmanicHafs font" .-> F[(QF font CDN)]
  B --- L[(localStorage<br/>review list, prefs)]
  N --> C[lib/cached.ts<br/>Workers KV on Cloudflare, in-memory in Node<br/>refresh after 1 day, never served after 6 days<br/>keyed by env + resource + params, coalesced]
  C --> Q[lib/qf/client.ts<br/>OAuth2 client_credentials<br/>retries · Retry-After · concurrency 4]
  Q --> API[(QF Content API v4<br/>pre-live / production<br/>or public v4)]
```

```
app/                 routes: / · /surah/[chapter]/[[...page]] · /compare/[a] · /compare/[a]/[b] · /review · /api/verses
components/          Ayah (verbatim words), VerseCard, controls, review list
lib/qf/              API config, typed client, single-request content functions
lib/content-cache.ts age-limited in-memory cache (Node): refresh, hard 6-day limit, sweep, fail closed
lib/kv-cache.ts      the same guarantees on Workers KV (TTL instead of the sweep) + shared throttling cooldown
lib/cached.ts        the only content path used by pages
lib/compare/         exact symmetric comparison (exact.ts), suggestions, alignment
lib/review/          review list rules incl. pairs (pure) and local storage
test/                unit tests, synthetic fixtures, e2e smoke test + stand-in gateway
scripts/             screenshots + typesetting checks, measurements
```

## Privacy

No accounts, cookies, analytics or tracking. The review list and preferences live in your browser's localStorage. Verse references do reach this site's server in page addresses and in the review page's requests (for example `/api/verses?keys=2:48`), so they can appear in server logs. See `/privacy` and `/terms` in the app. Next.js telemetry is disabled in the package scripts.

## Brand

The wordmark is مراجعة in Amiri Bold, converted to outlines, with a gold nuqṭa; the small icon is the jīm with its gold dot. The sources are in `public/brand/`. Amiri is under the SIL Open Font License 1.1 (`licenses/Amiri-OFL.txt`). Set `NEXT_PUBLIC_SITE_URL` on deploy so share previews use absolute URLs.

## License and content

The code is MIT-licensed (see [LICENSE](LICENSE)). The Qur'an text, translations, recitations and fonts are fetched at runtime from Quran Foundation and remain under their owners' terms: the [Developer Terms](https://api-docs.quran.foundation/legal/developer-terms/) and [Mushaf fonts and images](https://api-docs.quran.foundation/legal/mushaf-fonts-and-images/). The repository contains none of that content. Quran data provided by Quran.Foundation.
