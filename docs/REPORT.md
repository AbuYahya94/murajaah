# Murājaʿah: approach report

*Hamza Abdul-Tawwaab · Quran Foundation Full-Stack Engineer (Talent Pool) application · October 2026*

## The problem

I am a ḥāfiẓ. Anyone who revises the Qur'an from memory knows a particular kind of slip. You know the āyah, but it shares most of its words with another āyah, and partway through you cross into the other one. These look-alike passages are called *mutashābihāt*.

Al-Baqarah 2:48 and 2:123 are a familiar pair, and they show why "they are similar" is not enough to help. They open and close the same way. In between, two nouns trade places (*shafāʿah … ʿadl* against *ʿadl … shafāʿah*), and the verb phrase around them changes. A revision tool has to show exactly that, word for word.

Murājaʿah ("revision") does four things:

1. **Read.** Al-Fātiḥah and Al-Baqarah, verbatim from the Content API.
   - The basmala heads each surah, using the API's own text.
   - Translation, per-āyah recitation and a reading-density setting.
   - Āyāt with a close look-alike in the same surah carry a quiet "Similar: 2:123" chip.
2. **Compare.** Any two āyāt, word by word.
   - Differences are labelled: order swapped, different words, only in one āyah, or same letters with different vowels.
   - Corresponding clauses are shown side by side.
   - The comparison is textual only. It makes no claims about meaning.
3. **Understand and reflect.** Under each comparison:
   - the tafsir of both āyāt, verbatim and attributed, with the differing words found in it by exact text match;
   - links to each āyah's QuranReflect reflections on Quran.com;
   - a private note on the pair (for example, the cue a ḥāfiẓ uses to keep them apart). The note comes back in Review once the pair has been recited and revealed.
4. **Rehearse.** A private review list of āyāt and of confusion *pairs* saved from comparisons.
   - Text starts concealed.
   - You recite, then reveal word by word or all at once.
   - Recitation can repeat 1×, 3× or 5×.

## Why reflection

Quran Foundation describes its users' journey as reading and memorizing, then understanding, reflecting and acting. Many tools already help with memorizing; fewer connect a memorized āyah to its meaning. Telling look-alike āyāt apart is a natural bridge. When two āyāt differ in one phrase, a ḥāfiẓ wants to know what each one says and why the wording might differ, and then writes down the cue that keeps them apart.

So the comparison leads to the tafsir of both āyāt, then to QuranReflect, then to a note in the person's own words, and the note returns at the next revision. The cycle is memorize, understand, reflect, recall. Everything shown is sourced and verbatim: no AI, no generated or paraphrased commentary, and the "find in tafsir" marks are a text search, never an interpretation.

The demo is scoped to surahs 1–2, because that is QF's pre-live dataset. The app behaves the same with or without credentials (see `docs/API-NOTES.md`).

## The comparison

Each word gets three keys, built from code points; Arabic is never typed into the code.

- **Discovery key.** Lossy: it strips vowels and marks and folds letter variants. It is used only to line up corresponding words and to propose suggestions.
- **Letters key.** The letters exactly as written, with no folding (alif forms, hamza seats, tāʾ marbūṭa all kept), and vowels and marks removed.
- **Exact key.** The verbatim word minus purely presentational signs: pause marks, the rubʿ ornament, the sajdah sign and spacing. Every vowel, shadda, madd and small letter, including the small high sīn, is kept.

The algorithm:

1. Words that occur exactly once in each āyah are unambiguous correspondences.
2. Those that are not in *every* longest order-consistent subset changed order, and are marked **moved**. Because the test is "every longest subset", a swap marks *both* words, rather than whichever one a tie-break happened to choose.
3. Between the stable anchors, the remaining words are aligned in order (longest common subsequence).
4. Aligned words are then judged:
   - exact keys equal: **same**;
   - letters equal but exact keys differ: **vowels** (vowels or marks only);
   - letters differ: **changed**. A letter difference that the discovery key folded away is never called "vowels".
5. Moved words are judged the same way. For example, the divine name in 2:153 and 2:257 is shown as moved *and* "its vowels differ".
6. Unaligned words are **changed** if the other āyah has unaligned words in the same gap, and **added** otherwise.
7. The pair is processed in muṣḥaf order, so "Swap sides" mirrors the result exactly. Before this rule it could re-decide which word to mark.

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

## Hosting

The app is prepared for Cloudflare Workers through OpenNext; nothing is deployed yet (see `docs/DEPLOY.md`).

- **Content cache.** On Workers it lives in Workers KV with the same guarantees as in Node. Each entry carries its acquisition time; it is never served past 6 days, and KV's TTL deletes it by then, which replaces the sweep timer. Single-flight is per isolate; de-duplication across isolates is best-effort.
- **Throttling.** The QF cooldown is shared through KV.
- **Same request budget.** Measured on `wrangler dev`, Workers make the same upstream requests as Node: 17 cold, 0 warm. Warm pages answer in 21–49 ms.
- **Bundle.** 1.15 MB gzip.
- **CPU.** Porting surfaced one CPU hot spot: the whole-surah similarity scan took about 1.2 s for Al-Baqarah. Normalizing each āyah once instead of once per pair brought it to about 50 ms, with identical results.
- **Real pre-live API.** `pnpm e2e:real` runs the Workers build against Quran Foundation's real pre-live API and passes 9/9. This closes the earlier "pre-live unverified" limitation.

## Content retention and caching

QF's Developer Terms forbid caching content for more than one week. Retention is enforced in code:

- **Acquisition time.** Every cached item records when it was fetched.
- **Refresh.** After 1 day an item is refreshed in the background. Concurrent readers share that one request.
- **Hard limit.** At 6 days an item is purged and **never served**. A 15-minute sweep (an `unref`'d timer) purges expired items even if nobody reads them. If the API cannot supply a fresh copy, the page shows "The Quran API did not answer" with a retry; it does not fall back to old text. Unit tests and an end-to-end outage test cover this.
- **No stored pages.** Pages that show content are rendered per request and sent `no-store`.
- **Browser copies.** Every content page and every `/api/verses` answer also says when its content was acquired (the oldest item used).
  - In the browser, `components/ContentAge.tsx` hides the page and reloads it once that time plus the limit has passed. It checks in an open tab (timer), on return to the tab, and on restore from the Next.js history cache or the back/forward cache.
  - The review list drops any āyah whose content reached the limit and fetches it again.
  - If the API is down by then, the server shows an error, not old text.
  - The end-to-end test covers all three cases (open tab, history entry, review list) with a 12-second limit. The `QF_CONTENT_MAX_AGE_MS` setting can only shorten the limit.
  - This relies on the device clock and on JavaScript running. A page saved to disk by the user, or a browser that resurrects a page without running scripts, is outside what the app controls.
- **Only store.** This in-process memory is the only place content is kept on the server. Nothing is written to disk, and a restart wipes it.
- **Result.** The server never serves content older than 6 days. A page or review list that is still open stops showing content at that same limit.

Cache keys name a schema version, the API environment and base URL, the resource and its parameters. They never contain an access token.

**Throttling.** If QF answers 429 or sends `Retry-After`, one cooldown shared by every content and token call starts. Until it ends, calls fail at once without contacting QF, and that includes background refreshes. Waits of up to 10 s are taken inside the request; longer ones fail at once and report the wait.

**Request bound.** For surahs 1–2 the reading content set is 17 resources: chapters, 7 verse blocks, 7 audio blocks and 2 translations. Tafsir adds the tafsir list plus one passage per (tafsir, āyah) actually viewed. Under steady traffic, each server process fetches each resource once when first needed, then at most once per day. Failures can add retries, which back off and are coalesced, and a restart starts empty. I don't claim more than that.

## Sustainability: measured

Measured with `pnpm measure` (results in `docs/measurements.json`) and Lighthouse 12.8.2 (`docs/lighthouse.json`). A local counting proxy sat in front of the API. The session is 7 screens: home, Al-Fātiḥah, Al-Baqarah pages 1–2, the compare picker for 2:48, the comparison of 2:48 and 2:123, and a review list holding a pair and two āyāt. Everything ran on localhost, so latencies leave out the network.

| | Upstream API requests | Upstream JSON | Browser downloads |
|---|---|---|---|
| New server process, new browser | **17** (3 of them for tafsir) | 2.25 MB | 437 KB |
| Same browser, second session | **0** | 0 | 153 KB |
| New browser, warm server | **0** | 0 | 437 KB |
| Baseline: the same screens as a naive client-only app (default fields, no shared cache, no tafsir) | 17 per session, every session | 2.58 MB (287 KB gzip) | plus its own JS (not measured) |

- **Where the upstream bytes go.** Most of the 2.24 MB is Al-Baqarah's word data (about 2.2 MB, six blocks). It is fetched once, the first time the surah is shown, because the "Similar" chips scan the whole surah. That first Al-Baqarah page took 1.7 s server-side.
- **What a new visitor downloads.** 437 KB in total:
  - 158 KB of JS (gzip);
  - 88.5 KB for the Qur'an font, from QF's CDN;
  - 31 KB for the UI font;
  - 148 KB of HTML for the 7 pages (the comparison page now carries two tafsir passages);
  - 6 KB of CSS, 5 KB of JSON and 11 KB of icons and manifest.
- **Audio.** One per-āyah mp3 per press, tens of KB each (112:1 is 48 KB). Nothing is preloaded or prefetched.
- **Server response time.** 2–22 ms per page with a warm cache. On a cold server the comparison page took 490 ms, including its 4 upstream calls (tafsir list, two passages, one audio block).
- **Lighthouse** (warm server cache; measured before the tafsir section was added):
  - mobile: Performance 95–98, Accessibility 100, Best Practices 100;
  - desktop: Performance 100 on three pages. Al-Baqarah scored 79 once (LCP 4.0 s, waiting for the Qur'an font from QF's CDN), then 100, 100 and 99 on three re-runs. Accessibility 100 and Best Practices 100 throughout;
  - CLS 0, except 0.009 on mobile Al-Baqarah.

**Honest trade-off.** Rendering per request (needed for the retention guarantee) means a returning visitor re-downloads each page's HTML: 153 KB for the session (it was 110 KB before the tafsir section), against 9.4 KB in my earlier ISR version that answered with 304s. It is the price of never serving content older than allowed.

## What changed after review

Two outside reviews (Codex) and my own checks found real problems. The fixed items each have a regression test. Where a test file existed, I ran the new tests against the previous code to confirm they failed before the fix.

Fixed after the first review:
- **Comparison.**
  - The lossy match could call two āyāt "identical" when their vowels differed. Exact comparison is now separate from discovery.
  - The 2:48/2:123 swap now marks both words, and Swap mirrors the result.
  - The summary no longer says "appear only in" about words that appear in both.
- **Retention.** Daily revalidation had been presented as a guarantee. The age limit is now enforced in code and fails closed.
- **Cache identity.** The `toString()` override on `unstable_cache` is replaced by an explicit cache keyed by version, environment, resource and parameters.
- **OAuth.** Token calls retry on 429 and 503. A long `Retry-After` is no longer cut short.
- **Privacy.** "Never sent anywhere" was wrong. `/privacy` and `/terms` were added.
- **Audio.** There is one player with a mini-player, and the review list no longer fetches unused audio data.
- **Product.** Similarity chips replace the Compare pills, Review is a rehearsal tool, and the change markers are distinct.

Fixed after the second review:
- **Audio, wrong āyah under a new label.** Sequence: play 2:48, let the 2:123 lookup fail, retry 2:123. The 2:48 audio played labelled 2:123. A late lookup could also replace the chosen āyah. Now:
  - each request has an id, and a newer one aborts the older lookup;
  - the source is assigned only after the staleness check;
  - a failed lookup clears the source;
  - navigation cancels pending lookups.
  - Tests: 3 of 5 new tests fail on a copy of the old logic.
- **Comparison.**
  - Moved words skipped the exact check, so 2:153/2:257 hid that the divine name's vowel differs. It is now moved *and* "vowels differ".
  - Letter differences hidden by folding (tāʾ marbūṭa/hāʾ, alif waṣla/alif) are now "changed", not "vowels".
  - Tests: 4 new tests fail on the old code. The end-to-end test checks 2:153/2:257 on live data.
- **Idle retention.** Expired items were deleted only on the next read. A periodic sweep now deletes them. The new test fails on the old cache.
- **Throttling.** After `Retry-After: 300`, each new request still hit QF. A shared cooldown now stops that. 3 new tests fail on the old client.
- **Privacy.** "Nothing about you" contradicted the IP logging. The policy is rewritten against QF's developer privacy checklist (mapped item by item in `docs/API-NOTES.md`) and adds Delete my data. The new test's 24 checks all fail on the old page.

Fixed after the third review (each with a test that failed before):
- **Audio.** Late outcomes of superseded attempts (a resume or repeat whose `play()` rejects after another āyah was chosen) no longer mark the current āyah as errored. Every async outcome is checked against its request generation.
- **Cooldown.** The shared cooldown is now checked before every upstream attempt, including a retry after sleeping. A request that backed off after a 503 no longer contacts QF if another request was told to wait meanwhile.
- **Delete my data.** It now clears both localStorage and the in-session fallback copy, and reports when the browser blocked storage.
- **Browser copies.** Content in open tabs, in history restores and in the review list now expires at the same limit (see "Content retention and caching").
- **Small fixes.** The missing space in "… and its vowels differ" is fixed. New guard tests lock in that dissimilar pairs, such as 2:153 with 2:257, are never suggested.

Fixed after reviews of the brand and reflection work (each with a test that failed before):
- **Share image.** The share image embedded an app screenshot, i.e. API Qur'an text stored permanently. It is now brand-only: the wordmark and an abstract diagram with no letters.
- **Screenshots.** Committed screenshots also contained API text. They are git-ignored, purged from history (nothing had been pushed), and generated locally with `pnpm screenshots`. A test fails if any image outside the brand allowlist is committed.
- **Find in tafsir.** Matching now keeps lexical letters distinct (hamza, tāʾ marbūṭa), so مَاء no longer matches ما.
- **Notes.** "Delete my data", in any tab, clears the visible draft and discards pending saves. When the browser refuses storage, the note says "Not saved".
- **Find-in-tafsir links.** Their accessible names now include the Arabic word.
- **After the next review.** Punctuation now splits words, so a word next to "،" is still found. Search terms are de-duplicated with the matcher's own strict key. Delete my data always signals other tabs (a tombstone key plus a BroadcastChannel message), so a note held only in memory cannot survive it. A memory-only note keeps saying "Not saved" after you navigate away and back.

Still open, by design or until deployment:
- **Discovery scope.** Look-alike discovery is same-surah and whole-āyah only. Cross-surah look-alikes and short embedded phrases are not found.
- **Pre-live verified.** The real QF pre-live service has now been tested with real credentials (`pnpm e2e:real`, 9/9), including tafsir.
- **Deploy placeholders.** The privacy policy still holds visible `[placeholders]`: hosting provider and its privacy link, log retention, hosting region, postal address.
- **Commitments to confirm.** MFA on the accounts, the secret-rotation schedule and adherence to Security Rule 6.9 are commitments Hamza must confirm.
- **Not reviewed.** The example pairs have not been checked by a second ḥāfiẓ or a teacher.
- **Reflections link out.** QuranReflect reflections are links, not shown in the app: the feed needs a `post.read` token, and adding OAuth was out of scope. Tafsir availability in pre-live is unverified.

## Accessibility and Arabic

- **Controls and contrast.** Keyboard operable throughout, visible focus, labelled controls, ≥4.5:1 contrast, reduced-motion respected, light and dark themes.
- **Change markers.** Each kind of change has its own *shape*, so none relies on colour alone: dashed outline for moved, underline for changed, double underline for added, dotted for vowels.
- **Arabic text.** Arabic is never typed into the code. `scripts/screenshots.mjs` checks every screen at 390 px, at 1440 px and at 200% zoom, in light and dark, plus compact density. On each it checks that UthmanicHafs really loaded, that no word's measured ink exceeds its line box (no clipped marks), and that nothing scrolls sideways: 45 of 45 pass, including the 2:153/2:257 comparison. The screenshots stay on the developer's machine; they are not committed, because they show API Qur'an text.
- **UI font.** A unit test fails if UI text uses a character the UI font lacks.

## Testing

- **Unit.** 153 Vitest tests:
  - the comparison: exact positions on the 2:48/2:123 shape, symmetry, vowel-only, presentational marks, a single move, additions against substitutions, moved with vowels, folded letter differences;
  - the API client: retries, `Retry-After` within and beyond the cap, token-endpoint retries, the shared cooldown, single-flight token, 401 recovery;
  - the content cache: fresh, stale, expired, shared refresh, failed refresh up to the limit, purge on read and on a timer, LRU;
  - the audio controller: superseded and failed lookups, cancel on navigation, resume, late play() rejections;
  - Delete my data (quota-rejected writes, blocked storage) and the comparison summary wording;
  - the privacy policy against QF's checklist;
  - tafsir parsing (sanitized, verbatim) and find-in-tafsir matching (normalized exact match, dagger-alif spelling, no prefix matching), pair notes and their storage;
  - the review list: pairs and defensive parsing;
  - config and glyph coverage.
- **End-to-end.** `pnpm e2e`: 43 of 43 checks pass, both on `next start` and on the Cloudflare build under `wrangler dev` (`pnpm e2e:cf`). `pnpm e2e:real` adds 9 checks against the real pre-live API. The production build runs in pre-live mode against a local stand-in gateway, which enforces QF's token and header contract and forwards to the public API for real data. It covers:
  - the token on first request, the basmala, the Similar chip, the exact marks on live data (2:48/2:123, and 2:153/2:257 moved with vowels), and Swap symmetry;
  - keyboard review toggle and persistence;
  - saving a pair and word-by-word reveal;
  - audio with the mini-player, pause on navigation, and on Review the label matching the āyah actually loaded;
  - tafsir for both āyāt, a differing word found and jumped to, the pair note persisting and reappearing in Review, the reflection links;
  - Delete my data, including notes, and a deletion in another tab clearing an open note;
  - a storage-blocked browser showing "Not saved";
  - no false tafsir mention of ما for مَاء on 2:22/2:21;
  - token refresh, 401 recovery, and a fail-closed outage with retry;
  - content aged past a 12-second limit while the API is down: an open tab, a history entry and the review list all stop showing it;
  - 2:257 never suggested for 2:153;
  - offline notice, every internal link checked, no console errors.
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
