---
name: pr-review
description: Review a pull request in any repo and any stack, and write a ranked Markdown findings file. Pass a GitHub PR number or URL (e.g. /pr-review 42 or /pr-review https://github.com/<owner>/<repo>/pull/42), or a branch range to review a whole stack. Runs the project's own build, test and lint, applies reading lenses (conventions, reactivity, architecture, behaviour preservation, dead code, security, reuse, naming), verifies each claim, and writes PR-<NUMBER>-Review.md to ./reviews/ or a folder you name.
---

Generate a structured review for a pull request — or for a whole stacked feature reviewed as one cumulative diff. The review runs a build/CI pass plus reading lenses: conventions & accessibility, reactivity & state, architecture, **behaviour preservation**, **dead code / left-behind**, **security & high-risk logic**, **reuse & placement**, and **naming honesty**. The architecture lens draws a **layer map** of new pieces. Findings are **verified by building, testing, typechecking test files, grepping for live consumers, and diffing against the base branch**. A self-calibration pass drops over-stated claims. The output is ranked, ID'd findings in a Markdown file. It scales from a single PR (one context) to a large diff or stack (fanned out by area — see Step 2.7).

This skill is stack-agnostic. Wherever a step says "the project's toolchain" or "the repo's conventions", **discover them first** (Step 1.5) and apply only the checks that fit.

> **Decision log — [`pr-review.CHANGELOG.md`](./pr-review.CHANGELOG.md).** Whenever you change this skill, append a dated entry: what changed, the failure it fixes, and the review that exposed it.

**Glossary.** _Base_ = the PR's `baseRefName` (or the repo's default branch for a stack). _Head_ = the reviewed commit. _Closure_ = every project/package the build tool considers affected by the diff, including dependents.

## Step 1 — Resolve the review surface (a PR, or a stack)

`$ARGUMENTS` is usually a single PR, but this skill also reviews a **whole stacked feature** as one cumulative diff. Detect which:

- **A stack / diff range** — args name a branch or a range like `origin/<base>...<top-branch>` (or the user says "review the stack / all the changes from X to main"). There is no single PR body or number. Use the merge-base diff `git diff origin/<base>...<top-branch>` as the surface. Anchor the Spec lens on the linked issues of the constituent PRs (Step 2.5). Attribute every finding to a file/area. For `{{PR_NUMBER}}` use the top PR number or a stable slug. Skip the `gh pr view`/`gh pr diff` calls below, but still save and index the diff (steps 2–3).
- **A single PR** — args are a PR number or URL. If a URL, extract the number and the `<owner>/<repo>`; pass `--repo <owner>/<repo>` only when the URL names a repo other than the current checkout's.

**Run this step yourself — do not delegate it.** The metadata is small, and you read the hunks for the lenses anyway. A subagent that relays the diff back makes a second copy of it.

1. **Metadata.** Run `gh pr view <NUMBER> --json number,url,title,body,author,baseRefName,headRefName,headRefOid,files,additions,deletions,changedFiles,closingIssuesReferences`. Each `files` entry carries its `path`, line counts and `changeType`. Group the paths by package/project for Step 2.7 routing and the Lens 0 file list. `files` stops at 100 entries; on a larger PR, take the full path list from the index in step 3.
2. **Save the diff outside the working tree.** Use an **absolute** path under the git directory, so it is never committed and never follows the review into a synced folder: `DIFF="$(cd "$(git rev-parse --git-common-dir)" && pwd)/pr-review/PR-<NUMBER>-<first 7 chars of headRefOid>.diff"`. Create the folder, then run `gh pr diff <NUMBER> > "$DIFF"`. For a stack, run `git diff origin/<base>...<top-branch> > "$DIFF"`, named with the stack slug. Do not pass `gh pr diff --exclude`: in some `gh` versions any exclude pattern drops the newline between files, so the index below finds only a few of them.
   - **Over 300 files**, `gh pr diff` fails with `HTTP 406 … diff exceeded the maximum`. Fall back to git: `git fetch origin pull/<NUMBER>/head <baseRefName>`, then `git diff origin/<baseRefName>...<headRefOid> > "$DIFF"`.
   - **Absolute**, because later steps may run from the review worktree.
   - **The SHA in the name** stops a re-review from reading a stale diff.
3. **Index and plan it.** `grep -n '^diff --git' "$DIFF"` gives the start line of each file's hunks. The index entry count must equal `changedFiles`; if not, the file is malformed — re-fetch it. Then run `awk -f .agents/skills/pr-review/diff-read-plan.awk "$DIFF" "$DIFF"`. It prints one `offset limit` pair per `Read` call, split at file headers and sized under the `Read` cap. It skips a lockfile (npm, pnpm, yarn, bun, Cargo, Poetry, uv, Pipenv, Bundler, Composer, Go) when a manifest also changed: the lockfile is long and generated. A lockfile change with no manifest change has no source, so the plan keeps it.

**Read the whole diff once, on every route — focused or fan-out.** You need the full picture for the seam pass and cross-file findings, so do not pick hunks. Make exactly one `Read` per plan line, with its offset and limit. Do not split the diff by eye: a fixed-size window ends mid-file and drops that file's last lines. State "read N of M files" in `{{METHOD_NOTE}}`, where M is `changedFiles`, and name any lockfile the plan skipped. Focus attention on new files, new modules/components/services, and modified shared files. The PR `body` is the primary intent context for the reading lenses.

### Run everything on the reviewed commit

Lens 0 and Step 3.5 run the toolchain and `git diff … HEAD` against **whatever is checked out**. Invoked from another branch, they produce green evidence for that branch and attach it to this PR. Pin the reviewed commit first:

1. **Get the target SHA.** A PR: `headRefOid`. A stack: `git rev-parse origin/<top-branch>` after `git fetch origin <top-branch>`.
2. **Already there?** If `git rev-parse HEAD` equals the target SHA, run in place.
3. **Otherwise, use a worktree — never switch the reviewer's branch.** `git fetch origin <headRefName>` then `git worktree add --detach ../<repo-name>-review-<NUMBER> <SHA>`, and run every later command from that directory. A fresh worktree has no installed dependencies: run the project's frozen/locked install there (e.g. `npm ci`, `pnpm install --frozen-lockfile`, `uv sync --locked`, `cargo fetch --locked`). If the install fails, Lens 0 is _couldn't-run_ — say so, never fall back to the caller's checkout.
4. **Re-check before Lens 0.** Confirm `git rev-parse HEAD` in the working directory equals the target SHA, and record the SHA in `{{METHOD_NOTE}}`.

Leave the worktree in place when done and give the user its path. Never `git worktree remove` it without asking.

### Read the PR description — it is primary context

**Always read the `body` in full before reviewing the diff.** It is the author's statement of intent:

- It tells you **what the PR is trying to do**, so you review against intended behaviour rather than guessing it from the diff.
- It often lists **behavioural claims and safety justifications** ("X is safe because Y", "behaviour preserved", "verified that…"). These are **the exact claims to verify** in Step 3.5. Treat each as a hypothesis and find the code that makes it true or false. Some of the strongest findings come from a stated safety net that does not exist in the code.
- It records what the author **deliberately retained, deleted, or scoped out** — check the diff matches.
- Note where the description **overstates or is silent** — a claim the code does not support, or a risky change it does not mention. Both warrant a finding.

If the user pastes extra context (a chat thread, issue notes), fold it into the same picture.

## Step 1.5 — Discover the project's conventions and toolchain

Before any lens runs, learn how this repo builds and what it asks of code. Read, if present:

- **Conventions:** `CLAUDE.md` (root and nested), `AGENTS.md`, `CONTRIBUTING.md`, `CONTEXT.md`, `.editorconfig`, the lint config (`eslint.config.*`, `.eslintrc*`, `ruff.toml`/`pyproject.toml [tool.ruff]`, `.golangci.yml`, `clippy.toml`, etc.), and any `docs/adr/` or `docs/decisions/`.
- **Toolchain:** the manifest scripts (`package.json` scripts, `Makefile`, `justfile`, `Taskfile`, `pyproject.toml`, `Cargo.toml`), and the CI workflows (`.github/workflows/*`, `.gitlab-ci.yml`). **CI is the source of truth** for which commands gate a merge — mirror them.
- **Monorepo tooling:** if the repo uses Nx, Turborepo, Bazel, Pants, Cargo workspaces, or pnpm/yarn workspaces, note how it computes the affected set.

Record a one-line summary for the method note ("TypeScript/React, pnpm workspaces, CI runs lint + typecheck + vitest"). Cite rules from these files by path when a finding relies on one. **When the repo has no written conventions, fall back to the conventions visible in surrounding code** and say so — never import another project's rules.

## Step 2 — Choose the output location

Default: `./reviews/PR-<NUMBER>-Review.md` in the repo root (`git rev-parse --show-toplevel`). If the user names a folder, use it instead — for example a notes vault such as `~/Documents/ObsidianVault/<folder>/`. Create the folder if it does not exist.

**Check `./reviews/` is not committed by accident.** Run `git check-ignore -q reviews/`. If it is not ignored, tell the user once and suggest adding `reviews/` to `.git/info/exclude` (local-only) or `.gitignore`. Do not edit either file without asking.

## Step 2.5 — Fetch the linked issue for context

If the PR links an issue (`closingIssuesReferences`, or an issue reference in the title, branch name or body), **read it before reviewing**. It is the source of truth for what the work was _supposed_ to do; the PR description is the author's account and may under- or over-state it.

- **GitHub issues:** `gh issue view <N> --json title,body,labels,state,comments`. **Always include the comments** — they carry scope changes, edge cases, and decisions made after the issue was written.
- **Another tracker** (Linear, GitLab, etc.): use whatever CLI or MCP tool is connected. When the raw response is verbose, delegate the fetch to a cheap subagent and have it return only a condensed summary.

Distil: acceptance criteria as bullets, key decisions from comments, scope changes or exclusions, and explicit warnings ("don't touch X"). Use it to:

- **Anchor the Spec lens** — does the diff deliver what the issue asked for? Flag scope gaps and scope creep.
- **Cross-check the PR description against the issue** — a claimed behaviour the issue required is a point to verify; something the issue forbids is a finding.
- **Catch missing context** — a comment ("the X flow is handled in a follow-up") can turn an innocent-looking change into a blocker.

If no issue is linked or it cannot be fetched, say so in `{{METHOD_NOTE}}` — the review is diff- and description-based only. **Never block on an issue you cannot fetch.**

## Step 2.7 — Size & route the review (single-context vs fan-out)

Size the surface: `git diff --shortstat <base>...<head>` plus the changed-file count. In a monorepo, enumerate the affected projects with the repo's own tool (e.g. `nx show projects --affected`, `turbo run build --dry=json --filter=...[<base>]`, `cargo metadata` + changed paths). Note the **closure** (every dependent the build tool will rebuild) versus the **directly-changed** projects. The closure is for Lens 0's toolchain; the directly-changed set is what the reading lenses cover.

- **Focused PR (≈ ≤ 20–25 changed files, single PR) — the default:** review in ONE context. A single reviewer holding the whole diff catches cross-file interactions natively. **Do not fan out** — for a small PR it is overhead and it _loses_ the holistic view.
- **Large diff or stack-wide review:** **fan out** read-only reviewers **by area** (coherent file slices — per package, app or feature). Each applies the _reading_ lenses (A–H) to its slice and returns structured findings (proposed ID + tier, file:line, what, why, evidence level, lens). Split **by area, not by lens** — a lens-per-agent makes every agent re-read every file. Give each reviewer a one-line map of the other areas. Give each one the saved diff path plus the index lines for its files, and have it read only its slice from disk. Never paste hunks into its prompt.

**Fan-out is gather-only.** Lens 0, Step 3.5 verification, synthesis, dedup, ranking, self-calibration (Step 4), and the verdict all stay with **you**. Parallelise the reading, never the judgement.

**After gathering, run a seam pass (mandatory when fanned out).** A finding that needs _two_ areas at once falls between reviewers. Hunt cross-area interactions: a contract/output/event changed in area A and consumed in area B; a behaviour removed in one file but relied on in another (Lens D at the seam); a shared mock/type whose change ripples across slices; a helper added in one package whose twin already exists in a sibling package, or a behaviour changed in one twin but not the other (Lens G item 2 — each area-reviewer sees one package, so this one is always yours); a name whose meaning changed in area A while area B reads the old meaning (Lens H item 2). Verify these yourself.

State the routing in `{{METHOD_NOTE}}` — single-context, or N area-reviewers + a seam pass.

## Step 3 — Apply the review lenses

Work through each lens in sequence. Produce an internal list of findings per lens; you rank and deduplicate across all lenses at the end. (When fanned out, each area-reviewer runs **A–H** on its slice; **you** run Lens 0 once globally and own the seam pass.)

**Run Lens 0 first.** Lenses A–H read for _quality_ and risk. They will not catch a duplicate object key, a missing required field, or a stale test — those surface only by _running the toolchain_. The highest-value findings on a typical PR are mechanical "will CI go red" failures, so the mechanical pass comes first.

### Lens 0 — Build & CI health (run BEFORE A–H)

**Delegate to a cheap subagent (model: haiku).** Toolchain output is large and mechanical and must not fill your context. Give the subagent the base ref, head ref, the directly-changed file list, the CI commands you found in Step 1.5, and the instructions below. It returns:

```
{
  affectedProjects: string[],          // full closure, or ["<root>"] for a single-package repo
  directlyChangedProjects: string[],
  perProject: {
    name: string,
    build: "passed" | "failed" | "could-not-run" | "n/a",
    test: "passed" | "failed" | "could-not-run" | "n/a",
    lint: "passed" | "failed" | "could-not-run" | "n/a",
    typecheck: "passed" | "failed" | "could-not-run" | "n/a",
    errors: string[]                   // trimmed excerpts, essential lines only
  }[],
  testTypecheck: { project: string, clean: boolean, newErrors: string[] }[],
  danglingRefs: { symbol: string, remainingCount: number }[],
  couldNotRun: string | null
}
```

You reason over this result only; raw output never enters your context. Treat every failure as a **Priority 1** finding (`BUG-`/`TEST-`). Do not skip this lens because the diff "looks clean" — duplicate keys, missing required fields and tests not updated for a rewritten API read as clean and fail only under the compiler.

**Run the toolchain the way CI does.**

- **Mirror CI's commands.** Use the scripts CI calls, scoped the way CI scopes them. In a monorepo, let the build tool compute the affected closure (`nx affected -t build test`, `turbo run build test --filter=...[<base>]`, etc.) instead of hand-looping projects — a manual loop is the instruction that gets silently abandoned halfway.
- **Name only targets that exist.** Some tools skip a missing target and exit 0 ("No tasks were run"), which reads as a pass. Check the target exists in the config before you count it.
- **Exclude end-to-end suites from a unit pass** when they need a running app or browser; they fail for reasons unrelated to the diff. When the closure is very wide (most of the repo), say so in `{{METHOD_NOTE}}` and run the directly-changed projects plus each app's typecheck rather than leave a 20-minute run unattended.
- **Lint the changed files the way CI does.** If CI lints only changed lines (e.g. a diff-aware lint plugin), an empty result on a staged or committed surface may mean the plugin saw nothing. When output is empty, lint the files without the diff filter and confirm no problem falls on a changed line.
- **A library's tests are not run by its app's test target.** When a diff's centre of gravity is one project but it also touches a second, the second one's tests are the ones that get dropped. An affected-closure run closes this by construction.
- **Stale build cache.** In a fresh worktree or after a branch switch, a monorepo tool can report a wrong affected set or phantom boundary errors from a stale project-graph cache. If the affected list looks wrong, reset the cache (e.g. `nx reset`) and re-derive.

**A check has three outcomes: passed, failed, or _couldn't run_.** Lens 0 is meaningful only if the commands executed on the reviewed HEAD. Missing dependencies, a wrong runtime version, or a daemon error make the tool **error out** — that is _not_ a pass. Confirm the tool ran: it emitted real pass/fail counts, not `command not found` or `Cannot find module`. **Beware piping through `| tail` / `| grep`:** a pipe's exit code is the _last_ command's, so a failed build piped to `tail` reports exit 0. Check the output, not `$?` of a pipe. If the toolchain cannot run, say so, do NOT emit `ev-built`/`ev-test`/`ev-typecheck` on any finding, and cap the verdict (Step 5).

1. **Typecheck the test files (diff-aware).** In typed languages, some test runners strip types without checking them (e.g. vitest/esbuild, babel-jest, `ts-node --transpile-only`), and some builds exclude test files. Then a green build plus a green test run does **not** mean the tests typecheck. If the repo has a separate test tsconfig (or equivalent), run the typechecker against it for every project whose tests or mocks the PR touches. A baseline of pre-existing errors is common, so be diff-aware: a finding is any error in a file the PR touched, or in a mock/fixture factory its type changes could break. → `ev-typecheck`
2. **Build the affected closure.** → `ev-built`
3. **Run the affected tests**; cite pass/fail counts per project. **A green run is not a clean run — read the full output, not the summary.** A test that passes while logging framework errors or warnings is often inert: it sets an input that does not exist, renders an unknown element, or swallows an unhandled rejection, and asserts nothing. Treat a passing-but-error-spamming test as a `TEST-` finding. **Never filter the run through `grep -E 'pass|fail'`** — that filter is how copied or phantom test setup survives every reviewer. Be suspicious of setup lines copied from a sibling test. → `ev-test`
4. **Dangling-reference grep after any deletion/rename** — grep the repo for leftover references to a deleted or renamed shared symbol/module and report the count ("`X` deleted; 0 remaining references" or "still referenced in N files"). A deletion with surviving references is P1.
5. **Coverage audit on rewrites & new files (enumerate, don't assert)** — list the **new branches** the code introduces (each conditional, switch arm, event handler, timer/deferred path, error path) and confirm a test exercises each. Read the project's coverage threshold config before judging. A rewrite that adds interaction branches but tests only the static first render is a `TEST-` finding. **Never write "good test coverage" in _What's working well_ without this enumeration.** → `ev-test`
6. **Config / CI gate-relaxation diff** — diff any changed lint config, build/boundary config, compiler config (`strict*` flags, path aliases), CI YAML, and manifest scripts for a **silently weakened gate**: a disabled or downgraded lint rule, a widened module boundary, a loosened strict flag, a removed or skipped test or CI job. These pass every build — they _are_ the build config. A weakened gate with no stated justification is a P1 `STD-`. → `ev-diff`

A clean Lens 0 is itself a result — record it in **Checked & cleared** ("✓ test typecheck clean", "✓ no dangling refs").

### Lens A — Conventions, accessibility, naming

Apply each item that fits the stack. Cite the repo's own rule (Step 1.5) where one exists.

1. **Focus states** (UI) — `outline: none` on interactive elements, or custom `:focus-visible` overrides that bypass the project's focus style.
2. **Units & sizing** (UI) — fixed pixel heights that clip text, arbitrary one-off values, magic numbers where the project has design tokens or theme values.
3. **Design-system compliance** (UI) — hard-coded colours or font sizes where tokens exist.
   - **The utility/token actually resolves.** For any utility class or token the diff adds or changes (Tailwind, CSS-in-JS theme keys, CSS variables), confirm it _exists_: grep its repo-wide usage and check it against the theme config. An unknown Tailwind class emits **no CSS rule** — it compiles, lints, builds and tests green, then renders with the property unset. A class that appears **once in the whole repo** and is not a theme key is the signature of a nonexistent token → P1 `BUG-` (invisible to Lens 0). Trap: a CSS variable name is often _not_ the utility suffix.
   - **…and is semantic, not palette** — if the project has semantic tokens over a raw palette, a palette token used where a semantic one exists is a P2 `STD-`.
4. **Unnecessary stylesheets** (UI) — a new stylesheet where the project's utility approach would do.
5. **Screen reader & keyboard UX** (UI) — `aria-live` on high-frequency updates, missing keyboard handlers, invalid HTML nesting (`<button>` inside `<p>` or `<a>`), an icon-only control with no accessible name, `aria-disabled` without a handler guard.
6. **Duplication within the diff** — near-identical functions or constants the PR itself writes twice. Duplication _against the existing repo_ is Lens G.
7. **Naming** — abbreviated identifiers (`cfg`, `svc`, `el`, `btn`, `err`, `res`), unless the repo's conventions allow them.
8. **File structure** — does it follow the repo's file layout and splitting conventions (e.g. inline templates or styles beyond a few lines when the repo uses separate files)?
9. **Inline styles** (UI) — `style="..."` for static values where the project uses classes.
10. **Prefixes & namespaces** — CSS class, component selector, package or module prefixes the repo requires.
11. **Regressions in primitives** — date parsing (`new Date(string)` is timezone- and format-sensitive), timezone handling, removed public exports.
12. **Object spread ordering** — `{ ...incoming, field }` vs `{ field, ...incoming }` decides which value wins.
13. **Semantic naming** — boolean double negatives, `get*` with side effects, `handle*`/`on*` misuse.
14. **Comments name the identifier, not its display copy** — a comment that cites a user-facing label or marketing name where the code keys on an enum or ID goes stale silently when the copy is reworded. Same failure as a comment that writes out a token's resolved value (`// 12px`). Exempt: user-facing copy itself, and wire-contract strings. Normally P3.
15. **Control flow** — when branching on an enum or discriminant with several cases, prefer the language's `switch`/`match` over `if/else if` chains (unless the repo says otherwise). Flag a PR that converts one into the other without reason.

### Lens B — Reactivity & state (UI frameworks, async code)

Apply the items that match the stack. The framework names below are examples; translate each to its equivalent.

1. **Render-skip strategy** — a component recomputing on every change where the codebase derives the same value with `createMemo` or a computed signal.
2. **Modern API adoption** — new code using an idiom this stack has moved off: `on()` (removed in Solid 2 — use the `createEffect` compute/apply pair), writes from an effect's owned scope without `ownedWrite`, or `batch` where a memo would do.
3. **Reading inputs too early** — reading a prop/input at construction or field-initialiser time before the framework sets it.
4. **Render-path work** — expensive or unmemoised calls in templates/render functions, impure pipes, `indexOf` in loops.
5. **List identity** — missing or unstable keys (`track`, `key`, `:key`), or identity on objects recreated each render.
6. **Mutation vs new reference** — mutating an array/object that a reference-equality check guards, so the change is never seen.
7. **Unstable references** — inline object/array/function literals passed to memoised children or used as effect dependencies.
8. **Subscription & listener hygiene** — subscriptions, listeners, intervals or observers with no teardown on unmount/destroy. A completing operator (`take(1)`) alone leaks if the source never emits.
9. **Effect misuse** — an effect that writes other state (use derived/computed state), nested effects, or effects used for data derivation.
10. **Conditional dependency tracking** — reactive reads after an early return, so the dependency is sometimes not tracked.
11. **Callbacks outside the framework's scheduler** — `IntersectionObserver`, `ResizeObserver`, WebSocket or third-party callbacks updating state in a way the framework does not notice.
12. **Async data-state completeness** — for every new/changed async data consumer, confirm the UI handles **error**, **empty**, and **pending** states, or that each is provably impossible. Flag a non-null assertion on async data and a subscription/promise with no error path on a user-visible fetch. On money or account data, a blank screen on a failed call is a P1.
13. **View never marked dirty** — a component under a skip-render strategy writes plain (non-reactive) state inside an async callback (subscription, `.then`, timer, dialog dismiss) with no change notification. It builds and tests green, but the screen stays stale until an unrelated event repaints it. Confirm the state is rendered, and that the write lands after real async work (not a synchronous initial emission). Fix: make the state reactive in new code; an explicit change notification in legacy code. Check Lens D too: a refactor that removes such a call re-opens the bug. `BUG-`, P1 when the stale value is money or user-critical state.

### Lens C — Architecture (isolation, risk)

1. **Friction** — is the intent clear? Would a new contributor understand it without extra context?
2. **Isolation** — can this be tested, swapped, or removed independently? New coupling?
3. **Conventions** — does it match the surrounding codebase patterns?
4. **Domain alignment** — is this in the right module/bounded context? Is authority in the right place?
5. **Architecture** — clean interfaces vs spreading complexity? Right abstraction level?
6. **Smallest acceptable solution** — over-engineering, speculative abstraction, unnecessary scope?
7. **Risk & side effects** — type casts that silently pass `null`, swallowed promise rejections (`void fn()`, floating promises), timing issues.
8. **Pattern completeness** — a new canonical pattern that does not replace what it was meant to?
9. **Name honesty** — covered by Lens H.
10. **Multicast at an API boundary** — N subscribers or N components triggering N identical fetches with no shared cache or dedupe.
11. **Layer map** — see below.
12. **Gate inputs prove what the gate assumes** — a gate is a data-decided condition that allows or blocks an action or moves the app to a new state: an enabled submit button, an offered option, a route guard, a "started" latch. Copy choice and styling are not gates. A feature-flag read is a gate input: trust the value the flag provider returns, but check the gate does not act on a default emitted before the flag provider is ready. When the diff adds a gate or changes one of its conditions, name what each input proves on its own. Then read the producer of the deciding input once: what does it hold _before_ the event the gate assumes (not loaded, not confirmed, not happened yet)? If the producer only passes an API field through, the question moves to the contract: read the backend source if available, otherwise ask the author. A comment that asserts what a value means ("any", "always", "never") states the assumption, so check that line first. A gate that can open on a value that does not prove its event is a `BUG-`, P1 on money, auth or irreversible-action gates when evidence shows it; with evidence missing it is a P2 question. Example: a "can trade" gate trusts `lastPrice > 0`, but the feed falls back to a reference price before the first real trade, so the gate opens early.
13. **Shared code knows no consumer** — when the diff makes general code (session lifecycle, app bootstrap, shared libraries, interceptors/middleware, reusable components) import, call, or branch on one specific consumer, it is an `ARCH-` finding, P2. The tell is an import pointing from general to specific, or a consumer-specific flag passed into a leaf. Two costs follow: every new consumer edits the shared code, and any path that skips the call fails silently. The fix reverses the arrow: the consumer listens to an event, registers through an extension point, or the shared code takes a semantic value. Infrastructure the general code owns (storage clear, logging, telemetry identity) is exempt.

#### Layer map — draw the layout, then ask about it

Run this when the PR adds or moves two or more modules, services or components. Skip it for a fix inside one file. A map makes you place each piece, and a piece in an odd layer is plain once drawn.

**The map produces questions, not findings.** Layout is a bet about the next change, and the author often knows what the reviewer does not. The honest report is a question in **Design questions** (Step 6), which the tiers do not count.

Place every new or moved piece in one layer. Adapt the names to the stack; data flows up, user actions flow down.

| Layer          | Holds                                        | Typical job                                   |
| -------------- | -------------------------------------------- | --------------------------------------------- |
| 1 · Host       | routed page / entry point / handler          | routing and app-only state                    |
| 2 · Glue       | containers, controllers, app services        | wire state to views, pass inputs, emit events |
| 3 · UI / view  | presentational components                    | render inputs, emit outputs                   |
| 4 · Domain     | facades, use-cases, domain services          | answer a question a page or caller needs      |
| 5 · Data       | API clients, repositories, caches            | requests, persistence, flags                  |

Ask of the map:

- **Does a presentational piece inject or import data access?** Then it needs mocks to test or preview, and cannot render outside this feature.
- **Who navigates / redirects?** If a shared piece calls the router, could another host need a different route?
- **Does each domain service answer one question?** If one answers two, can one answer change without the other?
- **Is a layer skipped?** A view that calls the data layer, or a host that builds a request, ties two layers together.
- **Where does request dedupe live?** N cards each firing a request is item 10, and a finding.
- **Does one app's glue hold logic a sibling app also needs?** That is Lens G item 2, and a finding there.

**Ask only when you can name the cost** — the specific change it makes harder. No named cost, no question. Cap at three, cite `file:line` for each. When a map was drawn but no question earns a slot, keep the map and write "No design questions." Omit the section only when no map was drawn. A shape the PR or issue already explains earns no question.

**A question becomes a finding in two cases only:** it causes a bug or duplicate today (`BUG-`/`DUP-` with evidence), or a written repo rule backs it (`ARCH-` with the rule cited).

### Lens D — Behaviour preservation (refactor safety)

Lenses A–C read what the diff _adds_. This lens reads what it _removes_ — a refactor that silently drops a behaviour meant to survive. **You cannot lean on the PR description here:** an accidental drop is by definition undescribed, and it leaves no dangling symbol, so Lens 0's grep misses it too.

For every file that is a **refactor** (modified, not net-new — especially rewrites, "no behaviour change" cleanups, and consolidations), diff old-vs-new and **enumerate each removed or altered behaviour**:

1. **Side effects** — a removed log/dispatch/state write/cache invalidation/refresh call.
2. **Emitted events / outputs / return values** — an emission gone, or firing under different conditions.
3. **Guards & branches** — a removed `if` / early return / null check / error path; a narrowed or widened condition. When the condition belongs to a gate, run Lens C item 12 on what is left.
4. **Lifecycle & timing** — a removed teardown/timer-clear/unsubscribe; one-shot ↔ live changes; reordered `await`s; debounce/delay changes.
5. **DOM / UX management** — dropped scroll reset, focus management, clear-on-switch, loading state, animation, list identity.
6. **Inputs / defaults / parameters** — a removed parameter, or a changed default.

**Classify each removal:** _intended_ (backed by the issue/description → `PROD-`, route to QA) or _unexplained_ (→ `REG-` candidate; diff vs base and flag). The discipline is **enumerate, then justify each removal**. Pay special attention to "pure refactor / no behaviour change" framing and to consolidations that fold N call sites into one. A removal confirmed equivalent goes in **Checked & cleared** ("✓ side effects preserved across the rewrite").

### Lens E — Dead code / left-behind (the mirror of Lens D)

Lens D asks _did the refactor drop something that should have survived?_ This lens asks _did it keep something that should have been removed?_ A refactor strands code by deleting the **caller**, not the **definition**: the definition's lines are untouched, so a diff-filtered unused-variable lint never looks at them, and the compiler cannot prove a symbol reachable via templates, DI, reflection or a public API is unused.

Run on every refactor, consolidation or replacement. For each symbol the diff **retains, or whose call sites it rewrites or removes**, ask whether anything still reaches it:

1. **Superseded files left in the tree** — a module replaced by a new one, with the old file never deleted.
2. **Orphaned test & fixture files** — a test, page object, mock or fixture whose subject was deleted _or is itself dead_. A passing test of dead code reads as coverage while testing nothing used.
3. **Stranded members** — a private method/field/derived value whose last reader was removed in this diff (grep the class **and** its template/markup).
4. **Unreachable branches** — a branch that became constant after the change.
5. **Cold declarations** — enum members, constants, DI tokens, types no longer referenced.
6. **Production symbols reachable only from their own test** — frame them as dead together, not as tested code.

**Prove the negative before you claim it.** A dead-code finding is an _absence_ claim, credible only if you enumerate where you looked. Before declaring a symbol dead, confirm **every applicable surface returns empty**, and **record which ones you ran** (that record is the `ev-grep` evidence):

- **Symbol name** — repo-wide, not only the current package.
- **Markup reference** — component selectors, tag names, template references (templates often reference the selector or tag, not the class).
- **Routes** — route tables, lazy-load import strings, file-based routing paths.
- **Dependency injection / registries** — provider lists, containers, plugin registries, decorators.
- **Barrels / public API** — exported from an `index.*` or package entry point? A consumer in another package (or another app in the repo) may use it. Public surface with real external consumers is **not** dead.
- **Framework-invoked** — lifecycle hooks, decorated handlers, test fixtures, CLI entry points, serverless handlers. Never flag these on "no caller found".
- **Dynamic / string** — reflection, string-keyed lookups, config files, analytics keys, form-control names.

If **every** applicable surface is empty → `DEAD-` (P2 by default; **P1 when it misleads** — a retained guard that hides a bug, dead code still registering a side effect, or an orphaned test that reads as coverage). If **any** surface hits, it is alive: drop the finding, or record deliberately retained public surface in **Checked & cleared** with the reason.

### Lens F — Security & high-risk logic

Lenses A–E read for generic quality; **none goes looking for injection, data-exposure, money-math, permission or irreversible-action defects.** This lens does. Security checks (1–2) run on **every** PR. Correctness checks (3–6) fire **mandatorily** when the diff touches money, payments, quantities, auth/session/permissions, personal data, or irreversible actions — decide by **diff content**, not folder name.

**Security & data protection (every PR):**

1. **Injection & unsafe rendering** — sanitiser bypasses (`bypassSecurityTrust*`, `dangerouslySetInnerHTML`, `v-html`, `|safe`, `mark_safe`), `innerHTML` bound to dynamic data, SQL/shell/template strings built by concatenating user or API values, unvalidated redirect targets, unsafe deserialisation. Each compiles and tests green.
2. **Sensitive data reaching a sink** — personal data, credentials, tokens or financial values written to logs, analytics, error-tracker context, client storage, URLs/query params, or committed fixtures. Also secrets added to source or config.

**High-risk correctness (when the diff touches it):**

3. **Eligibility & state gates** — for new or modified logic that permits an action (purchase, transfer, submit, delete, publish), is every precondition present and correct? The _removal_ case is Lens D's. A present gate can still trust an input that proves less than it assumes — run Lens C item 12.
4. **Money / quantity math** — check arithmetic, units (cents vs whole units), and rounding direction. A bare `parseFloat` / `* 100` / `Math.round` on money is a finding until proven correct.
5. **Precision & time** — binary-float arithmetic on currency (prefer integer minor units or a decimal type), truncation vs rounding mode, and timezone/DST correctness for anything scheduled or session-bound.
6. **Auth / session / permission** — new or changed guards, role checks, token handling, CSRF/CORS config; a weakened or bypassed check is P1.

**Don't leak in the review itself.** The review quotes code into a saved file. Before quoting, confirm the excerpt (and any touched fixtures or test data) holds no real personal data or secrets; mask them if so.

**Flag, don't rule.** Where a finding touches legal, regulatory or compliance questions, describe the risk and route it to a human with that authority (`{{RISK_NOTE}}`); do not make the determination. Tag security/data findings `SEC-`; correctness bugs stay `BUG-`/`REG-`.

### Lens G — Reuse & placement (does this already exist, and is it at the right altitude?)

Lens A item 6 reads _inside_ the diff. None of A–F asks whether the repo already has what the PR adds. A PR that rebuilds an exported helper, re-declares an API type, or lands a generic util in one app passes every other lens. Apply the repo's own reuse rules if it has them.

**Scope: net-new symbols and files, plus modified app files for item 2.** For each new exported function, type, enum, constant, service or component:

1. **Already exists?** A helper is almost always named differently from the one the PR wrote, so search by _concept_, not by name: grep concept words across package entry points / barrels first, then across util/helper files (`*util*`, `*helper*`, `lib/`, `utils/`). A wire type or enum carries its contract's name, so grep the **exact** name repo-wide instead. For a new UI component, search the shared component library and its stories/docs.
2. **Sibling twin?** In a repo with several apps or packages that do the same job for different targets (web/mobile, admin/customer, v1/v2), look for a twin in the _other_ one for each file the diff adds **or modifies**: same filename, same exported symbol, or the same behaviour under another name. Skip this item in a single-app repo. Check:
   - **Half-fix.** The diff changes a behaviour in one twin while the other keeps the old one. Cite both files doing the same user-facing job and show the untouched one still reaches the old behaviour. With both, and unless the PR/issue says they should differ, this is a `BUG-`/`REG-` in the untouched twin, P1 or P2 by impact. With either missing, it is a P2 question. This is divergence the PR introduces, so the "introduced, not inherited" guard does not clear it.
   - **Hoist candidate (new files only).** A new file whose twin already exists, where the two must always change together, belongs in a shared package both import. Apply the wrong-abstraction guard first. A twin pair the PR only modifies is inherited duplication: at most one chip-away line in **Checked & cleared**.
3. **Right altitude?** Generic code (takes primitives, returns a primitive, names no product concept) inside one app or feature belongs in a shared/core package — especially when the repo's import rules make app-local code unreachable to others. Check the reverse too: code in a shared/core package that changes when one product's rules change belongs with that product.
4. **Dependency direction** — a "move it to the shared package" suggestion must not drag app-specific state or frameworks into it. Suggest the pure function instead.

**Findings (`DUP-n`)** must cite the **existing** implementation's `file:line` (or the twin's path).

- A re-declared **wire type / enum** → **P1**: two sources of truth for what the backend sends, and they drift.
- A duplicated helper, a sibling twin, or code at the wrong altitude → **P2**. Say whether the fix is _import it_, _extend it_ (add the option rather than fork), or _move it_ (and where). When the wrong-abstraction guard applies, say _keep both_ and withdraw.
- A near-copy whose behaviour already differs (one returns `'0'` for bad input, the other `null`) → raise it: two call sites that look interchangeable are not.

**Guards against noise.**

- **Introduced, not inherited.** Pre-existing duplication in a touched file is at most one chip-away line in **Checked & cleared**.
- **Hoist on real reuse only** — two or more current consumers, or a twin that exists today. Not a hypothetical future caller.
- **Same reason to change, or only the same shape?** Keep the duplication when the shared version would need flags, casts or adapters to serve both callers, or would join code each side owns separately. When values must still agree, share only the _data_ (a constant or fixture), not the logic. Duplication costs less than the wrong abstraction.
- **Out-of-scope moves go in a separate PR.**

### Lens H — Naming honesty (does each name hold one meaning, and still the right one?)

Lens A items 7 and 13 catch abbreviations and style. Neither asks whether a name tells the truth. A dishonest name compiles and passes every test, then the next reader trusts it and writes a bug.

**Scope:** identifiers the diff adds, and existing identifiers whose meaning the diff changes — fields, props/inputs, state, enum members, parameters, function, type and service names.

1. **Conflation** — one identifier holds two things that can change independently. Ask: can one be true while the other is false? The common form is a fact (from the clock, a server, an API) fused with a choice (a stored preference) — e.g. `extendedHours` meaning both "an extended session is open now" and "the user wants extended-hours figures". Other forms: `isLoading` for first load and refetch; `disabled` for "flag off" and "no permission". Fix: split it.
2. **Drift** — the diff changes what a name holds (wider scope, new units, flipped polarity, newly nullable) but keeps the name. Grep every reader; each one that assumes the old meaning is a bug.
3. **Wrong claim** — the name says more or less than the value proves — e.g. `lastTradedAt` holding a feed's as-of time, so it claims a trade it cannot prove. Other forms: `isEligible` that checks only a flag, `get*` that writes state, a service named for one product that branches on two.
4. **Synonyms** — a second name for a concept that already has one (`symbol`, `ticker`, `code`), or one name for two concepts. Use the project's existing name: `CONTEXT.md` or a glossary if the repo has one, else the existing code.

**When to rename in a brownfield change:**

- **The diff changed the meaning → rename in this PR.** The kept name is the finding.
- **The name was already wrong and the diff only touches it → suggest a separate PR.** P3, or one line in Checked & cleared.
- **Never rename a wire field** (API DTO, stored key, analytics event). Map to an honest name at the boundary.
- **A public rename has a cost** (exported symbol, component prop). State the consumer count with the suggestion.

**Evidence bar.** A `NAME-` finding must show the misreading: two readers that read the name differently (`file:line` each), or the bug path. "Could be clearer" without that is cut. P1 when a reader already misreads it (merge with the `BUG-` it causes). P2 when a conflated name spreads across a public signature. P3 otherwise.

## Step 3.5 — Verify before you claim

Earn every Priority 1/2 claim with something you ran or diffed, and record _how_ on the finding.

1. **Diff behavioural changes against the base.** For changed logic, run `git diff origin/<base>...HEAD -- <file>` from the pinned commit (or read its hunks from the saved diff) and frame the finding as a delta: "on `<base>` X; on this branch Y." A regression claim with no base comparison is a guess.
2. **Run the relevant build/test.** "The suite fails" must mean you ran it. "It builds" must mean you built it. Cite the result (pass/fail counts, error text).
3. **Typecheck the test files (diff-aware) — mandatory when the PR touches tests, mocks or fixtures in a typed language whose test runner does not typecheck.** See Lens 0 item 1. A change to a shared interface or DTO almost always implies a mock/fixture factory edit — grep for the factory and confirm it compiles. Any new error there is a P1 `TEST-`/`STD-` (CI-red).
4. **Tag each finding with its evidence** on its **Evidence:** line:
   - `ev-read` → "read" (static reasoning from the diff only)
   - `ev-built` → "built"
   - `ev-test` → "test-run"
   - `ev-typecheck` → "test typecheck"
   - `ev-grep` → "consumer grep" (an absence proven by grepping _every_ reachability surface — required for `DEAD-`; a partial grep is not `ev-grep`)
   - `ev-diff` → "diffed vs base"

   **An evidence tag claims you ran it _now_, on this HEAD.** Never emit `ev-built`/`ev-test`/`ev-typecheck` for a check that errored, was skipped, or ran on another branch — that is `ev-read` at best.

5. **Write the `{{METHOD_NOTE}}`** — one short paragraph stating what you ran/diffed (commands + headline result), the stack summary from Step 1.5, the reviewed SHA, the routing, and "read N of M files". If you only read the diff, say so plainly. If the PR touched tests in a typed language, state the test-typecheck result explicitly; "build + test passed" is **not** a substitute. If a check **could not run**, say so in those words.

A finding backed only by `ev-read` is a hypothesis; keep it at most Priority 2 unless the code alone is conclusive (e.g. a literal `outline: none`). A `DEAD-` finding is Priority-1-grade only when `ev-grep` shows **every** reachability surface empty.

## Step 4 — Rank, ID, and deduplicate findings

Sort all findings (and, when fanned out, all area-reviewer findings + the seam pass) into three tiers:

| Priority | Label           | Criteria                                                                                                    |
| -------- | --------------- | ----------------------------------------------------------------------------------------------------------- |
| 1        | Block / Discuss | Bugs, CI failures, accessibility violations, invalid HTML, security issues, convention violations on new files |
| 2        | Concern         | Duplication, architectural concerns, risk, style violations that could drift                                |
| 3        | Style / Nit     | Modernisation, minor naming, low-impact patterns                                                            |

If the same issue appears in several lenses, merge into one finding and list every lens. Count the findings per tier for `{{COUNT_BLOCK}}`, `{{COUNT_CONCERN}}`, `{{COUNT_STYLE}}`.

### Product evolution — intentional changes, not defects

Separate **deliberate behaviour changes** from bugs. A change made _on purpose_ — a removed affordance, retimed animation, reworded copy, dropped interaction — is **not a regression**. Flagging it as `BUG-`/`REG-` is a false positive.

Collect these under **Product evolution — flag for QA**. For each: state what changed, confirm the wiring is intact (run the Lens E grep; no orphaned handlers), and name who should sign off.

- Use the `PROD-n` prefix.
- **Do not count these in the tier totals** — they are QA routing, not defects.
- Broken or dangling wiring makes it a `BUG-`; clean wiring with only the _UX intent_ in question makes it `PROD-`.

### Design questions — tradeoffs, not defects

Lens C's layer-map questions (at most three) go in their own uncounted section. They do not move the verdict.

### Give every finding a stable ID

Assign each finding a **category-prefixed ID** so it can be referenced in PR threads ("is BUG-1 fixed?"). Number within each category in **discovery order**, and **keep each ID stable for the life of the PR — never renumber on re-rank or re-review**. A withdrawn finding _retires_ its number; a new one takes the next free number. Put the ID in the finding title, after the badge.

| Prefix   | Category                                                                                                   |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| `BUG-n`  | Correctness / logic defect                                                                                 |
| `REG-n`  | Regression vs base (behaviour that worked before)                                                          |
| `TEST-n` | Missing or failing test coverage                                                                           |
| `A11Y-n` | Accessibility violation                                                                                    |
| `ARCH-n` | Architecture / isolation / pattern concern                                                                 |
| `STD-n`  | Standards / conventions (naming, structure, design system)                                                 |
| `DEAD-n` | Dead / stranded code left behind after its consumers were removed                                          |
| `SEC-n`  | Security / data protection — injection, unsafe rendering, sensitive data to a sink, secrets                |
| `DUP-n`  | Reuse & placement — rebuilds something the repo has, a sibling twin, or code at the wrong altitude (Lens G) |
| `NAME-n` | Naming honesty — conflated, drifted or wrong-claim identifier, or a synonym (Lens H)                      |
| `NIT-n`  | Style / modernisation nit                                                                                  |
| `PROD-n` | Product evolution — intentional behaviour change to QA, not a defect                                       |

The ID is independent of the tier — a `BUG-` can be P1 and an `ARCH-` P2.

### Self-calibration pass (before writing the file)

Re-read every **Priority 1** finding adversarially and try to _refute_ it, as a defensive author would. Is it backed by `ev-built`/`ev-test`/`ev-diff`, or only `ev-read`? Could the pattern be intentional? Does the code actually reach the branch you worry about?

**Match the refutation to the claim's _type_:**

- **Correctness (`BUG-`/`TEST-`/`REG-`)** → refuted by a **green toolchain**. If build/typecheck/test passes, the predicted break does not happen → downgrade or withdraw.
- **Half-fixes (Lens G item 2)** → refuted only by showing the untouched twin does not reach the old behaviour, or that the twins are meant to differ. The suite tests the changed side, so a green run says nothing about the other.
- **Gate inputs (Lens C item 12)** → refuted only by producer or contract evidence that the deciding input proves the gate's event. A green toolchain cannot speak to what an API sends.
- **Naming (`NAME-`)** → refuted only by showing the readers agree, or that the cited bug path does not happen.
- **Architecture / standards / dead code (`ARCH-`/`STD-`/`DEAD-`)** → **not** refuted by a green toolchain. These are counterfactuals ("breaks the moment someone renames X") and judgments. "It compiles today" is the _premise_ of a fragility finding, not its refutation. Valid refutations: **the design is sound** (argue why) or **the pattern is intentional/documented** (cite the issue, PR description, or an ADR). Refuting an `ARCH-` with "the typecheck passed" is a category error. Keep it.

Beware the compounding trap: an architecture smell **mis-filed as a compile prediction** ("this looks like a type error") hands calibration a test it will always pass, and the real design finding gets binned. File each finding as what it actually _is_.

**For every `DEAD-` finding, try to find one live consumer.** Re-grep each Lens E surface as if proving the code _is_ used. One hit withdraws the finding (or moves it to Checked & cleared if deliberate public surface).

- Survives → keep it.
- Real but **over-stated** → downgrade and move to **Recalibrated / withdrawn** with its original ID, stating what the first pass claimed and what re-checking showed.
- **Wrong** → withdraw into the same section. Showing the correction is a trust signal.

Never escalate a theoretical hypothesis to a confirmed bug. That rule governs correctness claims; an `ARCH-`/`STD-`/`DEAD-` finding is `ev-read` by nature and keeps its earned tier.

**Prune the nit lane too.** A wall of P3s buries the real findings. (a) **Merge** near-duplicates — the same style issue across files becomes _one_ finding with a file list. (b) **Cut** low-value nits when the count is disproportionate: if P3s outnumber P1+P2 combined, or exceed about 8 on a PR under 1000 lines, keep only the ones that matter and roll the rest into one "minor polish" line.

## Step 5 — Determine the overall verdict

| Verdict | Alert          | When                                                            |
| ------- | -------------- | --------------------------------------------------------------- |
| SHIP IT | `> [!TIP]`     | Good to go, at most minor style nits                            |
| DISCUSS | `> [!NOTE]`    | Solid direction but real concerns worth discussing before merge |
| RETHINK | `> [!CAUTION]` | Fundamental issue that should be addressed                      |

**An unverified toolchain caps the verdict at DISCUSS.** SHIP IT requires that Lens 0 actually ran (build + affected tests + test typecheck where applicable, on _this_ HEAD, all green). If the toolchain could not run, state plainly in `{{VERDICT_BODY}}` and `{{METHOD_NOTE}}` that CI health was **not** verified locally.

## Step 6 — Write the Markdown file

Plain Markdown — **no raw HTML** (inline styles are stripped by GitHub, and Markdown inside an HTML block does not render). The verdict and risk note use alert blocks (`> [!TIP]`, `> [!WARNING]`), which GitHub and Obsidian both render as callouts; badges are an emoji plus a word.

### File skeleton

```markdown
# PR-{{PR_NUMBER}} · {{PR_TITLE}}

**Author:** {{AUTHOR}} · **Branch:** `{{BRANCH}}` · [PR →]({{PR_URL}}) · {{DATE}}

{{VERDICT_BOX}}

**Summary:** {{PR_SUMMARY}}

**Method:** {{METHOD_NOTE}}

**Lenses:** {{LENSES_LIST}}

---

## Priority 1 — Block / Discuss (N)

{{P1_FINDINGS}}

## Priority 2 — Concern (N)

{{P2_FINDINGS}}

## Priority 3 — Style / Nit (N)

{{P3_FINDINGS}}

## Product evolution — flag for QA

{{PROD_FINDINGS}}

## Design questions — not counted, no action required

{{LAYER_MAP}}

{{DESIGN_QUESTIONS}}

## Checked & cleared

| ✓                    | Detail                                                      |
| -------------------- | ----------------------------------------------------------- |
| ✓ No lint relaxation | lint config diff is comment-only; boundary rules unchanged  |
| ✓ No dangling refs   | grep confirms no leftover references to the deleted service |

## Recalibrated / withdrawn

{{RECALIBRATED_FINDINGS}}

{{RISK_NOTE}}

## Recommended path to merge

1. **Fix BUG-1 + REG-1.** Wire the status input; add a regression test.
2. **Add TEST-1.** Cover the two new services before merge.

## What's working well

- **Short label.** One specific sentence about why this is good.
```

### Verdict box

One alert block, the type from Step 5:

```markdown
> [!NOTE]
> **⚡ DISCUSS** — 2–3 sentence summary of the overall picture.

> [!TIP]
> **🚢 SHIP IT** — 2–3 sentence summary.

> [!CAUTION]
> **⛔ RETHINK** — 2–3 sentence summary.
```

### Finding

Every finding opens with a one-sentence TL;DR a reader understands without knowing the code. Apply this to recalibrated findings too.

````markdown
### 🔴 BLOCK · BUG-1 — Concise title

> TL;DR — One plain-English sentence: what's wrong and why it matters, no code, no jargon.

**Location:** `path/to/file.ts` — relevant symbol or line

What the issue is. Be specific — quote the actual code or pattern.

Why it matters. The concrete consequence if not addressed.

If a behavioural regression, contrast it: on `main` X; on this branch Y.

```ts
// offending snippet or before/after
```

**Evidence:** diffed vs base · test-run  
**Lens:** Conventions
````

Badges by priority: P1 `🔴 BLOCK` or `🟠 DISCUSS` · P2 `🟡 CONCERN` · P3 `⚪ STYLE`.

Evidence labels: `read` · `built` · `test-run` · `test typecheck` · `consumer grep` · `diffed vs base`

### Recalibrated / withdrawn finding

```markdown
### ~~ARCH-3 · Original title~~ → downgraded to P3

What the first pass claimed, what re-checking showed, and why the severity changed.
```

### Layer map and design questions (when Lens C drew a map)

Show only the pieces the PR adds, changes or depends on. Label a questioned edge with its question number.

```mermaid
flowchart BT
  classDef unchanged fill:#eee,stroke:#999,color:#111
  classDef changed fill:#fff4c2,stroke:#c9a400,color:#111
  classDef new fill:#dbe8ff,stroke:#3a6fd8,color:#111
  data["5 · ExampleApiClient"]:::unchanged --> domain["4 · ExampleFacade"]:::new
  domain --> glue["2 · ExampleContainer"]:::new
  glue -->|props| card["3 · ExampleCard"]:::new
  glue -.->|"Q1: navigates"| router["Router"]:::unchanged
```

```markdown
**Q1 · The container navigates.** `example-container.ts:42` calls `router.navigate`. When a second app adopts this card, it needs a different route, and the shared package cannot know it. Would an output that each host handles be simpler?
```

Questions take a plain `Q1`–`Q3` number, not a finding ID.

### Flow diagram (optional — regression only)

```markdown
| ✅ `main` — invalid state is caught         | ❌ this PR — invalid state leaks through              |
| ------------------------------------------- | ----------------------------------------------------- |
| Form computes status → submit stays disabled | Parent never passes status → submit enabled too early |
```

### Risk note (only when a finding touches money, auth, personal data, or legal/regulatory questions)

```markdown
> [!WARNING]
> **⚖️ Risk note** — BUG-1, SEC-1 touch [payments / permissions / personal data]. These need sign-off from someone with authority over that area before release. No legal or compliance determination is made here.
```

### Lenses list

Comma-separated plain text — list every lens actually applied:

```
Build & CI health · Conventions · Reactivity & state · Architecture · Behaviour preservation · Dead code · Security & high-risk logic · Reuse & placement · Naming honesty
```

Omit a lens that did not apply (e.g. Reactivity & state on a backend-only diff). Lens F's security checks run on every PR, so keep it unless the diff has no code at all.

## Step 7 — Save the file

Write to `<ROOT>/PR-<NUMBER>-Review.md`, where `<ROOT>` is `./reviews` in the repo root unless the user named another folder (Step 2). Give the user the absolute path, and the worktree path if one was created.

### Re-review on later rounds (don't blind-overwrite)

When a `PR-<NUMBER>-Review.md` already exists, **read it first** and treat it as state:

- **Re-verify each prior finding against the _current_ HEAD before carrying its status.** "✓ FIXED" asserts the defect is gone now — it needs the same evidence bar as asserting it exists.
- **Keep IDs stable** (Step 4): persisting findings keep their number; fixed ones are marked resolved, not deleted; new ones take the next free number.
- **Re-run Lens 0 on the current HEAD.** State in the method note that this is round N and what changed since round N−1.

---

## Writing quality bar

- **Specific over vague** — cite the exact file, line excerpt, or symbol. Never "the service" or "the component".
- **Why > what** — the code shows what; findings explain the consequence.
- **Verify, don't assert** — build/test/diff-vs-base before claiming, and tag how you confirmed it (Step 3.5). An unverified claim is a P2 hypothesis, not a P1 fact.
- **A green build/test is not a green typecheck** — in typed languages whose test runner strips types, typecheck the test files before calling the suite healthy. This is the most common class of issue that slips through review.
- **A green test run is not a clean one** — read the full output. A test that passes while logging framework errors is usually inert. See Lens 0.
- **Run every affected project, not only the one the PR is "about"** — an app's test target never runs a touched library's tests. See Lens 0.
- **A passing suite is not audited coverage** — enumerate the branches a rewrite adds and confirm a test hits each.
- **Green toolchain ≠ refuted architecture finding** — see Self-calibration.
- **Couldn't-run ≠ passed** — no `ev-built`/`ev-test`/`ev-typecheck`, and cap the verdict at DISCUSS.
- **A false positive has a cost too** — over-flagging trains the author to ignore the review. When in doubt on a nit, cut it or bundle it.
- **High-risk surfaces get a lens, not just a note** — on money, auth, personal data or irreversible actions, actively hunt defects (Lens F). Flag for sign-off; never rule.
- **Dead code is an absence claim — prove it** — grep _every_ reachability surface and record it via `ev-grep`. One live consumer withdraws the finding.
- **A duplicate claim cites the original** — `file:line` of the existing implementation. Search helpers by concept, wire types by exact name.
- **Plain English first** — for a non-obvious finding, one sentence for a non-expert before the evidence.
- **Frame regressions against the base** — "worked before, broken now" beats "this looks wrong".
- **Calibrate before publishing** — re-check every P1; show corrections rather than hiding them.
- **Proportional** — a one-line change gets a short finding; a new module gets the full treatment.
- **No false positives** — a clean review is as valuable as a flagged one.
- **Code snippets for non-obvious fixes** — a before/after block when the fix is not obvious.
- **Merge cross-lens duplicates** — one finding, every lens on its **Lens:** line.
- **Don't flag legacy patterns in legacy files** — extending a file in its existing style is correct.
- **Use the repo's rules, not another project's** — cite conventions found in Step 1.5; where none exist, say the finding rests on general practice.

## This stack's own lenses

Applied on top of the lenses above, because these are the failures that have actually reached review on this stack. Skip an item only when the diff cannot touch it.

1. **Tenant scoping is a permission check, not a filter** — every Convex query and mutation must derive the tenant from the caller's membership server-side. A tenant id accepted from the browser is a cross-tenant read waiting to happen, even when the client sends the right one today. Flag any function that reads a row before establishing which tenant the caller belongs to.
2. **The two axes are separate** — a role says *what* someone may do; the tenant says *whose rows* they may touch. A check that establishes one and infers the other is a finding.
3. **Reactive reads inside conditionals** — the same trap as Lens B, but in Convex subscriptions: a `useQuery`/memo argument that changes identity each render resubscribes on every render, and one behind an early return stops tracking.
4. **`@kinzey/stack` is linked, not installed** — the package ships TypeScript source, so it needs `optimizeDeps.exclude` and a `server.fs.allow` entry in the app's Vite config. A diff that adds an import from it without those is broken on a fresh checkout.
5. **"It compiles" is not evidence** — UI and interaction changes must be checked with `pnpm verify` (real browser, real screens) and `pnpm check` (typecheck, design rules, builds). Claiming a UI change works without either is an unverified claim. See `docs/technical/feature-map.md` in the app.
6. **Design tokens, not colours** — an appearance change that introduces a raw hex value or a class from the cleared Tailwind palette has no effect and no error, so `pnpm check:design` will flag it while the build stays green.
