// Usage: node record.mjs --scenarios <file.mjs> --build <was|now> --out <dir> [--base-url <url>]
//          [--platform desktop|mobile] [--device "<Playwright device name>"] [--browser chromium|firefox|webkit]
//          [--viewports 390x844,1440x900] [--storage-state <file>] [--only a,b] [--label <variant>] [--user-agent-suffix <text>]
// Records each scenario in the scenarios file on one build, then encodes it for the page.
// Run it once with --build was and once with --build now, swapping the served build in between, so each pair differs only by the change.
// Playwright is resolved from the current working directory first, so run this from the project that has it installed.
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { blurStill, encodeVideo } from './encode.mjs';

const { values: options } = parseArgs({
  options: {
    scenarios: { type: 'string' },
    build: { type: 'string' },
    out: { type: 'string' },
    platform: { type: 'string', default: 'desktop' },
    device: { type: 'string' },
    browser: { type: 'string' },
    only: { type: 'string' },
    label: { type: 'string' },
    'base-url': { type: 'string' },
    viewports: { type: 'string' },
    'storage-state': { type: 'string' },
    'user-agent-suffix': { type: 'string' },
  },
});

for (const required of ['scenarios', 'build', 'out']) {
  if (!options[required]) throw new Error(`--${required} is required`);
}
if (!['was', 'now'].includes(options.build)) throw new Error('--build must be "was" or "now"');

const platform = options.platform;
if (!['desktop', 'mobile'].includes(platform)) throw new Error(`--platform must be desktop or mobile, not "${platform}"`);

const { default: definition } = await import(pathToFileURL(path.resolve(options.scenarios)).href);
const baseUrl = options['base-url'] ?? definition.baseUrl;
if (!baseUrl) throw new Error('Pass --base-url, or export baseUrl from the scenarios file');

const OUT = path.resolve(options.out);
const RAW = path.join(OUT, 'raw');
const SHOTS = path.join(OUT, 'shots');
mkdirSync(RAW, { recursive: true });
mkdirSync(SHOTS, { recursive: true });

const sleep = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

// Phone emulation: a Playwright device preset brings touch, the mobile flag, scale and user agent, not just the size.
const MOBILE_DEFAULTS = { device: 'iPhone 13', browser: 'webkit' };
const deviceName = options.device ?? (platform === 'mobile' ? MOBILE_DEFAULTS.device : null);

const runsHere = (scenario) => !scenario.platforms || scenario.platforms.includes(platform);
const wanted = options.only?.split(',').map((name) => name.trim());
if (wanted) {
  const unknown = wanted.filter((name) => !definition.scenarios[name]);
  if (unknown.length) throw new Error(`Unknown scenario(s) ${unknown.join(', ')}. Known: ${Object.keys(definition.scenarios).join(', ')}`);
  // A named journey that can't run here would otherwise leave a silent gap on the page.
  const elsewhere = wanted.filter((name) => !runsHere(definition.scenarios[name]));
  if (elsewhere.length) throw new Error(`Not available on ${platform}: ${elsewhere.join(', ')} (see each scenario's platforms)`);
}
const names = Object.keys(definition.scenarios).filter((name) => (!wanted || wanted.includes(name)) && runsHere(definition.scenarios[name]));

/** Blocks until a person has done something only a person can, signalled by a `.continue` file. */
async function person(message, timeoutSeconds = 180) {
  const flag = path.join(OUT, '.continue');
  rmSync(flag, { force: true });
  console.log(`ACTION NEEDED: ${message}`);
  console.log(`  …then: touch ${flag}`);
  for (let waited = 0; waited < timeoutSeconds; waited++) {
    if (existsSync(flag)) {
      rmSync(flag, { force: true });
      return;
    }
    await sleep(1);
  }
  throw new Error(`Nobody confirmed "${message}" within ${timeoutSeconds}s`);
}

/** The project's Playwright, so the browsers it installed are the ones used. Falls back to one next to this script. */
async function loadPlaywright() {
  const projectRequire = createRequire(path.join(process.cwd(), 'noop.js'));
  for (const name of ['playwright', '@playwright/test']) {
    try {
      return await import(pathToFileURL(projectRequire.resolve(name)).href);
    } catch {
      // try the next one
    }
  }
  try {
    return await import('playwright');
  } catch {
    throw new Error('Playwright not found. Run from a project with `playwright` or `@playwright/test` installed.');
  }
}

async function browserTarget() {
  const playwright = await loadPlaywright();
  const engines = playwright.default ?? playwright;
  const device = deviceName ? engines.devices[deviceName] : {};
  if (deviceName && !device) throw new Error(`Unknown Playwright device "${deviceName}". See playwright.devices for names.`);

  const engine = options.browser ?? (platform === 'mobile' && !options.device ? MOBILE_DEFAULTS.browser : device.defaultBrowserType ?? 'chromium');
  if (!['chromium', 'firefox', 'webkit'].includes(engine)) throw new Error(`--browser must be chromium, firefox or webkit, not "${engine}"`);
  const browser = await engines[engine].launch();

  const storageState = options['storage-state'];
  const baseUserAgent = device.userAgent ?? engines.devices['Desktop Chrome'].userAgent;
  const userAgent = options['user-agent-suffix'] ? `${baseUserAgent} ${options['user-agent-suffix']}` : undefined;
  const viewports = options.viewports
    ? options.viewports.split(',').map((entry) => {
        const [width, height] = entry.split('x').map(Number);
        return { width, height };
      })
    : // An installed web app or a phone home-screen app fills the screen, so take the device's screen when there is one.
      [device.screen ?? device.viewport ?? { width: 1440, height: 900 }];
  let current = null;

  const defaultLabel = deviceName ? deviceName.toLowerCase().replace(/[^a-z0-9]+/g, '-') : platform;
  return {
    // Width and height in every name, so two viewports never write over each other's takes.
    variants: viewports.map((viewport) => `${options.label ?? defaultLabel}-${viewport.width}x${viewport.height}`),
    async open(variantIndex, record) {
      const viewport = viewports[variantIndex];
      const context = await browser.newContext({
        ...device,
        viewport,
        ...(userAgent && { userAgent }),
        baseURL: baseUrl,
        storageState: storageState && existsSync(storageState) ? storageState : undefined,
        recordVideo: record ? { dir: RAW, size: viewport } : undefined,
      });
      const page = await context.newPage();
      current = { context, page, openedAt: Date.now() };
      return current;
    },
    openedAt: () => current.openedAt,
    context: () => ({
      platform,
      device: deviceName ?? undefined,
      build: options.build,
      page: current.page,
      sleep,
      person,
      evaluate: (expression) => current.page.evaluate(expression),
      nav: async (url) => {
        await current.page.goto(url);
        await current.page.waitForLoadState('networkidle').catch(() => undefined);
      },
      tap: (text) =>
        current.page
          .getByRole('button', { name: text })
          .or(current.page.getByRole('link', { name: text }))
          .or(current.page.getByText(text, { exact: true }))
          .first()
          .click(),
    }),
    async close(file) {
      if (!current) return;
      const video = current.page.video();
      await current.context.close();
      if (video && file) await video.saveAs(file);
      current = null;
    },
    screenshot: (file) => current.page.screenshot({ path: file }),
    shutdown: () => browser.close(),
  };
}

// ---------- run ----------

const target = await browserTarget();
const results = [];

for (const [variantIndex, variant] of target.variants.entries()) {
  for (const name of names) {
    const scenario = definition.scenarios[name];
    const mode = scenario.mode ?? 'video';
    const base = `${name}--${variant}-${options.build}`;
    const rawFile = path.join(RAW, `${base}.webm`);

    await target.open(variantIndex, mode === 'video');
    const context = target.context();
    let stillIndex = 0;
    context.still = async (label = String(++stillIndex)) => {
      await sleep(scenario.settle ?? 0.6);
      const file = path.join(SHOTS, `${name}--${variant}~${label}-${options.build}.png`);
      await target.screenshot(file);
      blurStill(file, scenario.blur);
      console.log(`  still ${path.relative(process.cwd(), file)}`);
    };

    // A failed step still closes the browser context, so no recording outlives the take.
    try {
      if (definition.clean) await definition.clean(context);
      console.log(`${name} (${variant}, ${options.build}): setup`);
      await scenario.setup?.(context);

      if (mode === 'video') {
        // Playwright records from page creation, so the setup is cut off the front when encoding.
        const trimStart = (Date.now() - target.openedAt()) / 1000;
        await sleep(1);
        await scenario.run(context);
        await sleep(1);
        // Recording continues through teardown until the context closes, so cut the clip where the run ended.
        const duration = (Date.now() - target.openedAt()) / 1000 - trimStart;
        results.push({ name, variant, rawFile, trimStart, duration });
      } else {
        await scenario.run(context);
      }

      await scenario.teardown?.(context);
    } finally {
      await target.close(mode === 'video' ? rawFile : null);
    }
  }
}

// Encode after all takes, so encoding time never sits between a setup and its recording.
for (const result of results) {
  const out = path.join(SHOTS, `${result.name}--${result.variant}-${options.build}.mp4`);
  const scenario = definition.scenarios[result.name];
  encodeVideo(result.rawFile, out, {
    trimStart: result.trimStart,
    duration: result.duration,
    blur: scenario.blur,
    width: platform === 'desktop' ? 960 : 400,
  });
  console.log(`${result.name}: ${path.relative(process.cwd(), out)}`);
}

await target.shutdown();
process.exit(0);
