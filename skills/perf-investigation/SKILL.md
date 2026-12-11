---
name: perf-investigation
description: Investigate a front-end performance claim in any web project before implementing it. Measure the baseline first, isolate one variable at a time, and verify any "nothing uses this, we can delete it" claim exhaustively. Use when picking up a perf or start-up task, when asked to make something faster, when an issue asserts that some specific thing is slow, or before reporting a timing improvement.
allowed-tools: [Read, Edit, Write, Bash, Glob, Grep]
---

# Investigate a performance claim

**A perf issue states a cause. Treat it as a hypothesis, not as context.**

The expensive failure is not a wrong implementation, it is a correct implementation of the wrong theory. Implementation errors surface on their own: the build fails, the test fails, the number does not move. A wrong premise measures as a success, because you only measure the thing the issue told you to measure.

Typical example: an issue argues that a config request starting late costs start-up time. It does not. The real cost is a render-blocking CDN script in the same file, and the two are indistinguishable until measured separately.

## 1. Agree the metric before writing code

Ask the person who raised it: **what number should move, and how will we know?**

Almost always the answer is an outcome ("the app opens faster"), not a mechanism ("the request starts earlier"). Measuring the mechanism is how you report a 500ms improvement that changes nothing a user experiences, because nothing was waiting on it.

| Measure this                          | Not this                           |
| ------------------------------------- | ---------------------------------- |
| Time until the screen is usable       | When a request was issued          |
| Time to first meaningful paint        | When a bundle finished downloading |
| Frames dropped during the interaction | How long a function took           |

## 2. Measure the baseline before you implement

**A spike that says where the time actually goes is worth more than the first implementation.** It either confirms the issue, or saves you building the wrong thing.

The order that works:

1. Build the current default branch with the project's production build command.
2. Measure the agreed metric across a realistic range of conditions.
3. Break the number down. Which stage dominates?
4. Only now decide what to change.

If the stage the issue blames is not the stage that dominates, stop and say so before writing code. That finding **is** the deliverable for the day.

## 3. One variable per measurement

Two changes that both plausibly save about the same amount cannot be told apart when shipped together. This is the trap that survives everything else, because the total looks right.

Before reporting any number, ask: **what else in this diff could explain it?** If the answer is "something", build the variants and measure them separately:

```
A  baseline
B  baseline + change one
C  baseline + change two
D  baseline + both
```

If `B` equals `D`, change two does nothing, whatever the theory says.

## 4. "Nothing uses this" needs an exhaustive check

A deletion claim is the highest-blast-radius claim in perf work, and the easiest to get wrong, because a sampled check produces confident false negatives.

**Search for the API, not for its likely consumers.** Guessing which libraries might use something is unbounded and you will miss one. Searching the built bundle for the symbol is decisive:

```bash
# run the project's production build command first, then:
grep -l "theSymbolItProvides" <build-output-dir>/*.js
```

Then find the caller in source, and check whether the call is guarded:

```bash
grep -rn "theApiCall" --include="*.ts" --include="*.js" --include="*.tsx" --include="*.jsx" --include="*.vue" src | grep -v node_modules
```

An unguarded call means deletion breaks that feature at runtime with no error boundary. If the thing is genuinely needed, the question changes from _"can we remove it?"_ to **"can we take it off the critical path?"**: bundle it, defer it, or load it with the feature that needs it.

## 5. Start-up findings that usually hold

These held on a large single-page app measured with production builds in Chromium at 4x CPU throttle. Re-verify them in your project before relying on them, but use them as the first hypotheses to test.

- **Module-graph evaluation dominates.** Downloading, parsing and evaluating the app bundle is the bulk of start-up. Framework bootstrap stages after it are often small by comparison.
- **Nothing in the app's own entry point beats the bundle.** "First statement of the entry file" is not `t=0`: ES modules evaluate every static import before the importing module's body. A side-effect module imported first runs earlier, but is still floored by the entry chunk download.
- **Check that a build option actually takes effect.** Bundler options can be silently ignored: an extra entry emits nothing, or a per-environment `index.html` ships under the wrong file name. Inspect the build output, not the config.
- **A render-blocking third-party script in the document head costs a full round trip** on every launch, and makes start-up scale with network latency.

## 6. The harness

[`measure-startup.mjs`](./measure-startup.mjs) drives a page with Playwright and reports time-to-usable at a simulated round-trip time. It either serves a local build directory or loads a URL. Every off-origin request is intercepted and stubbed after the simulated latency, so no third-party host is contacted.

```bash
# from the project root, with playwright installed in the project (or globally)
node .agents/skills/perf-investigation/measure-startup.mjs \
  --dist <build-output-dir> --ready-text "Text on the first usable screen" --runs 9 --latency 400 --label baseline

# or against a server you already run
node .agents/skills/perf-investigation/measure-startup.mjs \
  --url http://localhost:4173 --ready-text "Sign in" --runs 9 --latency 400 --label baseline
```

Run `--help` for every option. Prefer `--dist` with a production build: a dev server measures the dev server.

Run each variant at several latencies. A change that takes work off the critical path shows up as a **flat** line across latency while the baseline climbs.

### Gotchas that produce wrong numbers

Each of these produces a plausible-looking figure rather than an error.

- **Do not call `page.evaluate` inside a route handler.** It queues behind the throttled main thread, so it times when the thread freed up, not when the request was issued. Use `page.on('request')`, which comes from the browser process.
- **`performance.getEntriesByType('resource')` silently drops entries.** The buffer defaults to 250 and a large app overflows it, so later requests vanish. Raise it in an init script, or use a `PerformanceObserver`.
- **Playwright matches the most recently registered route first.** Register the catch-all _before_ the specific route, or the catch-all swallows it.
- **Serve with a content type derived from the resolved file**, not the request path, or `/` is sent as `application/octet-stream` and the browser downloads it instead of rendering.
- **Keep every stub valid for its resource type.** Answering an off-origin `script` with JSON does not delay it, it stops it running, so you measure a different app. Pick the body and content type from `route.request().resourceType()`.
- **Take the readiness timestamp from a `MutationObserver` installed before page scripts**, so it records when the DOM actually changed rather than when you managed to ask.
- **Stubbed third-party responses change behaviour.** An empty auth or config response may route the app to a different screen. Pick readiness text that the stubbed app actually reaches, and say so in the report.

## 7. Reporting

- Give the metric, the conditions (build config, CPU throttle, latency, run count) and the **range**, not just a median. A tight range is most of the evidence.
- State what you could **not** isolate. A number you cannot attribute is a number nobody can act on.
- If the issue's premise turned out to be wrong, update the issue. Say which claim is superseded and by what measurement, so the next person does not re-run the same dead end.
- Absolute figures from a throttled browser are not device figures. The **delta** is what transfers, since both builds pay the same device overhead. Say so.
