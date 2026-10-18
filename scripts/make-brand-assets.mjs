/**
 * Builds the icon PNGs and the share image from the brand SVGs in
 * public/brand (concept 3) and a real screenshot of the running app.
 *
 *   pnpm build && pnpm start -p 3100 &
 *   node scripts/make-brand-assets.mjs [baseUrl]
 *
 * Writes: app/apple-icon.png (180), public/brand/icon-192.png,
 * public/brand/icon-512.png, public/brand/icon-{16,32,48}.png (for the .ico),
 * public/og.png (1200x630). No generated imagery: the share image is the
 * wordmark plus a screenshot crop of the 2:48 / 2:123 comparison.
 */
import { readFileSync } from "node:fs";
import puppeteer from "puppeteer-core";

const base = process.argv[2] ?? "http://localhost:3100";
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

// Real screenshot crop: the clause-by-clause comparison of 2:48 and 2:123.
const shot = await browser.newPage();
await shot.setViewport({ width: 680, height: 1200, deviceScaleFactor: 2 }); // clause rows stack below 720 px
await shot.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
await shot.goto(`${base}/compare/2:48/2:123`, { waitUntil: "load" });
await shot.evaluate(() => document.fonts.ready);
await new Promise((r) => setTimeout(r, 500));
const crop = await (await shot.$(".clauses")).screenshot({ encoding: "base64" });
await shot.close();

const wordmark = readFileSync("public/brand/wordmark-light.svg", "utf8");
const og = await browser.newPage();
await og.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
await og.setContent(`<!doctype html><html><head><style>
  body{margin:0;width:1200px;height:630px;background:#faf8f3;font-family:"Helvetica Neue",Helvetica,Arial,sans-serif;color:#1b3152;overflow:hidden;position:relative}
  .left{position:absolute;left:64px;top:70px;width:430px}
  .wm svg{width:300px;height:auto;display:block}
  .latin{font-size:30px;font-weight:600;margin-top:18px;letter-spacing:-0.01em}
  .tag{font-size:40px;line-height:1.15;font-weight:600;margin-top:36px;letter-spacing:-0.02em}
  .sub{font-size:20px;line-height:1.45;color:#4b5868;margin-top:18px}
  .foot{position:absolute;left:64px;bottom:44px;font-size:16px;color:#6b7684}
  .shot{position:absolute;right:56px;top:50%;transform:translateY(-50%);width:560px;border-radius:16px;overflow:hidden;box-shadow:0 18px 48px rgb(27 49 82 / 18%);border:1px solid #e3ded3;background:#fff}
  .shot img{width:100%;display:block}
  .gold{display:inline-block;width:10px;height:10px;border-radius:50%;background:#a27e43;margin-right:10px;vertical-align:middle}
</style></head><body>
  <div class="left">
    <div class="wm">${wordmark}</div>
    <div class="latin">Murāja‘ah</div>
    <div class="tag">Keep look-alike āyāt apart.</div>
    <div class="sub">Two āyāt side by side, every differing word marked, and a private list to rehearse from memory.</div>
  </div>
  <div class="foot"><span class="gold"></span>Built on Quran Foundation APIs · An Inheriting Islam project</div>
  <div class="shot"><img src="data:image/png;base64,${crop}"></div>
</body></html>`);
await og.evaluate(() => document.fonts.ready);
await og.screenshot({ path: "public/og.png" });
await browser.close();
console.log("brand assets written");
