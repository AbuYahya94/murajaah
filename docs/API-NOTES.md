# Quran Foundation API notes

Research done on 18 October 2026 against the live documentation. Quotes are short; follow the links for the authoritative text.

## Which API the assessment means

"Quran Foundation's APIs" are the **Content APIs v4** served through Quran Foundation's gateway (`apis.quran.foundation`), authenticated with OAuth2. They are the successor to the older credential-free `api.quran.com/api/v4`. The migration guide says the routes, query parameters and response shapes stay the same; only the base URL, the `/content` path prefix and the auth headers change.

| | Base URL | Auth |
|---|---|---|
| Legacy public | `https://api.quran.com/api/v4` | none |
| QF pre-live | `https://apis-prelive.quran.foundation/content/api/v4` | token from `https://prelive-oauth2.quran.foundation/oauth2/token` |
| QF production | `https://apis.quran.foundation/content/api/v4` | token from `https://oauth2.quran.foundation/oauth2/token` |

Sources: [Content APIs quickstart](https://api-docs.quran.foundation/docs/quickstart/), [Migration guide](https://api-docs.quran.foundation/docs/quickstart/migration/).

## Credentials

- **Flow.** OAuth2 `client_credentials`, `scope=content`, HTTP Basic auth with client ID and secret, form-encoded body. Tokens last **3600 s** and come with no refresh token, so you request a new one. Every content request carries `x-auth-token` (the access token) and `x-client-id`. On a `401`, request a new token and retry once. A `403` usually means a missing scope.
- **How to get them.** Self-service in the [Developer Console](https://dev-console.quran.foundation/projects/new). The console replaced the older request-access form. You create a **Backend/server app**, which is a confidential client, and receive a pre-live `client_id` plus a one-time `client_secret`. The docs say "Credentials and configuration are self-service", while "Scope approval, listing approval, app status, and Featured placement remain separate reviewed decisions."
- **How long.** Pre-live credentials are issued when you create the app. The docs give **no timeline** for production approval.
- **Pre-live limits.** The pre-live content dataset holds **only Al-Fātiḥah (1) and Al-Baqarah (2)**. That is why this demo is scoped to those two surahs, and why it behaves the same with or without credentials.

### What Hamza needs to do

1. Sign in at <https://dev-console.quran.foundation/projects/new> and create a **Backend/server app** called "Murājaʿah".
2. Save the one-time `client_secret` when it is shown.
3. Put these lines in `.env.local`. They are server-side only and must never be `NEXT_PUBLIC_`:
   ```
   QF_CLIENT_ID=...
   QF_CLIENT_SECRET=...
   QF_ENV=prelive
   ```
4. Run `pnpm build && pnpm start`. The client fetches a token, and the pages render from pre-live.
5. Production comes later. Request production access for the `content` scope in the same console, switch to `QF_ENV=production`, and widen `QF_CHAPTERS` (for example `1-114`) once the full dataset is available. Ask developers@quran.com about any approval timeline.

No user (OAuth PKCE) scopes are needed. The app has no sign-in, and its only user data is a local list in the browser.

## Rate limits

The Developer Terms forbid exceeding "published rate limits or quotas" and classify the limit values as confidential. The public docs therefore give no number. The API does document `429` with `"type": "rate_limit_exceeded"`. The client treats `429` and `5xx` as retryable with exponential backoff and jitter, honors `Retry-After`, caps concurrency at 4 in-flight requests (2 in scripts), and caches by route so a whole day of traffic costs a bounded number of calls (see REPORT.md).

## Terms of use that shape the design

From the [Developer Terms](https://api-docs.quran.foundation/legal/developer-terms/) and the [Connected Apps guide](https://api-docs.quran.foundation/docs/connected-apps/):

- **Quran text must not be modified "in any way".** The UI renders the API's words verbatim. Normalization (stripping marks for matching) is internal to the comparison and is never shown.
- **No caching or storing of content for more than 1 week**, except through Content Sync, fonts or Mushaf images. Enforced in code. On the server (`lib/content-cache.ts`), each item records when it was fetched, is refreshed after 1 day, and is purged (also by a 15-minute sweep) and never served at 6 days; if no fresh copy can be fetched, the page shows an error rather than old text. In the browser, content pages and `/api/verses` carry their acquisition time: `components/ContentAge.tsx` reloads a page that reaches the limit (open tab, history or back/forward cache), and the review list drops and refetches expired āyāt. Content responses are `no-store`. The repo contains no Qur'anic text: test fixtures are synthetic placeholders.
- **No redistribution of content as data** without a commercial license. The app only displays content to end users.
- **Attribution.** The footer carries "Quran data provided by Quran.Foundation". Translations and recitations are credited by name (Saheeh International; Mishari Rashid al-‘Afasy).
- **Translations.** Disable automatic browser translation on translation text. Translation and Arabic runs carry `translate="no"`.
- **Gamification and AI.** The app has no scores, streaks or "hasanat" counters, and no AI. The comparison is described as textual only.

## Endpoints used

| Purpose | Route | Notes |
|---|---|---|
| Surah list | `GET /chapters?language=en` | 1 request, cached daily |
| Āyāt with words | `GET /verses/by_chapter/{c}?words=true&word_fields=text_qpc_hafs&fields=text_qpc_hafs&per_page=50&page={n}` | aligned blocks of 50 (documented max `per_page`), shared by every screen |
| Translation | `GET /quran/translations/20?chapter_number={c}` | Saheeh International, whole surah in one request; footnote `<sup>` stripped to plain text |
| Per-āyah audio | `GET /recitations/7/by_chapter/{c}?per_page=50&page={n}` | Mishari al-‘Afasy; block-aligned like the verses; the mp3 itself loads only on play |

Also researched but not used:

- `/verses/by_key/{key}`: one request per āyah. It is used only in the measured baseline.
- `/quran/verses/qpc_hafs?chapter_number=` is a whole surah's text in one small response, but splitting it into words did not match the API's word list for 2 of 1,026 āyāt checked (surahs 1, 2, 3, 7, 9, 18, 55, 112, 114; both mismatches in Al-Baqarah). One has no non-breaking space before the āyah number, and one has an extra space. The word list is canonical, so the app uses it.
- `/chapter_recitations/{id}/{c}?segments=true` gives word timings, which were cut from scope.
- Tafsir endpoints were not used.

No Content API endpoint offers related, similar or "mutashābih" verses. The OpenAPI spec (106 paths) was searched for related, similar, compare and mutash. Comparison is therefore computed in this app at request time.

## Fonts

QF's [font guide](https://api-docs.quran.foundation/docs/tutorials/fonts/font-rendering/) pairs `text_qpc_hafs` with the **UthmanicHafs** font from its CDN (`https://verses.quran.foundation/fonts/quran/hafs/uthmanic_hafs/UthmanicHafs1Ver18.woff2`, about 86 KB). Loading it from the CDN at runtime is allowed. Bundling it requires an active Developer Console account plus credit, so the app loads it from the CDN and credits "Quran fonts provided by Quran Foundation" in the footer. Its metrics, read from the file with fontTools, are units per em 2048, ascent 2400 and descent 1200, giving a content box of 1.758 em. Āyāt use `line-height: 2.2`.

## User APIs (not used)

Sign-in uses OAuth2 Authorization Code + PKCE. User APIs (bookmarks, reading sessions, activity days, App State) need user-delegated tokens and approved scopes. App State's lifecycle page says some launch-policy decisions "remain unapproved". Scope review cut these from this project.

## QF developer privacy checklist

Read from <https://api-docs.quran.foundation/legal/developer-privacy/> on 18 October 2026. Each item is mapped to `/privacy` (`app/privacy/page.tsx`); `test/privacy.test.ts` fails if any mapped statement disappears.

Statuses:
- **Met**: the policy says it, and the app does it.
- **Deploy**: needs a fact that exists only once the app is hosted. It is left as a visible `[placeholder]`, never invented.
- **Confirm**: a commitment Hamza must confirm he keeps.
- **N/A**: does not apply, with the reason stated in the policy.

| Checklist item | Status |
|---|---|
| App name, use of QF APIs | Met |
| Quran.com and QuranReflect named | Met |
| Effective date | Met |
| All data types listed, with purpose | Met. Local list and preferences; verse references in requests; host access logs; QF content with no personal data |
| No advertising profiles; not sold, mined or repurposed; no AI training without consent | Met |
| Religious data acknowledged as sensitive; explicit opt-in before collecting any | Met. The app collects none; the list stays on the device; opt-in is promised before any future account sync |
| Sub-processors named, with privacy links | Met: Cloudflare (hosting, Workers KV, logs) with cloudflare.com/privacypolicy; QF with quran.com/privacy |
| Data-protection agreements with sub-processors | **Confirm**: Cloudflare's customer terms and data processing addendum for this account |
| TLS, encryption at rest, access controls, secret rotation | TLS: Met (HTTPS). At-rest encryption of Cloudflare logs and KV: **Confirm** (left in brackets). Access and MFA: **Confirm**. Rotation every 90 days: **Confirm** |
| Incident response under 24 hours; Security Rule 6.9 referenced | Referenced. **Confirm** (the rule text itself was not available to me) |
| OAuth revocation explained, with link to the endpoint | N/A (no user OAuth). Explained, and QF's revocation docs linked |
| "Delete My Data" in the app | Met. Button on `/privacy` clears everything the app stored in the browser |
| Right to access and correct | Met (the Review page) |
| Retained only while the account is active; hard-delete within 30 days; backups within 90 days | No accounts. Log deletion within 30 days and backups within 90 days on request: Met as a commitment. Workers Logs retention: Met (7 days Paid, 3 days Free, per Cloudflare's docs; per-request invocation logs turned off) |
| Data deleted when the QF account is deleted | N/A. The app holds no QF account data; stated |
| Not for under-13s; underage sign-ups blocked | Met. No sign-up exists |
| International transfers and SCCs | Stated. Region: Cloudflare's global network |
| How changes are notified | Met (notice on the site, new effective date) |
| Email and postal address; reply within 30 days | Email hamza@inheritingislam.com: Met. Postal address: **Deploy** (`[postal address]`) |

## Tafsir and reflections (researched 18 October 2026)

**Tafsir: Content API, works with the app's client-credentials token.** The OpenAPI spec lists no extra security for these routes.

- `GET /resources/tafsirs` lists the available tafsirs.
- `GET /tafsirs/{resource_id}/by_ayah/{ayah_key}` returns one passage: `text` (HTML), `resource_name`, `translated_name`, and `verses`, the keys the passage covers. A passage can explain several āyāt together; for example, Ibn Kathir explains 2:122–2:123 as one passage.
- There are also `by_chapter`, `by_page`, `by_juz` and similar range routes, and `/quran/tafsirs/{id}`.
- On the public endpoint the list includes:
  - English: 169 Ibn Kathir (Abridged), 168 Ma'arif al-Qur'an, 817 Tazkirul Quran.
  - Arabic: 91 al-Sa'di, 16 al-Muyassar, 14 Ibn Kathir, 15 al-Tabari, 90 al-Qurtubi, 93 al-Wasit, 94 al-Baghawi.
  - Others in Bengali, Urdu, Russian and Kurdish.
- The app offers 169 (default), 91, 16 and 14, but only those the API lists. Whether pre-live serves the same set is not yet verified (no credentials).
- **HTML handling.** English passages use `<h2>`, `<p>` and `<div class="arabic uthmani">` (Arabic quotations). Arabic passages use `<p>` with `<span class="arabic qpc-hafs">` for Qur'anic quotes. `lib/tafsir/parse.ts` turns this into plain-text runs and never injects HTML.

**QuranReflect: not added.** The Content API spec lists `GET /quran-reflect/v1/posts/feed`. It can filter by āyah (`filter[references][0][chapterId|from|to]`, `filter[postTypeIds]=1` for reflections, `filter[verifiedOnly]`), and `GET /quran-reflect/v1/posts/{id}`. QF's docs say these need the `post.read` scope. That scope is approved per client and is listed among the user scopes. Whether a client-credentials token can carry it could not be verified without credentials. As instructed (no OAuth), the app links out instead:
- `https://quran.com/{chapter}/{verse}/reflections` was checked: it redirects to `/al-baqarah/48/reflections`, which shows the āyah's QuranReflect reflections.
- `quranreflect.com/{c}/{v}` also works, but redirected to the Arabic interface from this network.

Next step: ask QF whether `post.read` can be granted to a backend client. If yes, show 2–3 verified reflections per āyah, verbatim with author and link, through the same age-limited cache.
