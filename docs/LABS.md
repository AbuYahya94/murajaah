# Quran Foundation Labs: submission notes

Nothing has been submitted. These notes record what the form asks for, as read from <https://labs.quran.com> on 18 October 2026, so a submission can be prepared later. The app does not depend on Labs.

## What Labs is

In the page's words, Labs is "where the Quran.com team builds and tests new ideas, and where outside builders can submit Quran-related projects for feedback and, in time, real users." Submissions are accepted year-round, and "every submission gets a real answer."

## The form ("Submit your project" dialog)

| Field | Required | Draft for Murājaʿah |
|---|---|---|
| Your name | yes | Hamza Abdul-Tawwaab |
| Email | yes | (Hamza's choice) |
| Project title | yes | Murājaʿah: compare look-alike āyāt word by word |
| Description | yes | A small revision aid for ḥuffāẓ, built on QF's Content APIs. Read Al-Fātiḥah and Al-Baqarah verbatim. Put two āyāt side by side with the differing words marked (a textual comparison computed on request), and keep a private review-again list stored only in the browser. Server-rendered and cached under the 7-day content limit; 0 upstream API calls per session when warm. |
| Link to project, prototype or repo | optional | public GitHub repo (after Hamza publishes it) and a deployed URL, if any |
| Stage | yes | Prototype (Beta only once it runs on production credentials) |
| Platform | optional | Web |
| Hoping for | optional | Honest feedback; Scholarly review (the example pairs and the comparison wording) |

## Before submitting

- Create the Developer Console app and run against pre-live with real credentials (`pnpm e2e` with real `QF_*` env vars). See `docs/API-NOTES.md`.
- Deploy somewhere public. Production content access is needed before offering surahs beyond 1–2.
- Generate 2–3 screenshots locally with `pnpm screenshots` (compare page, phone and desktop) and attach them to the submission. They are not committed, because they show API Qur'an text.
- Keep the wording textual: no claims of uniqueness or scholarly review that has not happened.
