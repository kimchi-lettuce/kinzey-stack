---
name: was-now
description: Record the same journeys in a web app on the build before a change and the build after it, then publish them side by side on one page (synced "Play both" video pairs, or matched stills with an overlay) so reviewers can compare visuals and behaviour. Use after a refactor or migration that changes what people see — swapping a shared component, resizing or restyling one, or changing an animation — or when asked for "a was/now", "before and after recordings", "a before/after page", "compare the visuals", or "record the old and new side by side". Records with Playwright on desktop viewports or an emulated phone. Proposes journeys from the diff and agrees them with the user before recording.
allowed-tools: [Bash, Read, Write, Edit, Grep, Glob, AskUserQuestion]
---

# Was / Now

**Record the same journeys on the build before the change and the build after it, with the same steps and the same pauses, so each pair differs only by the change.** The journeys come from the diff and are agreed with the user: never a fixed list, and never a journey the change can't affect.

The scripts in `scripts/` do the mechanical part: `record.mjs` drives and records with Playwright, `encode.mjs` prepares video with ffmpeg, `page.mjs` builds the page. This file is the order to run them in, and the traps already hit.

Needs: Node 18+, `ffmpeg` on `PATH`, and Playwright with its browsers installed in the project (`playwright` or `@playwright/test`). `record.mjs` resolves Playwright from the current directory, so run it from the project root.

## When it's worth it

A run costs two builds and a recording session, so it earns its place only on a change big enough that two screenshots can't cover it. Offer it unprompted only when **both** hold:

- **The change replaces or reshapes something shared.** It moves callers from one component or service to another, or it changes how a shared component looks or moves everywhere it's used.
- **It reaches widely.** About five or more call sites, or at least one high-impact flow (sign-in, checkout, a core form).

Don't offer it for a single screen, a new component with no "was", a copy change, or a restyle with one or two call sites. When someone asks for a was/now directly, run it whatever the size.

## 1. Read the change

Before asking anything, work out what the change touches:

- **What changed:** the diff against the base (`gh pr view --json baseRefName`, or `git merge-base HEAD origin/<default-branch>`). In a stack the base is the PR below, not the default branch, so the "was" build is the one the change sits on.
- **Where it renders:** grep every call site of the changed component, function or style. Group the call sites by **variant**: each option combination, size, theme or copy shape that renders differently.
- **Video or stills, per journey:** video for anything with motion or timing (overlays, toasts, transitions, loaders). Stills for layout-only changes (widths, spacing, typography), taken at several viewport widths.
- **Desktop or phone, per journey:** `--platform mobile` emulates a phone (a Playwright device preset: touch, mobile flag, scale and user agent). Add it when the change is responsive or touch-driven.

## 2. Agree the mode, the surfaces and the journeys

Ask with **AskUserQuestion**, in this order.

**Mode.**

|          | **Draft** — the change is still moving | **Sign-off** — the code is settled and the page is evidence for approval |
| -------- | -------------------------------------- | ------------------------------------------------------------------------ |
| Journeys | The 3–4 that answer the question       | Every variant and high-impact flow                                       |
| Widths   | One width                              | Small phone, large phone and desktop where relevant                      |
| Retakes  | Re-record the affected "now" takes     | Re-record every "now" take when the shared component changes (step 8)    |

Set `"mode": "draft"` in `was-now.json` for a Draft page: the eyebrow then starts with "Draft", so nobody reads it as sign-off evidence.

**Surfaces.** One question, `multiSelect: true`: **Desktop (Chromium)**, **Phone, iPhone (WebKit)**, **Phone, Android (Chromium)**. Safari and Chrome show different CSS bugs, so add both phone engines for a styling change.

**Journeys.** Propose a table, then ask which to keep, drop or add:

| Journey | Why it's in (call site / variant) | Real or direct | Video or stills | Surfaces |
| ------- | --------------------------------- | -------------- | --------------- | -------- |

What a good proposal covers:

- **Every variant at least once**, and two journeys for a variant with many callers.
- **Only what answers the question.** Every journey is recorded twice, in real time, at every width. Three or four well-chosen journeys usually beat ten.
- **What the change fixes or risks:** stacking over a dialog, a long or empty copy shape, dark mode, a small screen, a slow response.
- **Real or direct.** A real journey is more faithful. A direct route (a debug page, a query flag, a stubbed response with `ctx.page.route`) reaches variants no real journey can. Say which in the manifest.

For stills, also agree the viewports, for example `390x844,1024x768,1440x900`.

## 3. Build and serve "was" and "now"

Use two working copies: a git worktree for "was" at the base ref, and the branch for "now".

```bash
git worktree add ../<repo>-was <base-ref>
# install dependencies in the new worktree with the project's package manager
```

Serve each with the project's dev-server or preview command, **one at a time on the same port**. Stop one, serve the other. The same origin keeps cookies and local storage, so a sign-in survives the swap. To know when the server is up, poll `curl -s -o /dev/null -w '%{http_code}' <url>` for a 200; dev-server banners often carry colour codes that a plain grep misses.

If the app needs a session, sign in once and save Playwright storage state (`context.storageState({ path })`), then pass it with `--storage-state`. Never put credentials in the scenarios file.

Run one recording at a time. Two builds and two browsers in parallel slow every take more than they save.

## 4. Write the scenarios file

Copy [`scripts/example.scenarios.mjs`](./scripts/example.scenarios.mjs) next to the recordings, outside git or in an ignored folder (add it to `.git/info/exclude`). Write one scenario per agreed journey. Its header documents the `ctx` helpers.

- **Only `run` is recorded.** Navigation and state go in `setup`, so both takes open on the same frame.
- **Fixed pauses, shared constants.** Hold every overlay for the same time on both builds. A pair that drifts out of step reads as a behaviour change.
- **Leave the app as you found it.** A `teardown` undoes what `run` changed (a theme, a setting), and the file's `clean` closes stray dialogs, so take N never inherits take N−1.
- **Fixed headers can block a click.** At narrow widths a sticky header can sit over a control. Use `ctx.page.getByRole(…).dispatchEvent('click')` there.

## 5. Record

Record every "was" take, swap the served build, then record every "now" take:

```bash
node .agents/skills/was-now/scripts/record.mjs \
  --scenarios <dir>/scenarios.mjs --build was --out <dir> --base-url http://localhost:3000
# --platform mobile [--device "Pixel 7"]   --viewports 390x844,1440x900   --browser webkit
# --storage-state <file>   --only a,b   --label <name>   --user-agent-suffix <text>
```

Media lands in `<dir>/shots/` as `<scenario>--<variant>-<was|now>.mp4`. Stills are named `<scenario>--<variant>~<label>-<was|now>.png`. Re-run with `--only` to retake a single journey.

- **`--platform mobile`** defaults to an iPhone 13 in WebKit. `--device` takes any Playwright device name and uses that device's default browser unless `--browser` says otherwise.
- **Video** starts at page creation and runs until the context closes, so `record.mjs` trims both ends to the `run` step.
- **Steps only a person can do:** call `ctx.person(message)`. The run prints `ACTION NEEDED` and waits until the file it names is touched.
- **Check each journey is reachable before recording.** A redirect or a missing state can keep a page off screen. Where nothing works, drop the journey and say why under `method`.

## 6. Look at every pair before publishing

Watch each pair and write its verdict from what it shows: **Fixed** (`better`), **Same** (`same`), **Check** (`check`: a difference someone should rule on) or **Regressed** (`worse`). Don't soften a difference into "Same". A difference flagged honestly is what the page is for.

**Measure before calling something a bug.** Step through frames (`ffmpeg -ss <t> -i <file> -frames:v 1 out.png`) on both takes. A variable-frame-rate copy can hold a half-faded frame for a second, which is why `encode.mjs` always re-encodes at a constant 30fps. Re-encode any clip that didn't go through it.

## 7. Build and publish the page

Write `<dir>/was-now.json`:

```jsonc
{
  "title": "New dialog QA", // 2–4 words, the browser tab
  "publishedUrl": "…", // added after the first publish
  "heading": "Old dialog vs new dialog",
  "mode": "draft", // or "sign-off"; draft prefixes the eyebrow with "Draft"
  "eyebrow": "my-project · desktop + phone",
  "lede": "What was recorded and how to read it, in two sentences.",
  "chips": ["Chromium 1440x900", "light mode", "was: main", "now: feat/new-dialog"],
  "wasDetail": "Old dialog",
  "nowDetail": "New dialog",
  "method": ["Every journey that differs from a real one, what was opened directly, what wasn't covered, and on a production build what is blurred."],
  "groups": [{ "title": "What the change fixes", "scenarios": ["open-menu"] }],
  "scenarios": {
    "open-menu": {
      "title": "…",
      "kind": "the call site or variant",
      "verdict": ["better", "Fixed"],
      "body": "Was: …. Now: ….",
      "how": "Real journey / opened directly",
      // "nowOnly": true, — a new component with no "was": the page shows the "now" take alone
      // "wasDetail" / "nowDetail": "…", — override the manifest-wide captions for this pair
    },
  },
  "footer": ["Recorded <date> with <dir>/scenarios.mjs."],
}
```

Then run `node .agents/skills/was-now/scripts/page.mjs <dir>`. It writes `index.html` and prints the `files` map. Publish that page however the host does — an inline visual in Orca, an artifact in Claude, or simply give the user the file path — and republish from the same path after retakes so any link holds.

- **The page opens on a verdict tally** (for example "2 Fixed · 2 Check"), then **Open for review**, which lists every Check and Regressed pair. Both come from the verdicts, so the verdicts are what to get right.
- **Lead with what the change fixes**, then the high-impact flows, then the variants.
- **`method` states every deviation** from a real journey and everything not covered. Say "emulated phone, not a device" for every `--platform mobile` pair.
- **Save the link in the manifest** as `publishedUrl`, so a later session can find it.
- **A published page is private by default.** Ask the user to share it before linking it anywhere.

## 8. The review loop

The user reviews the page and flags differences. Fix them, then re-record the affected "now" takes with `--only`. **If the fix touches the changed component itself** (not one call site), re-record every "now" take: anything shared can move a journey nobody flagged. Republish to the same URL and say which pairs changed.

## Privacy

Prefer a local or test environment with fake data. Against production, even your own account, blur every email, name and other private field with a scenario's `blur` boxes, or choose screens that keep them out of frame.

## Clean up

Stop both servers and remove the "was" worktree (`git worktree remove ../<repo>-was`) once the user agrees. Keep `<dir>/` until the change merges: it's the source for any retake.
