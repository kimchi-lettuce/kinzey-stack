#!/usr/bin/env node
/**
 * Measures time from navigation start until a page is usable.
 *
 * Either serves a local build directory (--dist) or loads an existing origin (--url), and drives it
 * with Playwright. Every request that leaves that origin is intercepted and answered with a valid
 * empty stub after --latency ms, so no third-party host is contacted and the simulated network is
 * identical across the builds being compared.
 *
 * Readiness is stamped by a MutationObserver installed before any page script, so the number is
 * when the DOM actually changed rather than when the harness managed to ask. See SKILL.md for the
 * gotchas this avoids.
 *
 * Playwright is resolved from the current working directory first (run this from the project root),
 * then from this script's own location. Install it with `npm i -D playwright` (or `@playwright/test`)
 * and `npx playwright install chromium` if neither resolves.
 */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const USAGE = `Usage:
  node measure-startup.mjs (--dist <dir> | --url <url>) --ready-text <text> [options]

Options:
  --dist <dir>         Serve this build output directory locally (SPA fallback to index.html)
  --url <url>          Load this URL instead; its origin counts as "local", all else is stubbed
  --ready-text <text>  Text whose appearance in document.body marks the page as usable (required)
  --runs <n>           Number of measured page loads (default 9)
  --latency <ms>       Delay before each off-origin stub is answered (default 400)
  --cpu <rate>         Chromium CPU throttle rate; 1 disables throttling (default 4)
  --label <name>       Label printed in the result line (default "build")
  --desktop            Use a desktop viewport and user agent instead of a phone-size one
  --help               Show this help`;

const { values: options } = parseArgs({
  options: {
    dist: { type: 'string' },
    url: { type: 'string' },
    'ready-text': { type: 'string' },
    runs: { type: 'string', default: '9' },
    latency: { type: 'string', default: '400' },
    cpu: { type: 'string', default: '4' },
    label: { type: 'string', default: 'build' },
    desktop: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

if (options.help) {
  console.log(USAGE);
  process.exit(0);
}

const readyText = options['ready-text'];
if (!readyText || Boolean(options.dist) === Boolean(options.url)) {
  console.error('Pass exactly one of --dist or --url, and --ready-text.\n');
  console.error(USAGE);
  process.exit(1);
}

const RUN_COUNT = Number(options.runs);
const LATENCY_MS = Number(options.latency);
/** Mobile-class CPU by default. An unthrottled desktop hides the cost entirely. */
const CPU_THROTTLE_RATE = Number(options.cpu);

if (![RUN_COUNT, LATENCY_MS, CPU_THROTTLE_RATE].every((value) => Number.isFinite(value) && value >= 0) || RUN_COUNT < 1) {
  console.error('--runs, --latency and --cpu must be non-negative numbers, and --runs at least 1.');
  process.exit(1);
}

function loadChromium() {
  const bases = [join(process.cwd(), 'package.json'), import.meta.url];
  for (const base of bases) {
    const require = createRequire(base);
    for (const name of ['@playwright/test', 'playwright']) {
      try {
        return require(name).chromium;
      } catch {
        /* try the next candidate */
      }
    }
  }
  console.error('Could not resolve playwright. Run from a project that has it installed, or install it.');
  process.exit(1);
}

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

function startServer(root) {
  const server = createServer(async (request, response) => {
    const urlPath = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    /* Resolve first, then derive the content type from the file: '/' has no extension. */
    const file = join(root, normalize(urlPath === '/' ? '/index.html' : urlPath));
    try {
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      response.end(body);
    } catch {
      /* SPA fallback */
      try {
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end(await readFile(join(root, 'index.html')));
      } catch {
        response.writeHead(404);
        response.end();
      }
    }
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * A stub has to stay valid for its type. Answering a script with JSON does not just delay it, it
 * stops it running, so the measured app is a different app.
 */
function emptyResponseFor(resourceType) {
  switch (resourceType) {
    case 'script':
      return { contentType: 'text/javascript', body: '' };
    case 'stylesheet':
      return { contentType: 'text/css', body: '' };
    case 'image':
      return { contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' };
    case 'font':
      return { contentType: 'font/woff2', body: '' };
    default:
      return { contentType: 'application/json', body: '{}' };
  }
}

const PHONE_CONTEXT = {
  viewport: { width: 390, height: 844 },
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
};
const DESKTOP_CONTEXT = { viewport: { width: 1440, height: 900 } };

async function measureOnce(browser, pageUrl, origin) {
  const context = await browser.newContext(options.desktop ? DESKTOP_CONTEXT : PHONE_CONTEXT);
  const page = await context.newPage();
  const client = await context.newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE_RATE });

  await page.addInitScript((text) => {
    window.__appReadyAt = null;
    window.__firstPaintAt = null;

    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === 'first-contentful-paint' && window.__firstPaintAt === null) window.__firstPaintAt = entry.startTime;
      }
    }).observe({ type: 'paint', buffered: true });

    const stamp = () => {
      const seen = document.body?.innerText?.includes(text);
      if (window.__appReadyAt === null && seen) window.__appReadyAt = performance.now();
      return window.__appReadyAt !== null;
    };

    const observer = new MutationObserver(() => {
      if (stamp()) observer.disconnect();
    });
    document.addEventListener('DOMContentLoaded', () => {
      if (!stamp()) observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    });
  }, readyText);

  /* Registered first so any more specific route added later wins: Playwright matches newest first. */
  await page.route('**/*', async (route) => {
    const requestUrl = route.request().url();
    if (requestUrl.startsWith(origin) || requestUrl.startsWith('data:') || requestUrl.startsWith('blob:')) return route.continue();
    await wait(LATENCY_MS);
    return route.fulfill({ status: 200, ...emptyResponseFor(route.request().resourceType()) });
  });

  await page.goto(pageUrl, { waitUntil: 'commit' });

  let appReadyAt = null;
  try {
    await page.waitForFunction(() => window.__appReadyAt !== null, null, { timeout: 60_000, polling: 250 });
    appReadyAt = await page.evaluate(() => window.__appReadyAt);
  } catch {
    appReadyAt = null;
  }
  const firstPaintAt = await page.evaluate(() => window.__firstPaintAt).catch(() => null);

  await context.close();
  return { firstPaintAt, appReadyAt };
}

const chromium = loadChromium();
const server = options.dist ? await startServer(resolve(options.dist)) : null;
const pageUrl = server ? `http://127.0.0.1:${server.address().port}/` : options.url;
const origin = new URL(pageUrl).origin;
const browser = await chromium.launch();

const results = [];
try {
  for (let run = 0; run < RUN_COUNT; run++) results.push(await measureOnce(browser, pageUrl, origin));
} finally {
  await browser.close();
  server?.close();
}

const ready = results.map((result) => result.appReadyAt).filter((value) => typeof value === 'number');
const paints = results.map((result) => result.firstPaintAt).filter((value) => typeof value === 'number');
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? Math.round(sorted[Math.floor(sorted.length / 2)]) : null;
};

if (ready.length === 0) {
  console.error(`${options.label}: never became ready. Is "${readyText}" the right readiness text for this page?`);
  process.exit(1);
}

console.log(
  [
    options.label.padEnd(24),
    `rtt ${LATENCY_MS}ms`,
    `cpu ${CPU_THROTTLE_RATE}x`,
    `runs ${ready.length}/${results.length}`,
    `first paint ${median(paints)}ms`,
    `USABLE ${median(ready)}ms`,
    `range ${Math.round(Math.min(...ready))}-${Math.round(Math.max(...ready))}ms`,
  ].join(' | '),
);
