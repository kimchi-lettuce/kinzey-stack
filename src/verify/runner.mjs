/**
 * Shared verification runner for apps on @kinzey/stack.
 *
 * The mechanics here are identical in every app on this stack: start the dev
 * server if it is not already up, drive the real browser through the global
 * `agent-browser` CLI, screenshot the screens, assert on journeys, and fail on a
 * console error. The journeys themselves are product, so they stay in the app.
 *
 *   import { createVerify } from "@kinzey/stack/verify";
 *   createVerify({ name, root, dev, routes, flows, account }).run();
 *
 * Traps this exists to encode, each of which cost a debugging session:
 *
 *   - `get text` on an <input> returns empty (an input has no text content), so
 *     "wait until the field exists" never resolves. Count elements instead.
 *   - The console buffer outlives navigation, so a stale Vite HMR failure from an
 *     earlier edit reads as a failure of whatever you just ran. Clear per check.
 *   - Vite permits one dev server per project and refuses a second, so reuse a
 *     running one and start your own only when there is none.
 *   - A SPA dev server answers 200 for every path, so an unknown route is not an
 *     error and a signed-out guarded route silently renders the landing page.
 *     Assert on the pathname, never on pixels alone.
 */

import { spawn, spawnSync } from "node:child_process";
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Read one key from an app's .env file without a dotenv dependency. */
export function readEnv(root, key, file = ".env.local") {
  try {
    for (const line of readFileSync(join(root, file), "utf8").split("\n")) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
      if (match && match[1] === key) return match[2].trim().replace(/^["']|["']$/g, "");
    }
  } catch {
    /* no such file */
  }
  return undefined;
}

export function createVerify(config) {
  const {
    name = "app",
    root,
    dev = { command: "pnpm", args: ["dev"] },
    routes = { "/": "home" },
    flows = {},
    account = {},
    port,
    session,
    marker,
  } = config;

  if (!root) throw new Error("createVerify needs `root` — the app directory to run the server in");
  if (!account.email || !account.password) {
    throw new Error("createVerify needs `account: { email, password }` — a throwaway dev account the auth flow uses");
  }

  const OUT_DIR = join(root, ".verify");
  const args = process.argv.slice(2);
  const command = args.find((a) => !a.startsWith("--")) || "doctor";
  const flag = (flagName, fallback) => {
    const i = args.indexOf(`--${flagName}`);
    return i === -1 ? fallback : args[i + 1];
  };
  const has = (flagName) => args.includes(`--${flagName}`);

  // agent-browser keeps one browser per session, and two agents verifying two
  // apps at once will otherwise drive each other's tabs. Every command is
  // scoped to this app's own session.
  const SESSION = session || `verify-${String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

  // The port comes from the app's own configured origin before anything else.
  // Auth is origin-bound (Better Auth checks the request origin against
  // SITE_URL), so verifying on a different port than the app expects fails as a
  // bare "Failed to fetch" with nothing pointing at the cause.
  const siteUrl = readEnv(root, "SITE_URL") || process.env.SITE_URL || "";
  const sitePort = Number(siteUrl.replace(/^https?:\/\/[^:/]+:?(\d+)?.*$/, "$1")) || 0;
  const PORT = Number(flag("port", process.env.VERIFY_PORT || port || sitePort || 3000));
  const BASE = `http://localhost:${PORT}`;
  const JSON_OUT = has("json");

  const c = process.stdout.isTTY
    ? { red: "\x1b[31m", green: "\x1b[32m", dim: "\x1b[2m", bold: "\x1b[1m", off: "\x1b[0m" }
    : { red: "", green: "", dim: "", bold: "", off: "" };

  const results = [];
  const record = (label, ok, detail = "") => {
    results.push({ name: label, ok, detail });
    if (!JSON_OUT) {
      console.log(`${ok ? `${c.green}✓${c.off}` : `${c.red}✗${c.off}`} ${label}${detail ? ` ${c.dim}— ${detail}${c.off}` : ""}`);
    }
    return ok;
  };
  const emit = (payload) => process.stdout.write(JSON.stringify(payload, null, 2) + "\n");

  // -- browser --------------------------------------------------------------

  function ab(...argv) {
    const r = spawnSync("agent-browser", ["--session", SESSION, ...argv], { encoding: "utf8", cwd: root, timeout: 120_000 });
    if (r.error) throw new Error(`agent-browser ${argv[0]} failed: ${r.error.message}`);
    if (r.status !== 0) {
      throw new Error(`agent-browser ${argv[0]} exited ${r.status}: ${(r.stderr || r.stdout || "").trim().slice(0, 400)}`);
    }
    return (r.stdout || "").trim();
  }

  async function until(label, fn, { timeout = 15_000, interval = 300 } = {}) {
    const deadline = Date.now() + timeout;
    let last;
    while (Date.now() < deadline) {
      try {
        last = await fn();
        if (last) return last;
      } catch (error) {
        last = `(${error.message})`;
      }
      await sleep(interval);
    }
    throw new Error(`timed out waiting for ${label}; last saw: ${last}`);
  }

  /** Last few lines of the dev server's own output, for a failure message. */
  function devLogTail(lines = 8) {
    if (!devLog) return "";
    try {
      return readFileSync(devLog, "utf8").trim().split("\n").slice(-lines).join("\n");
    } catch {
      return "";
    }
  }

  async function open(route = "/") {
    try {
      return ab("open", `${BASE}${route}`);
    } catch (error) {
      const tail = devLogTail();
      if (/CONNECTION_REFUSED|ERR_/i.test(error.message) && tail) {
        throw new Error(`${error.message}\n\n— ${devLog}\n${tail}`);
      }
      throw error;
    }
  }

  async function pathname() {
    const out = ab("eval", "location.pathname");
    const quoted = out.match(/^"(.*)"$/);
    return quoted ? quoted[1] : out.replace(/^"|"$/g, "");
  }

  /** Element count — the reliable "is it on screen" test. Not `get text`. */
  function count(selector) {
    try {
      return Number(ab("get", "count", selector));
    } catch {
      return 0;
    }
  }

  function clearConsole() {
    for (const cmd of ["console", "errors"]) {
      try {
        ab(cmd, "--clear");
      } catch {
        /* nothing buffered */
      }
    }
  }

  function consoleProblems() {
    const parse = (raw, kind) =>
      raw
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => /^\[(error|warning|warn)\]/.test(line))
        .map((line) => `${kind}: ${line}`);
    return [...parse(ab("console"), "console"), ...parse(ab("errors"), "page")];
  }

  function saveShot(label) {
    mkdirSync(OUT_DIR, { recursive: true });
    const file = join(OUT_DIR, `${label}.png`);
    ab("screenshot", file);
    return file;
  }

  // -- dev server -----------------------------------------------------------

  let startedServer = null;
  let devLog = null;

  async function serverIsUp() {
    try {
      return (await fetch(`${BASE}/`, { signal: AbortSignal.timeout(2000) })).ok;
    } catch {
      return false;
    }
  }

  /** Is the thing answering on this port actually this app? */
  async function servesThisApp() {
    try {
      const html = await (await fetch(`${BASE}/`, { signal: AbortSignal.timeout(3000) })).text();
      if (!marker) return true;
      return html.includes(marker);
    } catch {
      return false;
    }
  }

  async function ensureServer() {
    if (await serverIsUp()) {
      if (!(await servesThisApp())) {
        throw Object.assign(
          new Error(
            `${BASE} is answering, but it is not ${name} (no "${marker}" in the page). ` +
              `Another app is probably using port ${PORT} — give this one its own port.`,
          ),
          { code: 2 },
        );
      }
      return;
    }
    if (has("no-server")) throw Object.assign(new Error(`no dev server on ${BASE} and --no-server was passed`), { code: 2 });

    const devArgs = dev.args.map((a) => String(a).replace("{port}", String(PORT)));
    if (!JSON_OUT) console.log(`${c.dim}starting ${dev.command} ${devArgs.join(" ")}…${c.off}`);
    // Keep the server's output. Discarding it turns "the server died" into
    // ERR_CONNECTION_REFUSED with no cause, which is exactly the wrong shape of
    // error to hand an agent.
    mkdirSync(OUT_DIR, { recursive: true });
    devLog = join(OUT_DIR, "dev-server.log");
    const fd = openSync(devLog, "a");
    // Detached, so the whole pnpm → vite tree dies as one group.
    startedServer = spawn(dev.command, devArgs, { cwd: root, detached: true, stdio: ["ignore", fd, fd], env: { ...process.env } });
    closeSync(fd);
    await until("the dev server to answer", serverIsUp, { timeout: 90_000, interval: 700 });
  }

  function stopServer() {
    if (!startedServer) return;
    try {
      process.kill(-startedServer.pid, "SIGTERM");
    } catch {
      /* already gone */
    }
    startedServer = null;
  }

  // -- commands -------------------------------------------------------------

  async function doctor() {
    let ok = true;
    const version = Number(process.versions.node.split(".")[0]);

    ok = record("node", version >= 20, `v${process.versions.node}`) && ok;

    const abVersion = spawnSync("agent-browser", ["--version"], { encoding: "utf8" });
    ok = record("agent-browser", abVersion.status === 0, abVersion.status === 0 ? abVersion.stdout.trim() : "missing — install it globally; it is not a repo dependency") && ok;

    let up = await serverIsUp();
    if (!up && !has("no-server")) {
      await ensureServer();
      up = await serverIsUp();
    }
    const ours = up ? await servesThisApp() : false;
    ok = record("dev server", up && ours, up ? (ours ? BASE : `${BASE} is serving a different app — another app is on port ${PORT}`) : `nothing answering on ${BASE}`) && ok;
    record("browser session", true, SESSION);

    for (const [key, value] of Object.entries(config.requiredEnv || {})) {
      const resolved = process.env[key] || readEnv(root, key);
      ok = record(key, Boolean(resolved), resolved ? "set" : value) && ok;
    }

    // A variable can be set and still point somewhere that is down, which
    // surfaces later as an auth error and sends you looking in the wrong place.
    for (const [key, path] of Object.entries(config.requiredUrls || {})) {
      const base = (process.env[key] || readEnv(root, key) || "").replace(/\/$/, "");
      if (!base) {
        ok = record(key, false, "unset — cannot check reachability") && ok;
        continue;
      }
      try {
        const res = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(5000) });
        ok = record(`${key} reachable`, res.ok, `${base}${path} → ${res.status}`) && ok;
      } catch (error) {
        ok = record(`${key} reachable`, false, `${base}${path} → ${error.message}`) && ok;
      }
    }

    if (up && ours) {
      try {
        await open("/");
        ok = record("page renders", ab("snapshot", "--interactive").length > 0) && ok;
      } catch (error) {
        ok = record("page renders", false, error.message) && ok;
      }
    }

    if (JSON_OUT) emit({ command: "doctor", ok, base: BASE, results });
    return ok ? 0 : 2;
  }

  async function snapshot() {
    const route = flag("route", "/");
    await ensureServer();
    await open(route);
    const tree = ab("snapshot");
    if (JSON_OUT) emit({ command: "snapshot", route, tree });
    else console.log(tree);
    return 0;
  }

  async function screenshot() {
    const route = flag("route", "/");
    await ensureServer();
    await open(route);
    const file = saveShot(flag("out", route === "/" ? "root" : route.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")));
    if (JSON_OUT) emit({ command: "screenshot", route, file });
    else console.log(file);
    return 0;
  }

  async function consoleCommand() {
    await ensureServer();
    await open(flag("route", "/"));
    clearConsole();
    await ab("reload");
    await sleep(1500);
    const problems = consoleProblems();
    if (JSON_OUT) emit({ command: "console", problems, ok: problems.length === 0 });
    else if (problems.length === 0) console.log(`${c.green}no console errors or warnings${c.off}`);
    else problems.forEach((p) => console.log(`${c.red}${p}${c.off}`));
    return problems.length === 0 ? 0 : 1;
  }

  /**
   * Fill a field and confirm the value stuck. Chrome re-runs autofill over a
   * focused field, and a saved credential from a previous session can win over
   * what you just typed — which reads as a wrong-password bug. The fallback sets
   * the value through the native setter and fires `input`, which is what a
   * controlled component listens for.
   */
  async function fill(selector, value) {
    ab("fill", selector, value);
    if (ab("get", "value", selector) === value) return;

    ab(
      "eval",
      `(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) throw new Error("no element for ${selector}");
        const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value").set.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event("input", { bubbles: true }));
        return el.value;
      })()`,
    );

    const got = ab("get", "value", selector);
    if (got !== value) throw new Error(`could not set ${selector}: wanted "${value}", field holds "${got}"`);
  }

  /** What a flow gets: the browser, and the checks that are easy to get wrong. */
  const ctx = {
    ab,
    open,
    fill,
    pathname,
    count,
    until,
    sleep,
    saveShot,
    clearConsole,
    consoleProblems,
    base: BASE,
    origin: siteUrl || BASE,
    account,
    async expectPath(expected, label = "the expected route") {
      await until(`${label} (${expected})`, async () => (await pathname()) === expected, { timeout: 20_000 });
    },
  };

  async function runFlow(name) {
    const flow = flows[name];
    if (!flow) {
      console.error(`unknown flow "${name}". Known: ${Object.keys(flows).join(", ")}`);
      return 2;
    }
    await ensureServer();
    clearConsole();
    try {
      const detail = (await flow.run(ctx)) || "";
      record(`flow ${name}`, true, detail);
      const problems = consoleProblems();
      record(`console clean after ${name}`, problems.length === 0, problems.slice(0, 3).join(" | "));
      if (JSON_OUT) emit({ command: "flow", name, ok: true, results });
      return problems.length === 0 ? 0 : 1;
    } catch (error) {
      record(`flow ${name}`, false, error.message);
      try {
        saveShot(`failure-${name}`);
      } catch {
        /* nothing to save */
      }
      if (JSON_OUT) emit({ command: "flow", name, ok: false, error: error.message, results });
      return 1;
    }
  }

  async function runFlowCommand() {
    return runFlow(args[args.indexOf(command) + 1]);
  }

  async function report() {
    if (!JSON_OUT) console.log(`${c.bold}${name} verification report${c.off}\n`);
    let ok = (await doctor()) === 0;

    const shots = [];
    for (const [route, label] of Object.entries(routes)) {
      try {
        await open(route);
        // Always sign in for an authenticated route. The old guard asked the
        // pathname first, but an SPA answers /people and redirects a moment later,
        // so it looked authenticated and captured the signed-out landing page.
        // The auth flow is idempotent: it reports "already signed in" and returns.
        const wantsAuth = /auth|signed/i.test(label);
        if (wantsAuth && flows.auth) await flows.auth.run(ctx);
        await open(route);
    // A blank page screenshots successfully, so a blank PNG is a false pass:
    // "screenshot ✓" would then mean nothing. Wait for the app to put something on
    // the page — a signed-in route racing its auth check renders the background
    // and nothing else, and still saves a perfectly valid image.
    await until(
      `${route} to render content`,
      // Asked of the page rather than through `get text`, which returns an empty
      // string for some pages that plainly have text.
      // Stable, not merely present: the first paint is the loading state, and a
      // screenshot of a fallback that is about to be replaced is still the wrong
      // page. Two identical samples 400ms apart means the live queries have landed.
      () => {
        const before = Number(ab("eval", "document.body.innerText.trim().length") || 0);
        if (before === 0) return false;
        const started = Date.now();
        while (Date.now() - started < 400);
        const after = Number(ab("eval", "document.body.innerText.trim().length") || 0);
        return after === before && after > 0;
      },
      { timeout: 20_000 },
    );

        // An image of the wrong page is not evidence. The redirect has had time to
        // happen by now, so if we are not where the label claims, say so.
        if (wantsAuth) {
          const landed = await pathname();
          if (landed !== route) {
            throw new Error(`expected ${route} but the app rendered ${landed}`);
          }
        }

        const file = saveShot(route === "/" ? "root" : route.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, ""));
        shots.push({ route, label, file });
        record(`screenshot ${route}`, true, file.replace(root + "/", ""));
      } catch (error) {
        record(`screenshot ${route}`, false, error.message);
        ok = false;
      }
    }

    for (const [flowName, flow] of Object.entries(flows)) {
      clearConsole();
      try {
        const detail = (await flow.run(ctx)) || "";
        record(`flow ${flowName}`, true, detail);
        const problems = consoleProblems();
        if (problems.length) {
          record(`console clean after ${flowName}`, false, problems.slice(0, 3).join(" | "));
          ok = false;
        } else {
          record(`console clean after ${flowName}`, true);
        }
      } catch (error) {
        record(`flow ${flowName}`, false, error.message);
        ok = false;
        try {
          saveShot(`failure-${flowName}`);
        } catch {
          /* nothing to save */
        }
      }
    }

    if (JSON_OUT) {
      emit({ command: "report", ok, results, shots });
      return ok ? 0 : 1;
    }

    mkdirSync(OUT_DIR, { recursive: true });
    const md = [
      `# ${name} verification report`,
      "",
      `Run ${new Date().toISOString()} · \`pnpm verify report\` · ${ok ? "**passed**" : "**FAILED**"}`,
      "",
      "| check | result | detail |",
      "| --- | --- | --- |",
      ...results.map((r) => `| ${r.name} | ${r.ok ? "pass" : "**fail**"} | ${r.detail || ""} |`),
      "",
      "## Screenshots",
      "",
      ...shots.map((s) => `- \`${s.file.replace(root + "/", "")}\` — ${s.route} (${s.label})`),
      "",
    ].join("\n");
    const file = join(OUT_DIR, "report.md");
    writeFileSync(file, md);
    console.log(`\n${ok ? c.green + "passed" : c.red + "FAILED"}${c.off} · ${file.replace(root + "/", "")}`);
    return ok ? 0 : 1;
  }

  function usage() {
    console.log(`Usage: pnpm verify <command> [flags]

  doctor            check the environment and say what is missing
  snapshot          accessibility tree of a route (--route)
  screenshot        PNG of a route, saved under .verify/ (--route)
  console           console errors and page errors after a fresh load
  auth              run the app's auth flow
  flow <name>       ${Object.keys(flows).join(" · ") || "(none defined)"}
  report            doctor + every flow + a screenshot of every route

Flags: --route <path>  --port <n>  --no-server  --json`);
  }

  async function run() {
    let code = 0;
    try {
      switch (command) {
        case "doctor":
          code = await doctor();
          break;
        case "snapshot":
          code = await snapshot();
          break;
        case "screenshot":
          code = await screenshot();
          break;
        case "console":
          code = await consoleCommand();
          break;
        case "auth":
          code = await runFlow("auth");
          break;
        case "flow":
          code = await runFlowCommand();
          break;
        case "report":
          code = await report();
          break;
        case "help":
        case "--help":
          usage();
          break;
        default:
          usage();
          code = 2;
      }
    } catch (error) {
      if (!JSON_OUT) console.error(`${c.red}${error.message}${c.off}`);
      else emit({ ok: false, error: error.message });
      code = error.code === 2 ? 2 : 1;
    } finally {
      stopServer();
    }
    process.exit(code);
  }

  return { run, doctor, report, ctx, ab, open, pathname, count, until, sleep, saveShot, clearConsole, consoleProblems };
}
