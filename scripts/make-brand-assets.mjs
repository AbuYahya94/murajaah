/**
 * Builds the icon PNGs and the brand-only share image from the brand SVGs
 * in public/brand (concept 3). No app screenshot and no Qur'anic text.
 *
 *   node scripts/make-brand-assets.mjs
 *
 * Writes: app/apple-icon.png (180), public/brand/icon-192.png,
 * public/brand/icon-512.png, public/brand/icon-{16,32,48}.png (for the .ico),
 * public/og.png (1200x630): the wordmark, name, tagline and an abstract diff
 * motif drawn with plain shapes (no letters).
 */
import { readFileSync } from "node:fs";
import puppeteer from "puppeteer-core";

const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await puppeteer.launch({ executablePath: chrome, headless: true });

async function renderSvg(file, size, out) {
  const svg = readFileSync(file, "utf8").replace(/width="\d+" height="\d+"/, "");
  const page = await browser.newPage();
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: out, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
}

for (const s of [16, 32, 48]) await renderSvg("public/brand/favicon-32.svg", s, `public/brand/icon-${s}.png`);
await renderSvg("public/brand/app-icon-180.svg", 180, "app/apple-icon.png");
await renderSvg("public/brand/app-icon-180.svg", 192, "public/brand/icon-192.png");
await renderSvg("public/brand/app-icon-180.svg", 512, "public/brand/icon-512.png");

// Brand-only share image. It must contain NO Qur'anic text: QF content may not
// be stored beyond the age limit, and a committed image would store it
// forever. The right side is an abstract "diff" motif: two rows of soft
// word-shaped bars, two dashed boxes that swap places, one underlined change.
const wordmark = readFileSync("public/brand/wordmark-light.svg", "utf8");
const bar = (w, cls = "") => `<span class="bar ${cls}" style="width:${w}px"></span>`;
const rowA = [bar(70), bar(46), bar(58, "moved"), bar(40), bar(64, "changed"), bar(52, "moved"), bar(36), bar(60)].join("");
const rowB = [bar(70), bar(46), bar(52, "moved"), bar(40), bar(44, "changed"), bar(58, "moved"), bar(36), bar(60)].join("");
const og = await browser.newPage();
await og.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
await og.setContent(`<!doctype html><html><head><style>
  body{margin:0;width:1200px;height:630px;background:#faf8f3;font-family:"Helvetica Neue",Helvetica,Arial,sans-serif;color:#1b3152;overflow:hidden;position:relative}
  .left{position:absolute;left:64px;top:70px;width:440px}
  .wm svg{width:300px;height:auto;display:block}
  .latin{font-size:30px;font-weight:600;margin-top:18px;letter-spacing:-0.01em}
  .tag{font-size:40px;line-height:1.15;font-weight:600;margin-top:36px;letter-spacing:-0.02em}
  .sub{font-size:20px;line-height:1.45;color:#4b5868;margin-top:18px}
  .foot{position:absolute;left:64px;bottom:44px;font-size:16px;color:#6b7684}
  .gold{display:inline-block;width:10px;height:10px;border-radius:50%;background:#a27e43;margin-right:10px;vertical-align:middle}
  .card{position:absolute;right:64px;top:50%;transform:translateY(-50%);width:540px;background:#fff;border:1px solid #e3ded3;border-radius:18px;box-shadow:0 18px 48px rgb(27 49 82 / 14%);padding:34px 36px;display:grid;gap:30px}
  .lbl{font-size:13px;font-weight:600;letter-spacing:.08em;color:#8a93a1;text-transform:uppercase;margin-bottom:12px}
  .row{display:flex;flex-direction:row-reverse;flex-wrap:wrap;gap:12px 10px}
  .bar{display:inline-block;height:22px;border-radius:7px;background:#e7e2d8}
  .moved{background:#dff3f0;outline:2px dashed #0d7a70;outline-offset:-2px}
  .changed{background:#fcefc9;box-shadow:inset 0 -3px 0 #b26b00}
</style></head><body>
  <div class="left">
    <div class="wm">${wordmark}</div>
    <div class="latin">Murāja‘ah</div>
    <div class="tag">Keep look-alike āyāt apart.</div>
    <div class="sub">Two āyāt side by side, every differing word marked, the tafsir of both, and a private note to rehearse from memory.</div>
  </div>
  <div class="foot"><span class="gold"></span>Built on Quran Foundation APIs · An Inheriting Islam project</div>
  <div class="card" aria-hidden="true">
    <div><div class="lbl">First āyah</div><div class="row">${rowA}</div></div>
    <div><div class="lbl">Second āyah</div><div class="row">${rowB}</div></div>
  </div>
</body></html>`);
await og.evaluate(() => document.fonts.ready);
await og.screenshot({ path: "public/og.png" });
await browser.close();
console.log("brand assets written");
