/**
 * Efficiency measurements, reproducible end to end.
 *
 *   node scripts/measure.mjs
 *
 * 1. Starts a counting proxy in front of the Content API (public endpoint by
 *    default) and points the app at it with QF_CONTENT_BASE.
 * 2. Builds the app (counts build-time upstream requests).
 * 3. Starts it, empties the server's data cache, and runs one scripted demo
 *    session in a fresh browser ("cold"), then the same session again in the
 *    same browser ("warm"). For each: upstream API requests, bytes the
 *    browser downloaded, and server response time per page.
 * 4. Replays the requests a naive client-only build of the same screens
 *    would make (no server, no cache, default fields) for a baseline.
 *
 * Writes docs/measurements.json. Nothing here leaves this machine except the
 * API requests themselves.
 */
import http from "node:http";
import https from "node:https";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";

const UPSTREAM = process.env.MEASURE_UPSTREAM ?? "https://api.quran.com/api/v4";
const PROXY_PORT = 9301;
const APP_PORT = 3200;
const APP = `http://127.0.0.1:${APP_PORT}`;
/** MEASURE_TARGET=cf measures the Cloudflare build on `wrangler dev` (workerd, local KV). */
const CF = process.env.MEASURE_TARGET === "cf";
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const env = { ...process.env, QF_CONTENT_BASE: `http://localhost:${PROXY_PORT}`, NEXT_TELEMETRY_DISABLED: "1" };

const SESSION = ["/", "/surah/1", "/surah/2", "/surah/2/2", "/compare/2:48", "/compare/2:48/2:123", "/review"];
const REVIEW_SEED = [
  { key: "2:48|2:123", added: "2026-10-18" },
  { key: "1:5", added: "2026-10-17" },
  { key: "2:255", added: "2026-10-16" },
];

// ---------- counting proxy ----------
let log = [];
const proxy = http.createServer(async (req, res) => {
  const t0 = performance.now();
  try {
    const up = await fetch(UPSTREAM + req.url, { headers: { accept: "application/json" } });
    const body = Buffer.from(await up.arrayBuffer());
    log.push({ path: req.url, status: up.status, bytes: body.length, ms: Math.round(performance.now() - t0) });
    res.writeHead(up.status, { "content-type": up.headers.get("content-type") ?? "application/json" });
    res.end(body);
  } catch (e) {
    log.push({ path: req.url, status: 0, bytes: 0, ms: 0 });
    res.writeHead(502).end(String(e));
  }
});
await new Promise((r) => proxy.listen(PROXY_PORT, r));
const take = () => {
  const out = log;
  log = [];
  return { requests: out.length, jsonBytes: out.reduce((s, x) => s + x.bytes, 0), paths: out.map((x) => x.path) };
};

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("exit", (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} ${args.join(" ")} failed\n${out}`))));
  });
}
let persistDir = null; // local KV holds API content: deleted after the run
async function startServer() {
  const args = CF
    ? ["exec", "wrangler", "dev", "--port", String(APP_PORT), "--ip", "127.0.0.1", "--persist-to", (persistDir = mkdtempSync(path.join(tmpdir(), "murajaah-measure-"))), "--var", `QF_CONTENT_BASE:${env.QF_CONTENT_BASE}`]
    : ["exec", "next", "start", "-p", String(APP_PORT)];
  const p = spawn("pnpm", args, { env, stdio: "ignore", detached: true });
  for (let i = 0; i < 240; i++) {
    try {
      if ((await fetch(APP + "/review")).ok) return p;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("server did not start");
}

// ---------- browser session ----------
async function session(context, label) {
  const page = await context.newPage();
  await page.evaluateOnNewDocument((seed) => {
    try {
      if (!localStorage.getItem("murajaah:review:v1")) localStorage.setItem("murajaah:review:v1", JSON.stringify(seed));
    } catch {}
  }, REVIEW_SEED);
  const cdp = await page.createCDPSession();
  await cdp.send("Network.enable");
  const types = new Map();
  let bytes = {};
  let pageBytes = {};
  cdp.on("Network.responseReceived", (e) => types.set(e.requestId, { type: e.type, url: e.response.url, fromCache: e.response.fromDiskCache || e.response.fromServiceWorker }));
  cdp.on("Network.loadingFinished", (e) => {
    const t = types.get(e.requestId);
    if (!t) return;
    const k = t.url.startsWith(APP) ? t.type.toLowerCase() : `external-${t.type.toLowerCase()}`;
    bytes[k] = (bytes[k] ?? 0) + e.encodedDataLength;
    pageBytes[k] = (pageBytes[k] ?? 0) + e.encodedDataLength;
  });
  const pages = [];
  for (const path of SESSION) {
    take(); // isolate upstream calls per page
    pageBytes = {};
    await page.goto(APP + path, { waitUntil: "load" });
    if (path === "/review") await page.waitForSelector(".rehearse .ayah", { timeout: 20000 });
    await page.evaluate(() => document.fonts.ready);
    await new Promise((r) => setTimeout(r, 300));
    const nav = await page.evaluate(() => {
      const n = performance.getEntriesByType("navigation")[0];
      return { ttfbMs: Math.round(n.responseStart - n.requestStart), loadMs: Math.round(n.loadEventEnd - n.startTime) };
    });
    const up = take();
    pages.push({ path, ...nav, upstreamRequests: up.requests, upstreamJsonBytes: up.jsonBytes, browserBytes: { ...pageBytes } });
  }
  await page.close();
  const total = Object.values(bytes).reduce((a, b) => a + b, 0);
  return {
    label,
    pages,
    upstreamRequests: pages.reduce((s, p) => s + p.upstreamRequests, 0),
    upstreamJsonBytes: pages.reduce((s, p) => s + p.upstreamJsonBytes, 0),
    browserBytes: { total, ...bytes },
  };
}

// ---------- naive baseline ----------
// The same screens built as a client-only app calling the API directly:
// whole-surah requests with default fields, no shared cache, refetch per view.
async function naiveBaseline() {
  const q = "words=true&translations=20&audio=7";
  const views = {
    "/": ["/chapters"],
    "/surah/1": [`/verses/by_chapter/1?${q}&per_page=50&page=1`],
    "/surah/2": [`/verses/by_chapter/2?${q}&per_page=50&page=1`],
    "/surah/2/2": [`/verses/by_chapter/2?${q}&per_page=50&page=2`],
    "/compare/2:48": [`/verses/by_key/2:48?${q}`, ...[1, 2, 3, 4, 5, 6].map((p) => `/verses/by_chapter/2?words=true&per_page=50&page=${p}`)],
    "/compare/2:48/2:123": [`/verses/by_key/2:48?${q}`, `/verses/by_key/2:123?${q}`],
    "/review": ["2:48", "2:123", "1:5", "2:255"].map((k) => `/verses/by_key/${k}?${q}`),
  };
  let requests = 0;
  let json = 0;
  let wire = 0;
  for (const urls of Object.values(views)) {
    for (const u of urls) {
      const res = await fetch(UPSTREAM + u);
      json += Buffer.from(await res.arrayBuffer()).length;
      wire += await gzipWireBytes(UPSTREAM + u);
      requests++;
    }
  }
  return {
    requestsPerSession: requests,
    jsonBytesPerSession: json,
    gzipWireBytesPerSession: wire,
    note: "Same 7 screens; each view fetches from the API in the browser with default fields; repeated every session.",
  };
}

/** Bytes on the wire for a gzip-accepting client (body as received, not decoded). */
function gzipWireBytes(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { "accept-encoding": "gzip", "user-agent": "murajaah-measure" } }, (res) => {
        let n = 0;
        res.on("data", (d) => (n += d.length));
        res.on("end", () => resolve(n));
      })
      .on("error", reject);
  });
}

// ---------- run ----------
const result = { date: new Date().toISOString(), target: CF ? "cloudflare-workers (wrangler dev, workerd, local KV)" : "next start (Node)", upstream: UPSTREAM, session: SESSION };
rmSync(".next", { recursive: true, force: true }); // truly cold build
take();
const tb = performance.now();
await run("pnpm", CF ? ["exec", "opennextjs-cloudflare", "build"] : ["exec", "next", "build"]);
result.build = { seconds: +((performance.now() - tb) / 1000).toFixed(1), ...take() };
delete result.build.paths;

let server = await startServer(); // a new process starts with an empty content cache
take();
const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
const ctx = await browser.createBrowserContext();
result.cold = await session(ctx, "first session: empty server data cache, empty browser cache");
result.warm = await session(ctx, "second session: warm server cache, warm browser cache");
const ctx2 = await browser.createBrowserContext();
result.newVisitor = await session(ctx2, "new visitor: warm server cache, empty browser cache");
await browser.close();
process.kill(-server.pid, "SIGTERM");
await new Promise((r) => setTimeout(r, 1500));
if (persistDir) rmSync(persistDir, { recursive: true, force: true });
result.naive = await naiveBaseline();
proxy.close();

writeFileSync(CF ? "docs/measurements-cf.json" : "docs/measurements.json", JSON.stringify(result, null, 2) + "\n");
const brief = (s) => ({ perPage: s.pages.map((p) => `${p.path}: ${p.upstreamRequests} req`).join(", "), upstreamRequests: s.upstreamRequests, upstreamJsonKB: +(s.upstreamJsonBytes / 1024).toFixed(1), browserKB: +(s.browserBytes.total / 1024).toFixed(1), ttfbMs: s.pages.map((p) => `${p.path} ${p.ttfbMs}`) });
console.log(JSON.stringify({ build: result.build, cold: brief(result.cold), warm: brief(result.warm), newVisitor: brief(result.newVisitor), naive: result.naive }, null, 2));
process.exit(0);
