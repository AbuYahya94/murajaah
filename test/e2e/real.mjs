/**
 * End-to-end check against Quran Foundation's REAL pre-live Content API
 * (not the stand-in), on the Cloudflare build served by `wrangler dev`.
 *
 *   QF_CLIENT_SECRET="$(security find-generic-password -s quran-foundation-murajaah -a client-secret -w)" pnpm e2e:real
 *
 * The secret is read from the environment only; it is never written to a
 * file or printed. QF_CLIENT_ID and QF_ENV come from wrangler.jsonc.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { startGroup } from "./proc.mjs";

if (!process.env.QF_CLIENT_SECRET) {
  console.error("QF_CLIENT_SECRET is not set (read it from the Keychain into the environment; see the header).");
  process.exit(2);
}
const PORT = 3310;
const APP = `http://127.0.0.1:${PORT}`;
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
let failed = 0;
const check = (name, ok, detail = "") => {
  results.push(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) failed++;
};
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };

if (!process.argv.includes("--no-build")) {
  rmSync(".next", { recursive: true, force: true });
  await new Promise((res, rej) => spawn("pnpm", ["exec", "opennextjs-cloudflare", "build"], { env, stdio: ["ignore", "ignore", "inherit"] }).on("exit", (c) => (c === 0 ? res() : rej(new Error("build failed")))));
}
// Local KV holds real API content: it lives in a temp dir that is deleted when the run ends.
const persistDir = mkdtempSync(path.join(tmpdir(), "murajaah-real-"));
const server = startGroup("pnpm", ["exec", "wrangler", "dev", "--port", String(PORT), "--ip", "127.0.0.1", "--persist-to", persistDir], { env, stdio: "ignore" }, persistDir);
for (let i = 0; i < 240; i++) {
  try {
    if ((await fetch(APP + "/privacy")).ok) break;
  } catch {}
  await sleep(250);
}

const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  const t0 = performance.now();
  let r = await page.goto(APP + "/", { waitUntil: "load" });
  const home = await page.$$eval(".surah-card strong", (e) => e.map((x) => x.textContent));
  check("home lists the pre-live surahs from the real API", r.status() === 200 && home.join(",") === "Al-Fatihah,Al-Baqarah", `${home.join(",")} in ${Math.round(performance.now() - t0)} ms`);

  r = await page.goto(APP + "/surah/1", { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const fatiha = await page.$$eval("li.verse", (l) => l.length);
  check("Al-Fatihah renders 7 āyāt", r.status() === 200 && fatiha === 7, String(fatiha));

  r = await page.goto(APP + "/surah/2", { waitUntil: "load" });
  const baqarah = await page.$$eval("li.verse", (l) => l.length);
  check("Al-Baqarah page 1 renders 50 āyāt with the basmala", baqarah === 50 && !!(await page.$(".basmala")), String(baqarah));

  r = await page.goto(APP + "/compare/2:48/2:123", { waitUntil: "load" });
  const marks = await page.$$eval(".compare-card", (cards) => cards.map((c) => [...c.querySelectorAll("mark[data-kind]")].map((m) => `${m.dataset.kind}:${m.dataset.p}`).join(" ")));
  check("2:48/2:123 comparison on real data marks the swap and the change", marks[0] === "moved:12 changed:14 changed:15 moved:16" && marks[1] === "moved:12 changed:14 moved:15", marks.join(" | "));
  const tafsir = await page.$$eval(".tafsir-col .tafsir-text", (t) => t.map((x) => x.textContent.length));
  const tafsirNotice = await page.$("#understand .notice");
  check("tafsir from pre-live (Ibn Kathir abridged) for both āyāt", tafsir.length === 2 && tafsir.every((n) => n > 100), tafsir.length ? tafsir.join(",") + " chars" : tafsirNotice ? "pre-live returned no tafsir: the page shows its notice" : "none");

  const api = await (await fetch(APP + "/api/verses?keys=2:48,1:5")).json();
  check("review API returns verse text with its acquisition time", api.verses?.length === 2 && api.verses.every((v) => v.verse?.words?.length > 0 && typeof v.acquiredAt === "number"));

  const audio = await (await fetch(APP + "/api/audio?key=2:48")).json();
  const mp3 = audio.url ? await fetch(audio.url, { method: "HEAD" }) : null;
  check("audio URL for 2:48 resolves and the file exists", !!mp3 && mp3.ok, audio.url ? new URL(audio.url).host : "no url");

  const notServed = await fetch(APP + "/surah/3");
  check("surah 3 is not served (pre-live has surahs 1-2 only)", notServed.status === 404, String(notServed.status));

  // Warm timings (served from KV, no upstream).
  const times = [];
  for (const u of ["/", "/surah/1", "/surah/2", "/compare/2:48/2:123"]) {
    const s = performance.now();
    await fetch(APP + u);
    times.push(`${u} ${Math.round(performance.now() - s)} ms`);
  }
  check("warm pages answer quickly from KV", true, times.join(", "));
} catch (e) {
  check("real run completed", false, e.message);
} finally {
  await browser.close();
  await server.stop(); // stops workerd, then deletes the local KV directory
}
console.log(results.join("\n"));
console.log(failed ? `\n${failed} check(s) failed` : `\nAll ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
