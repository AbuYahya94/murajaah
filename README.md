# Murājaʿah · مراجعة

A small Qur'an revision aid built on [Quran Foundation's Content APIs](https://api-docs.quran.foundation/).

- **Read** Al-Fātiḥah and Al-Baqarah, verbatim from the API, with translation and per-āyah recitation.
- **Compare** any two āyāt word by word. The words that differ are marked in both, and the app suggests āyāt in the same surah with similar wording. The comparison is textual and computed on request.
- **Review again**: a private list of āyāt to come back to, stored only in your browser.

The demo is scoped to surahs 1–2, the dataset of QF's pre-live environment. Read [docs/REPORT.md](docs/REPORT.md) for the approach and measured numbers, and [docs/API-NOTES.md](docs/API-NOTES.md) for the API research and the credentials to request.

An [Inheriting Islam](https://inheritingislam.com) project · Built by Hamza Abdul-Tawwaab. Not an official Quran.com or Quran Foundation product.

![Comparison of 2:48 and 2:123](docs/screenshots/compare-2-48-2-123-desktop-light.png)

## Run it

Requirements: Node ≥ 22.13 and pnpm 11.

```bash
pnpm install
pnpm dev                      # http://localhost:3000
# or a production build:
pnpm build && pnpm start
```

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
| `pnpm test` | 43 unit tests (Vitest): API client, normalization, diff, review queue, config; synthetic fixtures, no network |
| `pnpm e2e` | Builds and runs the production app in pre-live mode against a local stand-in gateway, then drives it in headless Chrome (17 checks) |
| `pnpm screenshots [url] [dir]` | Phone, desktop and 200% zoom screenshots, light and dark, with Arabic font and ink-clipping checks |
| `pnpm measure` | Upstream requests, bytes and timings for a scripted session, written to `docs/measurements.json` |

`pnpm e2e`, `screenshots` and `measure` need Google Chrome. Set `CHROME_PATH` if it is not at the macOS default location.

## Architecture

```mermaid
flowchart LR
  B[Browser] -- "HTML (static / ISR)" --> N[Next.js 16 App Router<br/>server components]
  B -- "/api/verses (review list)" --> N
  B -. "mp3 on play" .-> A[(verses.quran.com)]
  B -. "UthmanicHafs font" .-> F[(QF font CDN)]
  B --- L[(localStorage<br/>review list, prefs)]
  N --> C[lib/cached.ts<br/>data cache by route + params, 1 day<br/>in-flight coalescing]
  C --> Q[lib/qf/client.ts<br/>OAuth2 client_credentials<br/>retries · Retry-After · concurrency 4]
  Q --> API[(QF Content API v4<br/>pre-live / production<br/>or public v4)]
```

```
app/                 routes: / · /surah/[chapter]/[[...page]] · /compare/[a] · /compare/[a]/[b] · /review · /api/verses
components/          Ayah (verbatim words), VerseCard, controls, review list
lib/qf/              API config, typed client, single-request content functions
lib/cached.ts        the only content path used by pages (cache + coalescing)
lib/compare/         word normalization + LCS alignment, suggestions
lib/review/          review-queue rules (pure) and local storage
test/                unit tests, synthetic fixtures, e2e smoke test + stand-in gateway
scripts/             screenshots + typesetting checks, measurements
```

## Privacy

There are no analytics, no tracking and no accounts. The review list and the translation preference stay in your browser's localStorage. The server receives only page requests. Next.js telemetry is disabled in the package scripts.

## License and content

The code is MIT-licensed (see [LICENSE](LICENSE)). The Qur'an text, translations, recitations and fonts are fetched at runtime from Quran Foundation and remain under their owners' terms: the [Developer Terms](https://api-docs.quran.foundation/legal/developer-terms/) and [Mushaf fonts and images](https://api-docs.quran.foundation/legal/mushaf-fonts-and-images/). The repository contains none of that content. Quran data provided by Quran.Foundation.
