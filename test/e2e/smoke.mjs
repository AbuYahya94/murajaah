/**
 * End-to-end smoke test of the production build.
 *
 *   pnpm e2e
 *
 * Builds and starts the app in credentialed (pre-live) mode against a local
 * stand-in gateway (./standin-gateway.mjs) that enforces QF's OAuth2 and
 * header contract and serves real Content API data. Then, in headless Chrome:
 * reader -> comparison -> review list -> reload persistence, translation
 * preference, audio, keyboard operation, token refresh after expiry, 401
 * recovery, API-down error state with retry, offline notice, dead-link crawl
 * and console errors. Uses only synthetic local state. Steps are ordered so
 * the token, 401 and outage checks each need data not yet in the cache.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, openSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { startGroup } from "./proc.mjs";
import { startStandIn } from "./standin-gateway.mjs";

const GW = 9401;
const PORT = 3300;
const CF = process.env.E2E_TARGET === "cf";
const APP = `http://127.0.0.1:${PORT}`;
const TTL = 64; // seconds; the client refreshes 60 s before expiry, so a token is fresh for ~4 s
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: "1",
  QF_CLIENT_ID: "e2e-client",
  QF_CLIENT_SECRET: "e2e-secret",
  QF_ENV: "prelive",
  QF_CONTENT_BASE: `http://localhost:${GW}/content/api/v4`,
  QF_AUTH_BASE: `http://localhost:${GW}`,
};

const results = [];
let failed = 0;
function check(name, ok, detail = "") {
  results.push(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) failed++;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const gw = (path) => fetch(`http://localhost:${GW}${path}`).then((r) => r.json());

const { server: gateway } = await startStandIn({ port: GW, clientId: env.QF_CLIENT_ID, clientSecret: env.QF_CLIENT_SECRET, ttlSeconds: TTL });

rmSync(".next", { recursive: true, force: true });
await new Promise((resolve, reject) => {
  // E2E_TARGET=cf: the Cloudflare Workers build (OpenNext), served by `wrangler dev` (workerd, local KV).
  const b = spawn("pnpm", CF ? ["exec", "opennextjs-cloudflare", "build"] : ["exec", "next", "build"], { env, stdio: ["ignore", "ignore", "inherit"] });
  b.on("exit", (c) => (c === 0 ? resolve() : reject(new Error("build failed"))));
});
check("production build succeeds in pre-live mode (no content is fetched or stored at build)", (await gw("/__stats")).contentRequests === 0);

async function startApp(extraEnv = {}) {
  try {
    await fetch(APP + "/privacy");
    throw new Error(`port ${PORT} is already in use; stop that server first`);
  } catch (e) {
    if (String(e.message).startsWith("port")) throw e;
  }
  // Own process group, so stopping it also stops the server's children.
  const log = openSync(process.env.E2E_SERVER_LOG ?? "/dev/null", "a");
  const all = { ...env, ...extraEnv };
  const persistDir = CF ? mkdtempSync(path.join(tmpdir(), "murajaah-kv-")) : null;
  const args = CF
    ? [
        "exec",
        "wrangler",
        "dev",
        "--port",
        String(PORT),
        "--ip",
        "127.0.0.1",
        // A fresh local KV per start, like a fresh deployment (deleted on stop).
        "--persist-to",
        persistDir,
        ...["QF_CLIENT_ID", "QF_ENV", "QF_CONTENT_BASE", "QF_AUTH_BASE", "QF_CONTENT_MAX_AGE_MS"].filter((k) => all[k]).flatMap((k) => ["--var", `${k}:${all[k]}`]),
      ]
    : ["exec", "next", "start", "-p", String(PORT)];
  // The secret reaches wrangler dev through the process environment (wrangler.jsonc "secrets.required").
  const proc = startGroup("pnpm", args, { env: all, stdio: ["ignore", log, log] }, persistDir);
  for (let i = 0; i < (CF ? 240 : 80); i++) {
    try {
      if ((await fetch(APP + "/privacy")).ok) return proc;
    } catch {}
    await sleep(250);
  }
  throw new Error("app did not start");
}
let app = await startApp();

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
let consoleErrors = [];
page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
page.on("pageerror", (e) => consoleErrors.push(String(e)));
const links = new Set();
const harvest = async () => (await page.$$eval("a[href^='/']", (as) => as.map((a) => a.getAttribute("href")))).forEach((h) => links.add(h.split("#")[0]));

try {
  // 1. Reader
  await page.goto(APP + "/surah/2", { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const verses = await page.$$eval("li.verse", (l) => l.length);
  const font = await page.evaluate(() => [...document.fonts].some((f) => f.family === "UthmanicHafs" && f.status === "loaded"));
  check("reader renders 50 āyāt of Al-Baqarah in UthmanicHafs", verses === 50 && font, `${verses} āyāt, font ${font}`);
  const st = await gw("/__stats");
  check("first request fetched one client-credentials token and real content", st.tokenRequests === 1 && st.forwarded > 0 && st.unauthorized === 0, JSON.stringify(st));
  const basmala = await page.$(".basmala");
  check("Al-Baqarah opens with the basmala (from the API's 1:1)", !!basmala);
  await harvest();

  // 2. Reader marks look-alikes, then comparison via the menu and the suggestion
  const chip = await page.$eval('li#v48 .similar-chip', (a) => a.getAttribute("href")).catch(() => null);
  check("reader shows a quiet 'Similar' chip on 2:48 pointing to 2:123", chip === "/compare/2:48/2:123", String(chip));
  await page.click("li#v48 details.menu summary");
  await page.click('li#v48 a[href="/compare/2:48"]');
  await page.waitForSelector("#pick-h", { timeout: 30000 });
  const suggestions = await page.$$eval("a[href^='/compare/2:48/']", (as) => as.map((a) => a.getAttribute("href")));
  check("suggestions for 2:48 include 2:123", suggestions.includes("/compare/2:48/2:123"), suggestions.join(" "));
  await harvest();
  await page.click('a[href="/compare/2:48/2:123"]');
  await page.waitForSelector(".compare-card mark", { timeout: 30000 });
  // Exact positions on real API data: the swapped nouns and the changed verb phrase.
  const marked = await page.$$eval(".compare-card", (cards) =>
    cards.map((c) => [...c.querySelectorAll("mark[data-kind]")].map((m) => `${m.dataset.kind}:${m.dataset.p}`).join(" ")),
  );
  check(
    "2:48/2:123 marks the swap and the substitution at exact positions",
    marked[0] === "moved:12 changed:14 changed:15 moved:16" && marked[1] === "moved:12 changed:14 moved:15",
    marked.join(" | "),
  );
  const headline = await page.$eval(".diff-list", (l) => [...l.querySelectorAll(".tag")].map((t) => t.textContent).join(","));
  check("summary names an order swap and a word change", headline === "Order swapped,Different words", headline);
  // Dissimilar āyāt are never suggested: 2:257 must not appear among 2:153's suggestions.
  await page.goto(APP + "/compare/2:153", { waitUntil: "load" });
  const sugg153 = await page.$$eval("a[href^='/compare/2:153/']", (as) => as.map((a) => a.getAttribute("href")));
  check("2:257 is never suggested for 2:153 (too dissimilar)", !sugg153.includes("/compare/2:153/2:257"), sugg153.join(" ") || "no suggestions");
  // A moved word whose vowels also differ (the divine name in 2:153 and 2:257).
  await page.goto(APP + "/compare/2:153/2:257", { waitUntil: "load" });
  const allah = await page.$$eval(".compare-card", (cards) =>
    cards.map((c) => [...c.querySelectorAll("mark[data-detail]")].map((m) => `${m.dataset.kind}+${m.dataset.detail}:${m.dataset.p}`).join(" ")),
  );
  check("2:153/2:257 marks the moved divine name as moved AND vowels differ", allah[0] === "moved+vowels:8" && allah[1] === "moved+vowels:1", allah.join(" | "));
  // Swap sides must mirror, not re-decide, the marks.
  await page.goto(APP + "/compare/2:123/2:48", { waitUntil: "load" });
  const swapped = await page.$$eval(".compare-card", (cards) =>
    cards.map((c) => [...c.querySelectorAll("mark[data-kind]")].map((m) => `${m.dataset.kind}:${m.dataset.p}`).join(" ")),
  );
  check("swapping sides mirrors the marks exactly", swapped[0] === marked[1] && swapped[1] === marked[0], swapped.join(" | "));
  await page.goto(APP + "/compare/2:48/2:123", { waitUntil: "load" });
  await harvest();

  // Understand: tafsir for both āyāt, and the differing words found in it.
  const tafsirCols = await page.$$eval(".tafsir-col", (cols) => cols.map((c) => (c.querySelector(".tafsir-text")?.textContent ?? "").length));
  check("tafsir loads for both āyāt (verbatim, attributed)", tafsirCols.length === 2 && tafsirCols.every((n) => n > 100) && !!(await page.$(".tafsir-col .attribution")), tafsirCols.join(","));
  const findChip = await page.$("#understand a.mention-chip");
  const target = findChip ? await findChip.evaluate((a) => a.getAttribute("href")) : null;
  if (findChip) await findChip.click();
  await sleep(300);
  const jumped = await page.evaluate(() => {
    const t = document.querySelector(":target");
    return t ? t.tagName + "." + t.className : null;
  });
  check("a differing word is found in the tafsir, highlighted, and the jump link lands on it", !!target && jumped === "MARK.mention", `${target} -> ${jumped}`);

  // Find-in-tafsir keeps letters distinct: in 2:22/2:21 with Ibn Kathir (Arabic), "maa'" (water) must not light up "maa".
  await page.goto(APP + "/compare/2:22/2:21?tafsir=14", { waitUntil: "load" });
  const falseHits = await page.$$eval("#understand mark.mention", (ms) => ms.filter((m) => m.textContent.replace(/[\u064B-\u0652]/g, "") === String.fromCodePoint(0x645, 0x627)).length);
  const anyTafsir = await page.$$eval(".tafsir-col .tafsir-text", (t) => t.length);
  check("find-in-tafsir does not mark ma for ma' (2:22/2:21, Ibn Kathir Arabic)", anyTafsir === 2 && falseHits === 0, `${anyTafsir} columns, ${falseHits} false hits`);

  // Reflect: a private note on the pair persists across reloads.
  await page.goto(APP + "/compare/2:48/2:123#reflect", { waitUntil: "load" });
  await page.type("#pair-note", "Shafaah comes first in the earlier one.");
  await sleep(900);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#pair-note");
  const noteVal = await page.$eval("#pair-note", (t) => t.value);
  check("the pair note is saved locally and survives reload", noteVal === "Shafaah comes first in the earlier one.", noteVal);
  const reflectLinks = await page.$$eval('#reflect a[href*="/reflections"]', (as) => as.map((a) => a.getAttribute("href")));
  check("reflection links point at the right verse pages", reflectLinks.join(" ") === "https://quran.com/2/48/reflections https://quran.com/2/123/reflections", reflectLinks.join(" "));

  // 3. Review list: add with keyboard, reload, persists
  await page.focus('.compare-card button[aria-label="Review 2:48 again"]');
  await page.keyboard.press("Space");
  const pressed = await page.$eval('.compare-card button[aria-label^="Remove 2:48"]', (b) => b.getAttribute("aria-pressed"));
  check("review toggle operates from the keyboard", pressed === "true");
  await page.reload({ waitUntil: "load" });
  const still = await page.$('.compare-card button[aria-label^="Remove 2:48"][aria-pressed="true"]');
  check("review state survives reload", !!still);
  // Save the comparison as a confusion pair.
  await page.click(".chips button.btn-primary");
  check("comparison can be saved as a pair", !!(await page.$('.chips button[aria-pressed="true"]')));
  await page.click('a[href="/review"]');
  await page.waitForSelector(".rehearse .ayah", { timeout: 20000 });
  const titles = await page.$$eval(".review-title strong", (a) => a.map((x) => x.textContent));
  check("review list shows the saved pair and āyah", titles.includes("2:48 and 2:123") && titles.includes("2:48"), titles.join(" | "));
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector(".rehearse .ayah", { timeout: 20000 });
  const item = (await page.$$(".review-item"))[0];
  const firstRehearse = (await item.$$(".rehearse"))[0];
  const hidden0 = await firstRehearse.$$eval(".concealed", (l) => l.length);
  await (await firstRehearse.$$(".rehearse-bar button.btn"))[0].click(); // Next word
  const hidden1 = await firstRehearse.$$eval(".concealed", (l) => l.length);
  check("rehearsal starts concealed and reveals word by word", hidden0 > 0 && hidden1 === hidden0 - 1, `${hidden0} -> ${hidden1}`);
  // Reveal both āyāt of the pair: the note written on the comparison appears.
  for (const r of await item.$$(".rehearse")) {
    const btns = await r.$$(".rehearse-bar button.btn");
    for (const b of btns) if (/Show all/.test(await b.evaluate((e) => e.textContent))) await b.click();
  }
  await sleep(300);
  const reviewNote = await item.$eval(".review-note", (e) => e.textContent).catch(() => null);
  check("after both āyāt are revealed, Review shows the pair note", !!reviewNote && reviewNote.includes("Shafaah comes first"), String(reviewNote));
  const markBtn = await page.$$eval(".review-item .chips button", (bs) => bs.findIndex((b) => /Mark revised/.test(b.textContent)));
  await (await page.$$(".review-item .chips button"))[markBtn].click();
  const revised = await page.$$eval(".review-item .chips button", (bs) => bs.some((b) => /Revised today/.test(b.textContent)));
  check("mark revised works", revised);
  await harvest();

  // 4. Translation preference persists
  await page.goto(APP + "/surah/1", { waitUntil: "load" });
  await page.click(".switch");
  await page.reload({ waitUntil: "load" });
  const tr = await page.evaluate(() => document.documentElement.dataset.translation);
  const hidden = await page.$eval(".verse .translation-block", (e) => getComputedStyle(e).display === "none");
  check("translation preference applies before paint after reload", tr === "off" && hidden);
  await page.click(".switch");

  // 5. Audio
  const audioStatus = [];
  page.on("response", (r) => r.url().endsWith(".mp3") && audioStatus.push(r.status()));
  await page.click('li#v1 button[aria-label^="Play 1:1"]');
  await sleep(2500);
  const playing = await page.$eval("li#v1 .verse-bar button.icon-btn", (b) => b.getAttribute("aria-label"));
  check("audio for 1:1 loads and plays", audioStatus.some((s) => s === 200 || s === 206) && /^Pause/.test(playing), `${audioStatus.join(",")} ${playing}`);
  check("mini-player shows what is playing", (await page.$eval(".mini-player strong", (e) => e.textContent).catch(() => null)) === "1:1");
  await page.click('a[href="/review"]');
  await page.waitForSelector(".review-item", { timeout: 20000 });
  await sleep(300);
  const after = await page.$eval(".mini-player .icon-btn", (b) => b.getAttribute("aria-label")).catch(() => null);
  check("navigation pauses playback, the mini-player stays to resume", after === "Play 1:1", String(after));
  // On Review the URL is looked up on press: the label and the audio must be the same āyah.
  const reviewAudio = [];
  const onResp = (r) => r.url().endsWith(".mp3") && reviewAudio.push(r.url());
  page.on("response", onResp);
  const reviewItem = (await page.$$(".review-item"))[1]; // the single āyah 2:48
  await (await reviewItem.$(".rehearse-bar .icon-btn")).click();
  await sleep(2500);
  const miniKey = await page.$eval(".mini-player strong", (e) => e.textContent).catch(() => null);
  check("audio looked up on Review plays the labelled āyah", miniKey === "2:48" && reviewAudio.length > 0 && reviewAudio.every((u) => u.includes("002048")), `${miniKey} ${reviewAudio.join(",")}`);
  page.off("response", onResp);
  await page.click('.mini-player button[aria-label="Close player"]');

  // 6. Token refresh after expiry (a page whose audio block is not cached yet forces an upstream call)
  const t0 = (await gw("/__stats")).tokenRequests;
  await sleep((TTL - 60 + 1) * 1000);
  let res = await page.goto(APP + "/compare/2:60/2:70", { waitUntil: "load" });
  const t1 = (await gw("/__stats")).tokenRequests;
  check("token is refreshed after it nears expiry", res.status() === 200 && t1 > t0, `token requests ${t0} -> ${t1}`);

  // 7. 401 recovery: revoke every token, next upstream call refreshes once and succeeds
  await gw("/__revoke");
  const u0 = await gw("/__stats");
  res = await page.goto(APP + "/compare/2:210/2:220", { waitUntil: "load" });
  const u1 = await gw("/__stats");
  check("a 401 triggers one token refresh and the page still renders", res.status() === 200 && u1.unauthorized > u0.unauthorized && u1.tokenRequests > u0.tokenRequests);

  // 8. API down with nothing cached: fail closed with a friendly error, then retry.
  const errorsBefore = consoleErrors.length;
  await app.stop();
  for (let i = 0; i < 40; i++) {
    try {
      await fetch(APP + "/privacy");
      await sleep(250);
    } catch {
      break; // port closed: the old server is gone
    }
  }
  await gw("/__mode?m=down");
  app = await startApp();
  // A new visitor (fresh browser context), so nothing can come from this tab's history.
  const visitor = await (await browser.createBrowserContext()).newPage();
  await visitor.goto(APP + "/surah/1", { waitUntil: "load" });
  await visitor.waitForSelector("[role=alert] h1", { timeout: 15000 }).catch(() => {});
  const alert = await visitor.$eval("[role=alert] h1", (h) => h.textContent).catch(() => null);
  check("API outage with no fresh copy shows an error, not content", alert === "The Quran API did not answer" && !(await visitor.$("li.verse")), alert ?? "no alert");
  await gw("/__mode?m=up");
  await visitor.click("[role=alert] button");
  await visitor.waitForSelector("li.verse", { timeout: 20000 }).catch(() => {});
  check("Try again recovers once the API is back", !!(await visitor.$("li.verse")));
  await visitor.close();

  // 8b. Browser-side age limit. Restart with a 12-second limit (the env var
  // can only shorten the real 6-day limit), then let content age past it
  // while the API is down: an open tab, a history entry and the review list
  // must all stop showing it.
  const LIMIT = 12_000;
  async function restart(extra) {
    await app.stop();
    for (let i = 0; i < 40; i++) {
      try {
        await fetch(APP + "/privacy");
        await sleep(250);
      } catch {
        break;
      }
    }
    app = await startApp(extra);
  }
  await gw("/__mode?m=up");
  await restart({ QF_CONTENT_MAX_AGE_MS: String(LIMIT) });
  const aged = await (await browser.createBrowserContext()).newPage();
  aged.on("console", () => {});

  // Open tab.
  await aged.goto(APP + "/surah/1", { waitUntil: "load" });
  const hadText = !!(await aged.$("li.verse"));
  await gw("/__mode?m=down");
  await sleep(LIMIT + 2500);
  await aged.waitForSelector("[role=alert] h1", { timeout: 15000 }).catch(() => {});
  check("an open tab stops showing content once it passes the age limit (API down: error, not old text)", hadText && !(await aged.$("li.verse")) && !!(await aged.$("[role=alert] h1")));

  // History entry: leave the page by client navigation, let it age, go back.
  await gw("/__mode?m=up");
  await aged.goto(APP + "/surah/1", { waitUntil: "load" });
  await aged.click('footer a[href="/privacy"]');
  await aged.waitForSelector(".prose", { timeout: 15000 });
  await gw("/__mode?m=down");
  await sleep(LIMIT + 1000);
  await aged.goBack({ waitUntil: "load" }).catch(() => {});
  await aged.waitForSelector("[role=alert] h1", { timeout: 15000 }).catch(() => {});
  check("a history entry past the age limit is not shown from cache", !(await aged.$("li.verse")) && !!(await aged.$("[role=alert] h1")));

  // Review list content.
  await gw("/__mode?m=up");
  await aged.goto(APP + "/privacy", { waitUntil: "load" });
  await aged.evaluate(() => localStorage.setItem("murajaah:review:v1", JSON.stringify([{ key: "1:1", added: "2026-10-18" }])));
  await aged.goto(APP + "/review", { waitUntil: "load" });
  await aged.waitForSelector(".rehearse .ayah", { timeout: 15000 });
  await gw("/__mode?m=down");
  await sleep(LIMIT + 2500);
  await aged.waitForSelector(".notice-error", { timeout: 15000 }).catch(() => {});
  check("review-list text is dropped at the age limit and not shown while the API is down", !(await aged.$(".rehearse .ayah")) && !!(await aged.$(".notice-error")));
  await aged.close();
  await gw("/__mode?m=up");
  await restart({});
  consoleErrors = consoleErrors.slice(0, errorsBefore); // errors during the forced outages are expected

  // 9. Offline notice
  await page.goto(APP + "/review", { waitUntil: "load" });
  const errorsBeforeOffline = consoleErrors.length;
  await page.setOfflineMode(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await sleep(200);
  const offline = await page.$eval(".offline", (e) => e.textContent).catch(() => null);
  check("offline notice appears", !!offline);
  await page.setOfflineMode(false);
  consoleErrors = consoleErrors.slice(0, errorsBeforeOffline); // failed loads while offline are expected

  // Delete my data clears the list.
  await page.goto(APP + "/privacy", { waitUntil: "load" });
  await page.click("#delete-my-data button");
  await page.click('#delete-my-data button.btn-primary');
  const left = await page.evaluate(() => [localStorage.getItem("murajaah:review:v1"), localStorage.getItem("murajaah:notes:v1")]);
  check("'Delete my data' removes the stored list and notes", left[0] === null && left[1] === null, JSON.stringify(left));
  await harvest();

  // Deleting data in another tab clears the visible note here, and a later edit cannot restore it.
  await page.goto(APP + "/compare/2:48/2:123#reflect", { waitUntil: "load" });
  await page.waitForSelector("#pair-note");
  await page.type("#pair-note", "secret cue");
  await sleep(900);
  const other = await page.browserContext().newPage();
  await other.goto(APP + "/privacy", { waitUntil: "load" });
  await other.click("#delete-my-data button");
  await other.click("#delete-my-data button.btn-primary");
  await other.close();
  await sleep(500);
  const afterDelete = await page.$eval("#pair-note", (t) => t.value);
  await page.type("#pair-note", "new");
  await sleep(900);
  const storedAfter = await page.evaluate(() => localStorage.getItem("murajaah:notes:v1") ?? "");
  check("Delete my data in another tab clears the note here; a later edit does not restore it", afterDelete === "" && storedAfter.includes('"new"') && !storedAfter.includes("secret"), `${JSON.stringify(afterDelete)} ${storedAfter}`);

  // When the browser refuses storage, the note says it is NOT saved.
  const blockedCtx = await browser.createBrowserContext();
  const blocked = await blockedCtx.newPage();
  await blocked.evaluateOnNewDocument(() => {
    Storage.prototype.setItem = function () {
      throw new DOMException("quota", "QuotaExceededError");
    };
  });
  await blocked.goto(APP + "/compare/2:48/2:123#reflect", { waitUntil: "load" });
  await blocked.waitForSelector("#pair-note");
  await blocked.type("#pair-note", "cue");
  await sleep(900);
  const blockedMsg = await blocked.$eval(".pair-note-bar [role]", (e) => e.textContent);
  check("a note that could not be stored says 'Not saved', not 'Saved'", /^Not saved/.test(blockedMsg ?? ""), String(blockedMsg));
  // Leave and come back within the app (the note is still in this tab's memory): it must still say Not saved.
  await blocked.click('a[href="/review"]');
  await blocked.waitForFunction(() => location.pathname === "/review", { timeout: 15000 });
  await sleep(500);
  await blocked.goBack();
  await blocked.waitForSelector("#pair-note", { timeout: 15000 });
  await sleep(300);
  const afterNav = await blocked.$eval(".pair-note-bar [role]", (e) => e.textContent);
  check("after navigating away and back, a memory-only note still says 'Not saved'", /^Not saved/.test(afterNav ?? ""), String(afterNav));
  // Delete my data in another tab reaches this one even though nothing was ever stored (BroadcastChannel).
  const blockedOther = await blockedCtx.newPage();
  await blockedOther.goto(APP + "/privacy", { waitUntil: "load" });
  await blockedOther.click("#delete-my-data button");
  await blockedOther.click("#delete-my-data button.btn-primary");
  await sleep(600);
  const wiped = await blocked.$eval("#pair-note", (t) => t.value);
  check("a deletion in another tab wipes a memory-only note here too", wiped === "", JSON.stringify(wiped));
  await blockedCtx.close();

  // 10. Dead links
  const bad = [];
  for (const href of links) {
    const r = await fetch(APP + href, { redirect: "manual" });
    if (r.status >= 400) bad.push(`${href} ${r.status}`);
  }
  check(`no dead internal links (${links.size} checked)`, bad.length === 0, bad.join(", "));

  // 11. Console
  check("no console errors", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
} catch (e) {
  check("smoke run completed", false, e.message);
} finally {
  await browser.close();
  await app.stop();
  gateway.close();
}
console.log(results.join("\n"));
console.log(failed ? `\n${failed} check(s) failed` : `\nAll ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
