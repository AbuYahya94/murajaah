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
import { rmSync } from "node:fs";
import puppeteer from "puppeteer-core";
import { startStandIn } from "./standin-gateway.mjs";

const GW = 9401;
const PORT = 3300;
const APP = `http://localhost:${PORT}`;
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
  const b = spawn("pnpm", ["exec", "next", "build"], { env, stdio: ["ignore", "ignore", "inherit"] });
  b.on("exit", (c) => (c === 0 ? resolve() : reject(new Error("build failed"))));
});
const afterBuild = await gw("/__stats");
check("production build succeeds in pre-live mode, fetching a token", afterBuild.tokenRequests >= 1 && afterBuild.unauthorized === 0, `token requests ${afterBuild.tokenRequests}`);

// Start with an empty server data cache so the steps below make real upstream
// calls (prerendered pages are still served from the build).
rmSync(".next/cache/fetch-cache", { recursive: true, force: true });
const app = spawn("pnpm", ["exec", "next", "start", "-p", String(PORT)], { env, stdio: "ignore" });
for (let i = 0; i < 80; i++) {
  try {
    if ((await fetch(APP + "/")).ok) break;
  } catch {}
  await sleep(250);
}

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
  // Swap sides must mirror, not re-decide, the marks.
  await page.goto(APP + "/compare/2:123/2:48", { waitUntil: "load" });
  const swapped = await page.$$eval(".compare-card", (cards) =>
    cards.map((c) => [...c.querySelectorAll("mark[data-kind]")].map((m) => `${m.dataset.kind}:${m.dataset.p}`).join(" ")),
  );
  check("swapping sides mirrors the marks exactly", swapped[0] === marked[1] && swapped[1] === marked[0], swapped.join(" | "));
  await page.goto(APP + "/compare/2:48/2:123", { waitUntil: "load" });
  await harvest();

  // 3. Review list: add with keyboard, reload, persists
  await page.focus('.compare-card button[aria-label="Review 2:48 again"]');
  await page.keyboard.press("Space");
  const pressed = await page.$eval('.compare-card button[aria-label^="Remove 2:48"]', (b) => b.getAttribute("aria-pressed"));
  check("review toggle operates from the keyboard", pressed === "true");
  await page.reload({ waitUntil: "load" });
  const still = await page.$('.compare-card button[aria-label^="Remove 2:48"][aria-pressed="true"]');
  check("review state survives reload", !!still);
  await page.click('a[href="/review"]');
  await page.waitForSelector(".verse .ayah", { timeout: 20000 });
  const keys = await page.$$eval(".verse .verse-key", (a) => a.map((x) => x.textContent));
  check("review page lists the saved āyah with its text", keys.includes("2:48"), keys.join(","));
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector(".verse .ayah", { timeout: 20000 });
  await page.click(".verse button.btn"); // Mark revised
  const revised = await page.$eval(".verse button.btn", (b) => b.textContent);
  check("mark revised works", /Revised today/.test(revised));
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
  await page.click("li#v1 .verse-bar button.icon-btn");

  // 6. Token refresh after expiry (uncached page forces an upstream call)
  const t0 = (await gw("/__stats")).tokenRequests;
  await sleep((TTL - 60 + 1) * 1000);
  let res = await page.goto(APP + "/compare/2:101/2:151", { waitUntil: "load" });
  const t1 = (await gw("/__stats")).tokenRequests;
  check("token is refreshed after it nears expiry", res.status() === 200 && t1 > t0, `token requests ${t0} -> ${t1}`);

  // 7. 401 recovery: revoke every token, next upstream call refreshes once and succeeds
  await gw("/__revoke");
  const u0 = await gw("/__stats");
  res = await page.goto(APP + "/compare/2:201/2:251", { waitUntil: "load" });
  const u1 = await gw("/__stats");
  check("a 401 triggers one token refresh and the page still renders", res.status() === 200 && u1.unauthorized > u0.unauthorized && u1.tokenRequests > u0.tokenRequests);

  // 8. API down: graceful error with retry
  const errorsBefore = consoleErrors.length;
  await gw("/__mode?m=down");
  await page.goto(APP + "/compare/1:2/1:3", { waitUntil: "load" });
  const alert = await page.$eval("[role=alert] h1", (h) => h.textContent).catch(() => null);
  check("API outage shows a graceful error state", alert === "The Quran API did not answer", alert ?? "no alert");
  await gw("/__mode?m=up");
  await page.click("[role=alert] button");
  await page.waitForSelector(".compare-card", { timeout: 20000 }).catch(() => {});
  check("Try again recovers once the API is back", !!(await page.$(".compare-card")));
  consoleErrors = consoleErrors.slice(0, errorsBefore); // errors during the forced outage are expected

  // 9. Offline notice
  await page.goto(APP + "/review", { waitUntil: "load" });
  await page.setOfflineMode(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await sleep(200);
  const offline = await page.$eval(".offline", (e) => e.textContent).catch(() => null);
  check("offline notice appears", !!offline);
  await page.setOfflineMode(false);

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
  app.kill();
  gateway.close();
}
console.log(results.join("\n"));
console.log(failed ? `\n${failed} check(s) failed` : `\nAll ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
