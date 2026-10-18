# Murājaʿah: approach report

*Hamza Abdul-Tawwaab · Quran Foundation Full-Stack Engineer (Talent Pool) application · October 2026*

## The problem

I am a ḥāfiẓ. Anyone who revises the Qur'an from memory knows a particular kind of slip. You know the āyah, but it shares most of its words with another āyah, and partway through you cross into the other one. These look-alike passages are called *mutashābihāt*.

Al-Baqarah 2:48 and 2:123 are a familiar pair, and they show why "they are similar" is not enough to help. They open and close the same way. In between, two nouns trade places (*shafāʿah … ʿadl* against *ʿadl … shafāʿah*), and the verb phrase around them changes. A revision tool has to show exactly that, word for word.

Murājaʿah ("revision") does three things:

1. **Read.** Al-Fātiḥah and Al-Baqarah, verbatim from the Content API.
   - The basmala heads each surah, using the API's own text.
   - Translation, per-āyah recitation and a reading-density setting.
   - Āyāt with a close look-alike in the same surah carry a quiet "Similar: 2:123" chip.
2. **Compare.** Any two āyāt, word by word.
   - Differences are labelled: order swapped, different words, only in one āyah, or same letters with different vowels.
   - Corresponding clauses are shown side by side.
   - The comparison is textual only. It makes no claims about meaning.
3. **Rehearse.** A private review list of āyāt and of confusion *pairs* saved from comparisons.
   - Text starts concealed.
   - You recite, then reveal word by word or all at once.
   - Recitation can repeat 1×, 3× or 5×.

The demo is scoped to surahs 1–2, because that is QF's pre-live dataset. The app behaves the same with or without credentials (see `docs/API-NOTES.md`).

## The comparison

Each word gets two keys, built from code points; Arabic is never typed into the code.

- **Discovery key.** Lossy: it strips vowels and marks and folds letter variants. It is used only to line up corresponding words and to propose suggestions.
- **Exact key.** The verbatim word minus purely presentational signs: pause marks, the rubʿ ornament, the sajdah sign and spacing. Every vowel, shadda, madd and small letter, including the small high sīn, is kept.

The algorithm:

1. Words that occur exactly once in each āyah are unambiguous correspondences.
2. Those that are not in *every* longest order-consistent subset changed order, and are marked **moved**. Because the test is "every longest subset", a swap marks *both* words, rather than whichever one a tie-break happened to choose.
3. Between the stable anchors, the remaining words are aligned in order (longest common subsequence).
4. Aligned words are then judged by the exact key: **same**, or **vowels** (same letters, different vowels).
5. Unaligned words are **changed** if the other āyah has unaligned words in the same gap, and **added** otherwise.
6. The pair is processed in muṣḥaf order, so "Swap sides" mirrors the result exactly. Before this rule it could re-decide which word to mark.

For 2:48 and 2:123 on live API data, the result is:

- moved: words 12 and 16 in 2:48, and 15 and 12 in 2:123 (*shafāʿah*, *ʿadl*);
- changed: words 14–15 in 2:48 (*yuʾkhadhu minhā*) and word 14 in 2:123 (*tanfaʿuhā*);
- every other word is the same.

The page shows one row of "in both" text, one side-by-side row containing the whole swapped clause, and a final "in both" row. On phones the rows stack clause by clause.

Suggestions use the discovery key across the surah, computed from the cached text and memoized. Nothing about them is stored beyond verse keys.

## Architecture

```
Browser ── HTML rendered per request (~150 KB JS) ──▶ Next.js 16 App Router (server components)
   │  localStorage: review list, prefs                 │
   │  /api/verses, /api/audio (review list only)       ▼
   │                                           lib/cached.ts → ContentCache (per process)
   └─ mp3 on play only (verses.quran.com)               │  fresh < 1 day · stale → one shared refresh
      UthmanicHafs woff2 (QF CDN)                       │  ≥ 6 days → purged, never served (fail closed)
                                                        ▼
                                          lib/qf/client.ts: OAuth2 client_credentials (single-flight,
                                          refresh 60 s early, 401 → refresh once), retries on 429/5xx for
                                          content AND token calls, Retry-After honored up to 10 s, max 4 in flight
                                                        ▼
                                          QF Content API v4 (pre-live / production) or public v4
```

## Content retention and caching

QF's Developer Terms forbid caching content for more than one week. Retention is enforced in code:

- **Acquisition time.** Every cached item records when it was fetched.
- **Refresh.** After 1 day an item is refreshed in the background. Concurrent readers share that one request.
- **Hard limit.** At 6 days an item is purged and **never served**. If the API cannot supply a fresh copy, the page shows "The Quran API did not answer" with a retry; it does not fall back to old text. Unit tests and an end-to-end outage test cover this.
- **No stored pages.** Pages that show content are rendered per request, so no stored HTML can outlive its data.
- **API responses.** The two JSON endpoints may be cached for at most 1 hour.
- **Result.** No content reaches a user more than 6 days and 1 hour after it was fetched.

Cache keys name a schema version, the API environment and base URL, the resource and its parameters. They never contain an access token.

**Request bound.** For surahs 1–2 the content set is 17 resources: chapters, 7 verse blocks, 7 audio blocks and 2 translations. Under steady traffic, each server process fetches each resource once when first needed, then at most once per day. Failures can add retries, which back off and are coalesced, and a restart starts empty. I don't claim more than that.

## Sustainability: measured

Measured with `pnpm measure` (results in `docs/measurements.json`) and Lighthouse 12.8.2 (`docs/lighthouse.json`). A local counting proxy sat in front of the API. The session is 7 screens: home, Al-Fātiḥah, Al-Baqarah pages 1–2, the compare picker for 2:48, the comparison of 2:48 and 2:123, and a review list holding a pair and two āyāt. Everything ran on localhost, so latencies leave out the network.

| | Upstream API requests | Upstream JSON | Browser downloads |
|---|---|---|---|
| New server process, new browser | **14** | 2.24 MB | 391 KB |
| Same browser, second session | **0** | 0 | 110 KB |
| New browser, warm server | **0** | 0 | 391 KB |
| Baseline: the same screens as a naive client-only app (default fields, no shared cache) | 17 per session, every session | 2.58 MB (287 KB gzip) | plus its own JS (not measured) |

- **Where the upstream bytes go.** Most of the 2.24 MB is Al-Baqarah's word data (about 2.2 MB, six blocks). It is fetched once, the first time the surah is shown, because the "Similar" chips scan the whole surah. That first Al-Baqarah page took 1.96 s server-side.
- **What a new visitor downloads.** 391 KB in total:
  - 154 KB of JS (gzip);
  - 88.5 KB for the Qur'an font, from QF's CDN;
  - 31 KB for the UI font;
  - 111 KB of HTML for the 7 pages;
  - 5 KB of CSS and 5 KB of JSON.
- **Audio.** One per-āyah mp3 per press, tens of KB each (112:1 is 48 KB). Nothing is preloaded or prefetched.
- **Server response time.** 2–23 ms per page with a warm cache.
- **Lighthouse** (warm server cache):
  - mobile: Performance 95–98, Accessibility 100, Best Practices 100;
  - desktop: Performance 100 on three pages. Al-Baqarah scored 79 once (LCP 4.0 s, waiting for the Qur'an font from QF's CDN), then 100, 100 and 99 on three re-runs. Accessibility 100 and Best Practices 100 throughout;
  - CLS 0, except 0.009 on mobile Al-Baqarah.

**Honest trade-off.** Rendering per request (needed for the retention guarantee) means a returning visitor re-downloads each page's HTML: 110 KB for the session, against 9.4 KB in my earlier ISR version that answered with 304s. It is the price of never serving content older than allowed.

## What changed after review

An outside review (Codex), followed by my own checks, found real problems. All are fixed, with tests:

- **Comparison.**
  - The lossy match could call two āyāt "identical" when their vowels differed. Exact comparison is now separate from discovery.
  - The swap in 2:48/2:123 was shown as one arbitrary word, and "Swap" changed which word was marked. Moves are now detected and the result is symmetric.
  - The summary said "appear only in" about words that appear in both. The wording is fixed.
- **Retention.** Daily revalidation was presented as a seven-day guarantee, but it did not stop old content being served when refreshes failed. The age limit is now enforced and fails closed.
- **Cache identity.** I had overridden `toString()` on the cached callback so `unstable_cache` keys matched across bundles. That is replaced by an explicit cache keyed by version, environment, resource and parameters. Coalescing now also holds through background refreshes.
- **OAuth.** Token calls now retry on 429 and 503 like content calls. A long `Retry-After` is no longer cut to 30 s: requests wait up to 10 s, and beyond that fail at once and say how long to wait.
- **Privacy.** "Never sent anywhere" was wrong: verse references reach this site in URLs and may appear in server logs. There are now `/privacy` and `/terms` pages, linked in the footer.
- **Audio.** Playback carried on after navigation, and the review list fetched audio URLs it never used. There is now one player with a mini-player; it pauses on navigation, and URLs are looked up only on play.
- **Product.** Compare pills on every āyah gave way to quiet similarity chips. The bookmark list became a rehearsal tool with confusion pairs. Navigation, selection and textual changes now look different from each other.

## Accessibility and Arabic

- **Controls and contrast.** Keyboard operable throughout, visible focus, labelled controls, ≥4.5:1 contrast, reduced-motion respected, light and dark themes.
- **Change markers.** Each kind of change has its own *shape*, so none relies on colour alone: dashed outline for moved, underline for changed, double underline for added, dotted for vowels.
- **Arabic text.** Arabic is never typed into the code. `scripts/screenshots.mjs` checks every screen at 390 px, at 1440 px and at 200% zoom, in light and dark, plus compact density. On each it checks that UthmanicHafs really loaded, that no word's measured ink exceeds its line box (no clipped marks), and that nothing scrolls sideways: 40 of 40 pass.
- **UI font.** A unit test fails if UI text uses a character the UI font lacks.

## Testing

- **Unit.** 64 Vitest tests:
  - the comparison: exact positions on the 2:48/2:123 shape, symmetry, vowel-only, presentational marks, a single move, additions against substitutions;
  - the API client: retries, `Retry-After` within and beyond the cap, token-endpoint retries, single-flight token, 401 recovery;
  - the content cache: fresh, stale, expired, shared refresh, failed refresh up to the limit, purge, LRU;
  - the review list: pairs and defensive parsing;
  - config and glyph coverage.
- **End-to-end.** `pnpm e2e`: 26 of 26 checks pass. The production build runs in pre-live mode against a local stand-in gateway, which enforces QF's token and header contract and forwards to the public API for real data. It covers:
  - the token on first request, the basmala, the Similar chip, the exact marks on live data, and Swap symmetry;
  - keyboard review toggle and persistence;
  - saving a pair and word-by-word reveal;
  - audio with the mini-player, and pause on navigation;
  - token refresh, 401 recovery, and a fail-closed outage with retry;
  - offline notice, 64 links checked, no console errors.
- **Static checks.** `pnpm lint` and `pnpm typecheck` are clean.

## Limits

- **Real pre-live not yet tested.** I had no credentials. The credentialed path was exercised against the stand-in, not QF's pre-live itself.
- **Look-alike scope.** Suggestions only look inside one surah, and compare whole āyāt. Cross-surah look-alikes and short embedded phrases would need a stored index; I'd first ask QF whether a key-and-position index counts as "Derived Materials".
- **Not reviewed.** The example pairs and labels have not been checked by a second ḥāfiẓ or a teacher.
- **Per-process cache.** Each server instance fetches its own copy.

## Next

- Get pre-live credentials and run `pnpm e2e` against the real service.
- Request production access and widen `QF_CHAPTERS`.
- Add word-timed highlighting from the recitation segments.
- With approved scopes, offer "Sign in with Quran.com" so the review list can follow the user.
