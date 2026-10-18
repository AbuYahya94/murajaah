/**
 * Visual + typesetting check against a running server.
 *
 *   pnpm build && pnpm start -p 3100 &
 *   node scripts/screenshots.mjs [baseUrl] [outDir]
 *
 * For each page × viewport × colour scheme it saves a PNG and verifies:
 *  - the UthmanicHafs face actually loaded (a silent fallback to a system
 *    Arabic font looks plausible and is wrong);
 *  - no Arabic leaf run's measured ink exceeds its line box (mark clipping);
 *  - no horizontal page overflow at phone width.
 * Exits non-zero if any check fails.
 */
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3100";
const out = process.argv[3] ?? "docs/screenshots";
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
mkdirSync(out, { recursive: true });

const pages = [
  ["home", "/"],
  ["surah-1", "/surah/1"],
  ["surah-2", "/surah/2"],
  ["surah-2-compact", "/surah/2"],
  ["compare-2-48-2-123", "/compare/2:48/2:123"],
  ["compare-2-153-2-257", "/compare/2:153/2:257"],
  ["pick-2-48", "/compare/2:48"],
  ["review", "/review"],
  ["privacy", "/privacy"],
];
const viewports = [
  ["phone", { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ["desktop", { width: 1440, height: 900, deviceScaleFactor: 1 }],
  // Browser zoom 200%: a 720 CSS-px wide viewport at device scale 2 is what a
  // 1440 px window shows at 200% zoom.
  ["zoom200", { width: 720, height: 900, deviceScaleFactor: 2 }],
];
const schemes = ["light", "dark"];

// UthmanicHafs1Ver18 metrics read from the font (hhea): ascent 2400, descent 1200, upm 2048.
const ASC = 2400 / 2048;
const DESC = 1200 / 2048;

const only = process.env.ONLY?.split(",");
const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
let failures = 0;
for (const [name, path] of pages.filter(([n]) => !only || only.includes(n))) {
  for (const [vp, viewport] of viewports) {
    for (const scheme of vp === "zoom200" ? ["light"] : schemes) {
      const page = await browser.newPage();
      await page.setViewport(viewport);
      await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
      if (name.endsWith("-compact")) {
        await page.evaluateOnNewDocument(() => {
          try {
            localStorage.setItem("murajaah:prefs:v1", JSON.stringify({ translation: true, density: "compact" }));
          } catch {}
        });
      }
      if (name === "review") {
        // Synthetic local state: a few saved keys, so the list is not empty.
        await page.evaluateOnNewDocument(() => {
          try {
            localStorage.setItem(
              "murajaah:review:v1",
              JSON.stringify([
                { key: "2:48|2:123", added: "2026-10-18" },
                { key: "1:5", added: "2026-10-17" },
                { key: "2:255", added: "2026-10-16", revised: "2026-10-17" },
              ]),
            );
          } catch {}
        });
      }
      await page.goto(base + path, { waitUntil: "load", timeout: 60000 });
      if (name === "review") await page.waitForSelector(".verse .ayah", { timeout: 20000 }).catch(() => {});
      await page.evaluate(() => document.fonts.ready);
      await new Promise((r) => setTimeout(r, 400));
      const report = await page.evaluate(
        (ASC, DESC) => {
          const cx = document.createElement("canvas").getContext("2d");
          const problems = [];
          const runs = [...document.querySelectorAll('[lang="ar"]')].filter((el) => !el.querySelector('[lang="ar"]') && el.textContent.trim());
          let quranRuns = 0;
          for (const el of runs) {
            const cs = getComputedStyle(el);
            if (!cs.fontFamily.includes("UthmanicHafs")) continue;
            quranRuns++;
            const fs = parseFloat(cs.fontSize);
            const lh = cs.lineHeight === "normal" ? fs * (ASC + DESC) : parseFloat(cs.lineHeight);
            const half = (lh - (ASC + DESC) * fs) / 2;
            cx.font = `${fs}px ${cs.fontFamily}`;
            for (const word of el.textContent.split(/\s+/).filter(Boolean)) {
              const m = cx.measureText(word);
              if (m.actualBoundingBoxAscent > ASC * fs + half + 0.5 || m.actualBoundingBoxDescent > DESC * fs + half + 0.5) {
                problems.push(`ink overflow in .${el.className || el.tagName} at ${fs}px`);
              }
            }
          }
          const fontOk = document.fonts.check('32px "UthmanicHafs"');
          const loaded = [...document.fonts].filter((f) => f.family.includes("UthmanicHafs")).map((f) => f.status);
          // Compare with the VISUAL viewport: on mobile emulation innerWidth grows with the overflow it should reveal.
          const overflowX = document.documentElement.scrollWidth > (window.visualViewport?.width ?? window.innerWidth) + 1;
          return { quranRuns, problems, fontOk, loaded, overflowX };
        },
        ASC,
        DESC,
      );
      const file = `${out}/${name}-${vp}-${scheme}.png`;
      await page.screenshot({ path: file, fullPage: process.env.FULL === "1" });
      const bad = (report.quranRuns > 0 && !report.loaded.includes("loaded")) || report.problems.length > 0 || report.overflowX;
      if (bad) failures++;
      console.log(`${bad ? "FAIL" : "ok  "} ${file} runs=${report.quranRuns} font=${report.loaded.join("/") || "-"} ink=${report.problems.length} overflowX=${report.overflowX} ${[...new Set(report.problems)].join("; ")}`);
      await page.close();
    }
  }
}
await browser.close();
process.exit(failures ? 1 : 0);
