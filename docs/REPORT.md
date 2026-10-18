# Murājaʿah: approach report

*Hamza Abdul-Tawwaab · Quran Foundation Full-Stack Engineer (Talent Pool) application · October 2026*

## The problem

I am a ḥāfiẓ. Anyone who revises the Qur'an from memory knows a particular kind of slip. You know the āyah, but it shares most of its words with another āyah, and partway through you cross into the other one. The classical name for these look-alike passages is *mutashābihāt*. Al-Baqarah 2:48 and 2:123 are a familiar pair. They share their opening and their ending, but one says *wa-lā yuqbalu minhā shafāʿah* and the other *wa-lā yuqbalu minhā ʿadl*, and the clauses after that differ as well.

Murājaʿah ("revision") does three things, and keeps each one small:

1. **Read.** Al-Fātiḥah and Al-Baqarah, verbatim from the Content API, with translation and per-āyah recitation.
2. **Compare.** Put any two āyāt side by side and mark the words that differ in each. For any āyah, the app also suggests the āyāt in the same surah that share most of its wording. The comparison is **textual only**: it reports which words differ and makes no interpretive claim.
3. **Review again.** A private list of āyāt to come back to. It is stored only in the browser, survives a reload and is never sent anywhere.

The demo is scoped to surahs 1–2 because that is the dataset in QF's pre-live environment. The app behaves the same with or without credentials (see `docs/API-NOTES.md`).

## Architecture

```
Browser ── HTML (static/ISR) + ~150 KB JS ──▶ Next.js 16 (App Router, server components)
   │  localStorage: review list, translation pref     │
   │  /api/verses?keys=… (review list only)           ▼
   │                                          lib/cached.ts  ── data cache keyed by route+params (1 day)
   │                                                │           + in-flight coalescing
   └─ mp3 on press only (verses.quran.com)          ▼
      UthmanicHafs woff2 (QF CDN)            lib/qf/client.ts ── OAuth2 client_credentials, retries,
                                                               Retry-After, concurrency 4
                                                    ▼
                                    QF Content API v4 (pre-live / production) or public v4
```

- **Server-first.** Pages are server components. The surah pages (7 routes) are prerendered at build time and revalidated daily. Comparison pages are rendered on first request and then cached (ISR). Client JavaScript is limited to the controls (review toggle, translation switch, play button) and the review list.
- **One content path.** Every screen draws on four cached single-request functions: chapters, a 50-āyah verse block, an audio block for the same 50 āyāt, and a surah's translation. The blocks are aligned, so the reader, a comparison and the review list share cache entries.
- **Comparison.** Each word is reduced to a comparison key built from code points: ḥarakāt, Qur'anic annotation marks and tatweel are removed, and letter variants such as alif waṣla, hamza seats and tāʾ marbūṭa are folded. The two key sequences are then aligned by longest common subsequence. The result is mapped back to the API's word positions, so the highlights sit on the verbatim text. Suggestions run the same alignment, at request time, against the surah the server already holds. Nothing is precomputed or stored.

## API usage and caching

QF's Developer Terms forbid caching content for more than a week, so every layer is set well inside that:

- server data cache: 1 day;
- stale ISR pages: at most 2 days (`expireTime`);
- `/api/verses`: `max-age=3600, s-maxage=86400`.

Three defects turned up during the build. I fixed each one, and they are covered by the tests:

1. **Token in the cache key.** Caching through `fetch()` would have put the rotating access token into Next's cache key, so the cache would empty itself every hour in credentialed mode. A `cache: "no-store"` token request also made ISR routes throw. Fix: caching moved to `unstable_cache`, keyed by route and parameters only.
2. **Pages and route handlers not sharing entries.** `unstable_cache` folds the callback's source text into its key. The same code is minified differently in the page bundle and the route-handler bundle, so the two never shared entries. The review list cost 9 upstream calls instead of 4. Fix: a stable key name.
3. **Duplicate requests on a cold cache.** Concurrent misses for the same key each called the API. Fix: in-flight coalescing.

The full content set for surahs 1–2 is **17 requests**: 1 for chapters, 7 verse blocks, 7 audio blocks and 2 translations. Measured at build, it was 17 requests and 2.25 MB of JSON. That is the most one server instance makes per day for these surahs, however many people use it.

## Sustainability: measured, not estimated

Measured with `pnpm measure` (`scripts/measure.mjs`, results in `docs/measurements.json`) and Lighthouse 12.8.2 (`docs/lighthouse.json`). A local counting proxy sat in front of the API. The session is 7 screens: home, Al-Fātiḥah, Al-Baqarah pages 1–2, the compare picker for 2:48, 2:48 vs 2:123, and a 3-item review list. All runs were on localhost, so latencies leave out the network.

| | Upstream API requests | Upstream JSON | Browser downloads |
|---|---|---|---|
| Server data cache empty, new browser | **14** (9 picker, 1 pair, 4 review list) | 2.19 MB | 370 KB |
| Same browser, second session | **0** | 0 | **9.4 KB** (HTML revalidated) |
| New browser, warm server | **0** | 0 | 370 KB |
| Baseline: same screens as a naive client-only app (default fields, no shared cache) | 16 per session, every session | 2.57 MB (286 KB gzip) per session | plus its own JS bundle (not measured) |

- **What a new visitor downloads for 7 screens (370 KB).** 150 KB of JS (gzip; Next and React runtime plus the controls), 88.5 KB for the Qur'an font from QF's CDN, 31 KB for the UI font, 95 KB of HTML for all 7 pages (āyāt included), 4 KB of CSS and 3.9 KB of JSON. Audio is one per-āyah mp3 per press, tens of KB each (112:1 is 48 KB). Nothing is preloaded or prefetched.
- **Server response time.** 1–3 ms when warm. With an empty data cache, the first compare picker took 424 ms, because it fetches all of Al-Baqarah once to compute suggestions; the first pair page took 66 ms.
- **Lighthouse.** On mobile (simulated slow 4G), Performance was 96–99, Accessibility 100 and Best Practices 100. On desktop all three were 100. CLS was 0, except 0.021 on the mobile Al-Baqarah page, where the Qur'an font arrives late.

What reduced resource use:

- caching by route rather than by token, with in-flight coalescing;
- aligned blocks that every screen shares;
- server rendering, so the browser never downloads API JSON for the reader or the comparisons;
- no speculative prefetch, which had been rendering a comparison page per visible āyah;
- audio downloaded only on play;
- the UI font self-hosted at build, and no analytics.

## Accessibility and Arabic

- **Structure and controls.** Skip link, landmarks and visible focus rings. All controls are reachable by keyboard; the end-to-end test toggles the review list with the Space key. Controls have labels (for example "Review 2:48 again", "Play 1:1, recited by …"). Differences are marked by tint *and* underline, so colour is not the only cue, and a table lists the differing words. Contrast is at least 4.5:1, motion respects reduced-motion settings, and there is light and dark mode.
- **Arabic.** Arabic text is never typed by hand. Every āyah comes from the API, and the normalizer and its tests are built from code points. `scripts/screenshots.mjs` checks every screen at 390 px, at 1440 px and at 200% zoom: that UthmanicHafs actually loaded (a silent fallback to a system Arabic font looks plausible and is wrong), that no word's measured ink exceeds its line box, and that nothing scrolls horizontally. A unit test fails if UI text uses a character missing from the UI font (ʿ and ḥ were, so the UI uses ‘ and simple surah names).

## Testing

- **Unit tests.** 43 Vitest tests: the normalizer, the LCS diff, comparison and suggestions, the review-queue rules and defensive parsing, configuration and scope. The API client is tested for retries, backoff, `Retry-After`, the concurrency ceiling, single-flight tokens, refresh before expiry, 401 recovery and pass-through of framework errors. Content mapping uses synthetic fixtures; the tests contain no Qur'anic text.
- **End-to-end.** `pnpm e2e`, 17 checks, all passing on 18 Oct 2026. It builds and runs the production app in pre-live mode against a local stand-in gateway. The stand-in enforces QF's documented token and header contract (Basic-auth `client_credentials`, `x-auth-token` and `x-client-id`, 401 on expired tokens, surahs 1–2 only) and forwards to the public API for real data. The test covers:
  - reader to comparison to review list, persistence across reload, and audio playback;
  - token refresh and 401 recovery;
  - an API outage, with a working retry;
  - the offline notice, a crawl of 57 internal links, and zero console errors.
- **Static checks.** `pnpm lint` and `pnpm typecheck` (strict, `noUncheckedIndexedAccess`) are clean.

## Trade-offs and limits

- **Not tested against the real pre-live service.** I did not have credentials while building this. The credentialed path was exercised against the stand-in, not against pre-live itself. Next step: create the Developer Console app and run `pnpm e2e` with real credentials.
- **The diff is a diff.** If two āyāt contain the same phrase in a different order, it shows up as words removed in one and added in the other. The marks show *where* the wording differs, not why. Suggestions only look inside the same surah: a whole-Qur'an lookup would need a stored index, and I would first ask QF whether a key-and-position index counts as "Derived Materials".
- **Word-level data is heavy upstream.** Al-Baqarah with words is about 2.2 MB of JSON, because the default per-word fields cannot be switched off. I accepted that cost once a day per instance rather than reconstructing words from verse text: that shortcut failed on 2 of 1,026 āyāt I checked.
- **Local only.** The review list stays in one browser and does not sync. With no offline copy (the terms allow one only through Content Sync), new pages need a connection; the app says so and keeps your list.

## What I would do next

- Get pre-live credentials, then production access.
- Widen `QF_CHAPTERS`.
- Have the example pairs reviewed by a ḥāfiẓ before presenting them as a teaching set.
- Add word-timed highlighting from the recitation segments.
- With approved scopes, offer "Sign in with Quran.com" so the review list can follow the user, for example as a collection.
