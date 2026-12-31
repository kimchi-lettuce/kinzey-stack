# Stack decisions

Dated decisions about the shared stack. Newest first. Same format as the app logs.

## 2027-01-01 — Type checking runs on `bun check`; the rest of the toolchain stays Node + pnpm

- **Decision:** `pnpm typecheck` in both apps runs `bun check --no-script` once per tsconfig project (Life Portal: root + `convex`; ChristOnline: `convex`, `actions`, `api`, `apps/app`). Bun 1.5.0 is recorded in `stack.json` under `tooling`. TypeScript 6 stays in `build` and still does every emit: the stack's `tsc6 -p tsconfig.build.json` and each app's `vite build && tsc` are unchanged.
- **Why:** typecheck is the slowest step in both repos, locally and in CI (Life Portal 14.2s local / 21s CI; ChristOnline 7.3s / 18s). `bun check` is Bun's own Rust type checker (a port of the tsgo checker, not Microsoft's Go binary), in-process and multi-core: 0.7s and 0.8s for the same projects. Seeded type-error probes in both apps and both tsconfigs produced output identical to `tsc6` — same error codes, lines and columns. Bun 1.5.0 shipped 2026-12-18.
- **Why not switch the rest to Bun:** nothing else gains. Tests run in 0.5s on vitest 5.1.2 (pinned as the runner), Vite 8 is already native, and both repos depend on pnpm-only configuration (`peerDependencyRules.allowedVersions["@tanstack/charts>solid-js"]`, `allowBuilds`, `overrides`) that Bun does not read. `convex dev`, better-auth and the verify scripts stay on Node, where they are tested.
- **Consequence — `--no-script`:** `bun check` runs a package's `check` script when one exists. ChristOnline's `check` is the whole `typecheck && test && design && tokens && build` pipeline, so the flag is part of the contract; never call it bare.
- **Consequence — no emit:** `bun check` only reports. The stack's `dist/` build (`tsc6 -p tsconfig.build.json`) and the apps' builds (`vite build && tsc --noEmit`) keep TypeScript 6, so a Vercel deploy needs no Bun. Only `pnpm typecheck` and CI do.
- **Consequence — install:** Bun 1.5.0 is a dev-machine requirement and one `oven-sh/setup-bun@v2` step (pinned to 1.5.0) in each app's `ci.yml`. CI typecheck drops from 21s to about 1s (Life Portal) and 18s to about 2s (ChristOnline); the setup step costs 2–4s.
- **Consequence — two checkers:** `bun check` reports TypeScript 7.1 semantics while builds still type-check through TS 6, so a construct TS 6 accepts and TS 7 rejects fails `typecheck` first. That earlier signal is wanted; if the two ever disagree on real code, `tsc6` is the build truth and this entry is reopened.
- **Revisit trigger:** `bun check` accepts code `tsc6` rejects or reports an error on code that builds, or a Bun 1.5.x regression touches the checker. Then move that app's `typecheck` back to `tsc6` and record why here.

## 2026-12-29 — The viewport shell frame and pull-to-refresh are stack mechanisms

- **Decision:** `@kinzey/stack/shell` exports `AppFrame` and `PullToRefresh`. `AppFrame` owns the signed-in viewport structure: one `100dvh` flex column with a safe-area-aware `<header>` (`env(safe-area-inset-top)`), one scrollable `<main data-scroll-root>`, and an optional bottom bar whose wrapper carries `max(2.25rem, calc(env(safe-area-inset-bottom) + 1.25rem))` in normal flow — never `position: fixed`. `PullToRefresh` hangs off that same scroll root and renders its indicator sticky inside it, so it is independent of header height; app colours/borders come through class props (`indicatorClass`, `headerClass`, `tabbarClass`, `class`). Apps opt into refresh with `onRefresh` and remount their route subtree (or reload when a newer build is waiting).
- **Why:** both apps had the same two mobile-shell bugs independently: a `fixed` bottom bar that iOS standalone PWAs misplace and labels in the home-indicator area, and a pull-to-refresh gesture whose scroll-root lookup and safe-area offset were hand-coded in one app. The structure is identical (one scroll root, in-flow bars, platform insets) while the styling and navigation are product-owned; keeping it beside the app guarantees the next app repeats neither bug. Pull-to-refresh is a real mobile expectation, and the shared implementation ignores product-specific panels via `ignoreSelector` instead of hardcoding an app's chat id.
- **Consequence:** `src/shell.tsx` uses inline structural styles for the frame (no Tailwind class names are relied on inside the package); app classes only decorate (`bg-page`, `border-edge`, `lg:hidden`, indicator bubble). ChristOnline adopts the frame + pull-to-refresh (with a keyed route remount); Life Portal replaces its local `PullToRefresh.tsx` and `_authed.tsx` layout with `AppFrame`, and marks its chat sheet `data-pull-to-refresh-ignore`.
- **Considered and rejected:** copying the fix into ChristOnline only (the second copy is what the stack exists to remove); putting colour tokens or a full nav/tab-bar component in the stack (brand and navigation stay product-owned); a `fixed` tab bar with padding (keeps the iOS PWA misplacement bug); portal/fixed refresh indicator with a hardcoded header height (breaks when a header changes).
- **Released:** `v0.5.0` (minor: new subpath export; no existing API changed); `v0.5.1`/`v0.5.2` lift the tab bar above the home indicator with a 2.25rem floor and an extra 1.25rem on top of the safe-area inset (env is 0 in some iOS viewports, so the floor carries the breathing room).

**The rule for what belongs here:** if a decision would change how any *other* app on this stack builds, it is a stack decision. Product decisions stay in their own repo and link here.

## 2026-12-28 — Appearance is a stack mechanism; reading a raw palette colour fails CI

- **Decision:** The light/dark/system mechanism ships as `@kinzey/stack/theme` (`createTheme`: mode resolution, `prefers-color-scheme` listener, `data-theme` + `color-scheme`, meta chrome, local first paint, `follow()` for a server-stored value). The token contract's raw-palette rule is enforced by `kinzey-check-tokens` from this package, run in each app's CI. `TOKENS.md` now requires light **and** dark values for every token. Token **values** still stay per product (unchanged 2026-12-10 decision).
- **Why:** Life Portal shipped dark-only and then added light mode; ~900 raw `white` / `sky-*` / `oklch` utilities across 30 files had to be converted by script and reviewed, because components read `text-white` / `bg-sky-500` instead of the contract's names. The contract existed as prose and nothing failed when a screen ignored it. The appearance *plumbing* is identical in every app and easy to get subtly wrong (the UI SDK's `light-dark()` tokens follow `color-scheme`, not `data-theme`); the values are not shared.
- **Consequence:** an app keeps its own token file (`--<app>-*`, light + dark values), its own per-user preference row (`platform_preferences` shape: userId, closed-union theme, updatedAt) and its account-menu UI; it imports `createTheme`, calls `theme.follow(() => prefs.data()?.theme)` in the shell, and adds `pnpm check:tokens` to CI. Deliberate raw values (brand marks, modal scrims) are marked `tokens-allow: <reason>` on the line or the line above.
- **First adopter:** Life Portal (2026-12-28) — tokens landed; adopts the shared module and the CI guard on its next stack tag bump. ChristOnline does the same when it adds an appearance switch.
- **Revisit trigger:** a third app needs more than light/dark/system (e.g. high contrast), or the guard's false positives become noisy enough that `tokens-allow` stops meaning "deliberate".

## 2026-12-27 — Deploys are ordered backend-first and gated by tests; the CI workflow stays per app

- **Decision:** A push to `main` deploys. Convex schema/functions deploy **before** the SPA that calls them, and `pnpm test` + `pnpm typecheck` gate it. The default wiring is Vercel's git build running `npx convex deploy --cmd 'pnpm build'` with a Production-only `CONVEX_DEPLOY_KEY`, plus a small `.github/workflows/ci.yml` for the tests. The recipe and snippets live in `CI.md`.
- **Why ordered:** previously Vercel auto-deployed the SPA on push while Convex was deployed by hand. A push that touched schema or functions shipped a frontend calling endpoints that were not live yet — exactly the failure mode a feature merge creates.
- **Why the workflow is per app, not in this package:** the secrets, ids and `VITE_*` env are app-specific; this repo is private, so GitHub cannot call a reusable workflow from it; and a shared workflow would make every app's CI change wait on a stack tag bump. The shared part is the rule and the template (`CI.md`).
- **Consequence:** every new app on the stack adopts `CI.md`: production deploy key in Vercel Production only (never Preview — a preview build would push to prod Convex), `buildCommand` set to `convex deploy --cmd 'pnpm build'`, tests workflow in the app. A repo-local `scripts/deploy.mjs` prebuilt deploy is a manual escape hatch and must run `npx convex deploy` first.
- **Known limit:** Vercel CLI cannot mint a token from an OAuth session (`classic_token_required`); a fully in-house Actions pipeline needs a dashboard-created Vercel token. Until then the Vercel git build is the deploy path and Actions runs the tests.
- **First adopter:** Life Portal (2026-12-27). ChristOnline follows the same recipe when it next changes deploy config.

## 2026-12-25 — Convex table names are flat, domain-prefixed, and renamed only by staged migration

- **Decision:** New Convex tables carry their owning domain's prefix (`finance_*`, `chat_*`, `property_*`, `platform_*`), and each domain README records a table map. Existing unprefixed tables are treated as legacy until a deliberate migration; no ad-hoc renames. A rename means add new tables alongside old, export/import into the new names (preserving IDs/creation times), switch code, verify dev then prod, and drop old tables in a later deploy.
- **Why:** Convex has no table folders or namespaces — tables are one flat alphabetical list, and components are the only separate namespace. Table names are global API and navigation context for code, generated bindings and agents; inconsistent bare names invite wrong-table writes and misleading assumptions. There is no in-place rename, so treating one as cosmetic hides a live-data cutover.
- **Consequence:** Dashboard tidiness alone is not a reason to rename. New tables pay the prefix tax; a future rename needs its own migration plan and verification. Document the current table map in the app/domain README so readers do not have to grep.
- **Where recorded:** `CONVEX-BACKEND.md` → “Table naming and renames”; Life Portal's schema/domain docs carry the current legacy map.

## 2026-12-25 — Agent chat uses Convex Agent; UI is an app-owned Solid shell

- **Decision:** Persistent agent chats use `@convex-dev/agent` (`0.7.14`, with `ai` 7.1.20 and `convex` ≥1.48) registered per app in `convex/convex.config.ts`. Threads, messages, streaming deltas and tool calls live in the component; auth, thread ownership, prompts, tools and rate limits stay in each app's domain code. The chat shell is app-owned Solid + `@ui-sdk/solid` primitives, following the shadcn.io **UI SDK base** patterns (`Trace`, `Confirmation`, `Message`, `Prompt Input`) and not a React chat runtime.
- **Why:** the agent runtime is the fiddly part (durable threads, tool loops, streaming deltas, retries); Convex Agent owns it without adding a second backend. The React chat kits (assistant-ui Solid is `0.0.1`/incomplete, AI SDK Solid deprecated, Kitn pre-alpha) would fight the UI SDK stack decision. A thin Solid shell using the same `@kinzey/stack/convex-client` query hook is smaller than adapting a foreign styling/runtime.
- **Generative UI contract:** model tools may only **propose** structured blocks (e.g. `present_ledger_update` → rows validated by app code); the app renders whitelisted components and a confirm mutation is the only write path. Approval/confirmation blocks use the same rule. No model-authored HTML/JS and no model writes without a user-confirmed mutation.
- **Where applied now:** Life Portal finance chat (streaming trace auto-collapse, editable ledger table, confirm + idempotency, per-user threads, bounded 20-message context). ChristOnline adopts the same runtime decision and UI SDK patterns when its chat lands; its tools and permissions stay app-specific.
- **Cost of drift:** `convex` is now 1.52.0 in Life Portal. ChristOnline should bump to the same version before adopting Agent in the same sitting; do not copy the chat shell into ChristOnline until it has a real chat use case.
- **Revisit trigger:** assistant-ui ships a stable Solid 2 package that uses UI SDK, or another app needs a shared chat shell; then extract the shell to the stack (not before).

## 2026-12-24 — Design standards are stack-level and measurable

- **Decision:** `DESIGN.md` holds project-agnostic design principles and a minimal set of measurable standards (D1–D12: contrast, type scale, spacing scale, radius, targets, status labels, numbers, motion, focus, states, measure, agent bridge), each with a target and a check. Brand, palette and layout stay per product.
- **Why:** both apps hand-rolled UI and drifted in small ways (inconsistent radii, colour-only status, unformatted numbers, missing states). "Make it prettier" is not reviewable; "≤ 4 type sizes per screen" and "status is colour + label" are. A short list of checkable rules is cheaper than a design system.
- **Consequence:** UI review includes the DESIGN.md checklist. New standards are added there first with a target and check, then adopted per app. A preference that cannot be checked in ~10 seconds is not a standard yet.
- **Revisit trigger:** a rule that is ignored twice, or a rule that needs automation (a test or verify flow) to hold.

## 2026-12-24 — Tables stay plain HTML; TanStack Table is a candidate

- **Decision:** tables are hand-written `<table>` + `<For>`. `@tanstack/solid-table` 9.3.7 is parked in `stack.json` `candidates`; no app installs it and the stack ships no adapter for it.
- **Why not 9.3.7:** its `solid-js` peer is `>=1.3`, an open range that **accepts** Solid 2.0.5 silently, so `pnpm install` succeeds with no warning and the app fails at build or run time — the v9 Solid adapter uses APIs Solid 2 removed (`solid-js/store`, `createComputed`, `mergeProps`/`splitProps`, `onMount`, `batch`). That is a worse failure mode than Charts had, where the `^1.8` peer at least refused.
- **Why the range still lies:** TanStack/table#6643 (2026-10-28) caps the peer at `^1` so an install warns instead of pairing a Solid 1 adapter with Solid 2. It is still unmerged, so the open range is what ships.
- **Why no local wrapper, unlike charts:** a chart adapter is thin glue over a framework-neutral host (`mountChart`); a table adapter *is* the reactivity layer — table-core's state atoms and memoized row models wired to Solid signals and memos. There is nothing framework-neutral to mount. Solid 2 support is open PR TanStack/table#6648 (ryansolid, 2026-11-03, a new major v10: +2381/−1766 across 218 files), so a hand-written bridge would be roughly 600 lines of adapter to throw away when v10 lands.
- **What we actually have:** two hand-written tables in Life Portal — the month ledger (search + category filter) and a trip breakdown — with no sorting, pagination, virtualization or column resizing. Plain `<table>` carries them, and ChristOnline has none yet.
- **Context:** `@tanstack/solid-router` 2.0.0-rc.12 is the only TanStack Solid package on the stack with a Solid 2 build; the query and table adapters are still on their Solid 1 majors.
- **Revisit trigger:** TanStack/table#6648 merges and v10 is released with a Solid 2 peer. Then move the candidate pin to the v10 version, adopt it in the same commit in both apps, and delete whatever hand-rolled table logic it replaces.

## 2026-12-24 — Charts use TanStack Charts through a local Solid 2 adapter

- **Decision:** charts use `@tanstack/charts` 1.6.1, imported through `@kinzey/stack/chart` (`src/chart.tsx`). That component is a Solid 2 binding over the framework-neutral DOM host `mountChart`; the published Solid adapter is not used. The package is in `stack.json` under `ui`.
- **Why not the official adapter:** `@tanstack/charts` and `@tanstack/solid-charts` both peer on `solid-js ^1.8`, which the stack's Solid 2.0.5 does not satisfy. Solid 2 support is still an open PR (TanStack/charts#246, opened by ryansolid on 2026-10-30, reviewed by Tanner Linsley on 2026-11-19 with required fixes), and it targets `2.0.0-rc.19` plus `@solidjs/vite-plugin 3.0.0-next.52`, not the stack's stable versions.
- **Why a local wrapper is not a rewrite:** everything valuable — tooltip, focus ring, keyboard navigation, responsive measurement, animation — lives in the framework-neutral DOM host (`mountChart`), not in the Solid adapter. The adapter is only glue: mount when the element exists, `host.update()` on prop changes, `destroy()` on cleanup. Charts' own toolchain problem is release packaging and SSR, not the lifecycle.
- **Why the upstream PR is hard and this is not:** the review findings on #246 are a prerender callback that reads a signal (leaving the host attached to a detached SVG), a stale read on a saved tooltip-dismiss handler, and a production build whose hydration default differs from the test build. The stack is a browser-only SPA (see the 2026-11-07 entry), so there is no server markup to claim and the wrapper skips prerender entirely; it also does not port `renderTooltipBody`, which is where the stale-dismiss bug lives.
- **Consequence — peer range:** `@tanstack/charts` declares `solid-js ^1.8` because one package carries all fourteen framework adapters, but the stack imports only the engine and host. The stack (in `pnpm-workspace.yaml`) and every app that installs the package carry `peerDependencyRules.allowedVersions["@tanstack/charts>solid-js"] = "2"`. Without it pnpm prints an unmet-peer warning that names no real failure.
- **Consequence — subpath only:** `Chart` is exported from `./chart`, not from the package root (`src/index.ts` stays Solid + Convex). `@tanstack/charts` is an optional peer, so an app that never imports `./chart` never installs it.
- **What the wrapper deliberately does not do:** custom tooltip bodies (`renderTooltipBody` needs a Solid portal and the #246 fix), and SSR/prerender markup. Adding custom tooltip bodies means porting the portal and keeping the latest dismiss handler alive.
- **Where applied now:** the wrapper ships in this package. Life Portal is the first adopter and owns the first `verify` flow — render a chart, change its data, open and dismiss the tooltip. No app installs `@tanstack/charts` until Life Portal's pin is bumped to the tag that contains this.
- **Revisit trigger:** TanStack/charts#246 merges and a release peers on `solid-js >=2`. Then delete `src/chart.tsx`, point `./chart` at the official adapter, and drop the peer rule from both the stack and the apps.

## 2026-12-24 — UI primitives are Vercel UI SDK, consumed through shadcn.io Solid

- **Decision:** Both apps use `@ui-sdk/solid` + `@ui-sdk/core` (`0.1.0-beta.26`) as the primitive layer for interactive UI, styled with Tailwind. When a styled starting point is wanted, copy it from the **shadcn.io Solid registry using the `ui-sdk` base**. `@kobalte/core` is not adopted.
- **Why UI SDK:** it is the only Solid 2 primitive library whose components expose themselves to agents — `createAgent` gives `snapshot`, `query` and `act` against live component state, and `registerTools` publishes the same tools over WebMCP. Agents read a labelled field and call its action instead of scraping the DOM or simulating clicks. It requires Solid 2 (`solid-js` and `@solidjs/web` >= 2.0.0, < 3), which the stack is on.
- **Why shadcn.io on the `ui-sdk` base and not its default:** shadcn.io Solid defaults to Ark UI; `ui-sdk` is its second base. The `ui-sdk` base gives styled Tailwind components that already ride the agent bridge, which is what we want. Ark UI has no agent hooks and its Solid 2 support only merged on 2026-12-14/15 — too fresh to be the default. Components are copied into each app (no runtime package to keep updated); styling stays per-product in each app's own tokens.
- **Why not Kobalte:** accessible, stable on Solid 2, but it has no `createAgent` or WebMCP. Wrapping every primitive ourselves is exactly the work this avoids. Stays a candidate for apps that do not want agent control.
- **Consequence for build config:** `optimizeDeps.exclude` must include `@ui-sdk/core` alongside `@kinzey/stack`. The UI SDK docs are explicit: a core entry the app imports (e.g. `@ui-sdk/core/tabs`) bundled separately from the copy `@ui-sdk/solid` loads makes the components throw in development.
- **Consequence for styling:** import `@ui-sdk/core/layer.css` before Tailwind and `@ui-sdk/core/web.css` in `layer(components)` after it. Parts carry `data-slot` and state attributes (`data-disabled`, `data-highlighted`, `data-pressed`); style with Tailwind utilities on those rather than generated IDs.
- **Agent bridge per app:** create one `createAgent()` at startup before the app renders and expose it as `window.agent` (`src/library/agent.ts` in Life Portal). `registerTools(agent, { allow })` publishes snapshot/query/act over WebMCP where the browser supports `document.modelContext`. The `allow` callback is where a human-confirm policy goes.
- **Where applied now:** Life Portal — the finance entry form and draft controls (`Button`, `Input`, `Select`) and the agent bridge. ChristOnline adopts the packages and bridge when it next builds interactive components; existing hand-rolled controls are not rewritten just to switch libraries.
- **Revisit trigger:** UI SDK leaves beta with a breaking shape change, or the shadcn.io registry becomes a gate that blocks copying components without a paid token.

## 2026-12-12 — Consumed as a git dependency; only the Node-loaded entry is compiled

- **Decision:** apps depend on `github:kimchi-lettuce/kinzey-stack#vX.Y.Z`, pinned to a tag. `exports` keeps TypeScript for every entry a bundler compiles, and ships **compiled JavaScript only for `./vite`**, in `dist/`. `dist/` is committed, because a git install gets no build step of its own; `preversion` builds it so a tag cannot be cut stale.
- **Why this and not the other two options:** vendoring is the copy this package exists to prevent. A registry is correct long term but needs a scope decision. The git dependency keeps one source of truth and restores push-to-deploy, at the cost of a push+tag per stack change.
- **The constraint that decides the shape:** an app's `vite.config.ts` is evaluated by Node, not by Vite, so `@kinzey/stack/vite` must be plain JavaScript. That was the whole Vercel failure: `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`. Every other entry is read by Vite, which transforms it.
- **Why the components cannot be pre-compiled:** Solid 2's JSX is produced by `@solidjs/vite-plugin`, and `@solidjs/web/jsx-runtime` is **types-only** — its runtime maps to `@solidjs/web`'s `web.js`, which exports no `jsx`. So `tsc` cannot emit the automatic runtime for Solid 2 (it compiles to an import that does not exist). Shipping `.tsx` source and letting the consumer's Vite compile it is the only option, and it is what the existing `optimizeDeps.exclude` was already protecting.
- **No `.d.ts`:** Better Auth's inferred client type mentions a private zod helper (`$strip`), which cannot be named in a declaration file (`TS2883`), and annotating around it means shadowing a generic that is not ours. `types` therefore points at the TypeScript source, which consumers typecheck anyway.
- **Consequence:** a stack change reaches an app's deploy only after a push and a version bump. Live editing still works locally through `link:`.
- **Revisit trigger:** a third app, or a second person — then publish to a registry and let `pnpm` resolve versions normally.

## 2026-12-12 — The test runner is part of the contract, at one version

- **Decision:** every app on the stack runs `vitest` 5.1.2, recorded in `stack.json` under `tooling`. An app does not choose its own test-runner major.
- **Why:** ChristOnline and Life Portal had already drifted to vitest 4 and vitest 5 on the same stack — the exact divergence `stack.json` exists to prevent, found by the second app rather than by a rule. A test runner is infrastructure, not a product decision: the same test should behave the same way in both apps.
- **Why 5 and not 4:** vitest 5 peers on `vite ^6 || ^7 || ^8`, and the stack is on vite 8. Upgrading costs no second Vite, which was the only objection.
- **Consequence:** an app's `test` script is its own, but the runner under it is shared. If a future major is needed, it moves here first and both apps follow, even when only one needs it.

## 2026-12-12 — Passkeys need the locally-installed auth component, not the published one

- **Decision:** an app that wants passkeys owns the Better Auth component schema (Local Install: `defineComponent("betterAuth")` plus a generated `schema.ts` in `convex/betterAuth/`) rather than importing the published component. Until that is done, `passkey()` must not be registered at all.
- **Why:** the published `@convex-dev/better-auth` 0.13.1 component schema has seven tables — user, session, account, verification, twoFactor, jwks, rateLimit — and no `passkey`. Registering the plugin therefore adds endpoints and API methods that all try to write a row that cannot exist. The observable result is a 500 with an empty body on `GET /api/auth/passkey/generate-register-options`, which is indistinguishable from a configuration error.
- **Why it hides:** typecheck passes, the plugin appears in `options.plugins`, the API methods exist, the build passes, and any suite that does not call a passkey endpoint is green. Both apps were green with a broken surface.
- **Consequence:** a registered-but-unwritable plugin is worse than no plugin, so ChristOnline removed `passkey()` and kept the package installed; Life Portal completed the Local Install migration and has a working challenge. The two apps are deliberately in different states until ChristOnline migrates.
- **Consequence for verification:** "the plugin is registered" is not evidence. A passkey change is verified by `generate-register-options` returning a real challenge, not by a green suite.
- **Revisit trigger:** ChristOnline's passkey UI slice, which is when the Local Install migration lands there.

## 2026-12-12 — Auth moves to better-auth 1.7 + passkeys, and the client gains a factory

- **Decision:** `better-auth` 1.6.35 → 1.7.30 and `@convex-dev/better-auth` 0.12.5 → 0.13.1 move together, and `@better-auth/passkey` 1.7.30 is added. `src/auth-client.ts` gains `createAppAuthClient(extraPlugins)`; `authClient` stays the default export with the same behaviour.
- **Why the pair moves together:** passkeys are not a flag. 1.6 has no passkey plugin, `@better-auth/passkey` peers on `better-auth ^1.7.30`, and the adapter is the constraint — 0.12.5 peers `>=1.6.11 <1.7.0` while 0.13.1 peers `>=1.7.25 <1.8.0`. Moving either alone produces a peer conflict or a runtime failure that names neither package.
- **Why a factory instead of a plugin array:** Better Auth fixes its plugin set at construction, so an app cannot add `passkeyClient()` to the shared instance. The alternative was each app copying the `baseURL` and both Convex plugins — the exact drift this package exists to prevent. Four lines here replace that copy in every app that wants passkeys.
- **What an app still owns:** the relying party (`rpID` must be the bare hostname of `SITE_URL`, and the origin must be a secure context except on `localhost`) and whether to ship a passkey UI at all. Derive `rpID` from `SITE_URL`; a hardcoded `localhost` works until the day it is deployed.
- **Consequence:** an app that adopts the upgrade must change both packages in the same commit. `pnpm audit` will report the two `convex/auth.ts` files as similar but not identical, and that difference — relying party, origins, enabled providers — is the product part, not drift.
- **Not included:** Convex stays at 1.46.0. `convex-helpers@0.1.137` wants `^1.49.0`, which is a warning rather than a failure. Bumping the framework in the same commit as the auth upgrade would make any regression unattributable, and it touches both deployments. It gets its own change.
- **Revisit trigger:** anyone who needs `convex-helpers` features gated on 1.49+, or the passkey UI landing and needing a stable base.

## 2026-12-10 — The stack is consumed by relative link while both apps are developed together

- **Decision:** ChristOnline and Life Portal depend on `@kinzey/stack` as `link:../../../stack`. The repository is private at `github.com/kimchi-lettuce/kinzey-stack` and exists for versioning and backup, not yet as an installable dependency. A clone of either app needs the sibling checkout at `../stack`.
- **Why:** both apps are edited alongside this package in the same sessions. A published or git dependency turns a one-file edit into a version bump, a publish and a reinstall, which is the opposite of why this package exists. The link is what keeps "one place to change how they are built" true.
- **Consequence, stated plainly:** a fresh clone of either app fails `pnpm install` without `../stack`, and the failure does not name the cause. ChristOnline's README now makes the clone step explicit. The package ships TypeScript source, which is also why each app needs `optimizeDeps.exclude` and a `server.fs.allow` entry for this directory.
- **Before this changes:** publish to a registry, or switch to a `git+https://` dependency. A git dependency removes the `fs.allow`/`optimizeDeps` workarounds and makes a clone self-sufficient, but loses live editing across repos.
- **Revisit trigger:** a second machine, CI, or any collaborator who is not editing all three repos at once.

## 2026-12-10 — One port and one browser session per app, both derived rather than chosen

- **Decision:** Each app on this stack owns a distinct dev port, and its `SITE_URL` names that same port. `pnpm verify` takes its port from `SITE_URL` rather than a default, and runs every `agent-browser` command in a session named for the app.
- **Why:** Both values are configuration the app already depends on, and guessing either one fails in a way that names nothing. Auth is origin-bound — Better Auth compares the request origin with `SITE_URL` — so verifying on a different port than the app expects reports a bare "Failed to fetch" with no hint that the port is the problem. And `agent-browser` shares one browser per session by default, so two agents verifying two apps at once drive each other's tabs; a run was reading another app's page while believing it was verifying its own.
- **Consequence for a verifier:** a port that answers is not proof it is your app. The runner compares a per-app marker string against the served HTML and refuses with "another app is on port N" rather than verifying the wrong thing. That failure is worth its cost: silently verifying someone else's app is worse than not verifying.
- **Consequence for adding an app:** pick a port nobody else uses, put it in `SITE_URL`, and pass a `marker`. Apps that disagree about this cannot both be verified at the same time, and the first symptom is an auth failure that looks like a bug in the app.

## 2026-12-10 — Every app ships a `verify` command, or agents cannot be trusted with UI work

- **Decision:** Every app on this stack exposes `pnpm verify` with a fixed minimum surface — `doctor`, `snapshot`, `screenshot`, `console`, plus named flows for its real journeys — so any agent can start the app, drive the actual screens and read evidence back. Only the surface and the obligation are shared; the driver, the routes and the flows are per app. The browser layer is `agent-browser`, a globally installed CLI, not a dependency of any app.
- **Why:** Verification is the bottleneck that sits above parallelism. An agent that cannot see the result of its own change leaves a human as the serial verifier, so more workers buys more unreviewed diffs rather than more shipped work — naive parallelization just produces slop faster. A fixed surface also means an agent moves between apps without relearning how to look at one, and that "done" arrives with evidence attached instead of an opinion. This is the rung that unlocks many agents; the reverse order does not hold.
- **Minimum surface:** `doctor` reports the environment and names what is missing; `snapshot` returns the accessibility tree; `screenshot` saves a PNG; `console` returns errors from a fresh load; `flow <name>` asserts on a pathname or a count, not on pixels; `report` runs all of it and writes a file. Exit codes are meaningful: 0 pass, 1 failure, 2 environment problem.
- **What is deliberately not shared:** the flows, the routes, the account a flow signs in as. Those are product. A shared driver becomes one file holding two apps' journeys, and the first divergence makes it unreadable.
- **CI (updated 2026-12-27):** CI wiring is now a rule — see the 2026-12-27 entry and `CI.md`. `agent-browser` is still a global CLI on the author's machine, so `pnpm verify` gates agents, not pull requests; Playwright owns browser checks that must run in CI.
- **First adopter:** ChristOnline — `pnpm verify`, `scripts/verify.mjs`, `docs/technical/feature-map.md`, and `pnpm check:design` for the rules that are cheaper to enforce than to describe. Life Portal conforms when its next UI change needs it, not as a retro-fit rewrite.

## 2026-12-10 — Effect is kept; Confect is not adopted

- **Decision:** `effect` 4.0.1 and `@effect/platform-node` 4.0.1 stay in `stack.json` `runtime`. `@confect/core`, `@confect/server` and `@confect/cli` move to `candidates` at 10.0.0. No app installs Confect; ChristOnline's three `@confect/*` entries are removed from its `package.json` and Life Portal's were already removed. The backend standard prescribes plain `convex/server` plus `convex/values`, and Effect schemas where a service owns the shape.
- **Why:** Confect is an authoring idiom over plain Convex that no code in any of the three repos has ever imported — it was installed, pinned as canonical and never exercised. Effect is the part with the value: typed effects, services, interruption and retries. Keeping a second authoring layer above `convex/server` for CRUD-shaped work adds ceremony with no demonstrated payoff, and it makes a framework choice for every domain instead of the ones that need it.
- **Revisit trigger:** a genuinely pipeline-shaped domain — fetch, filter, score, with retries, external services and interruption. Life Portal's property hunter is the first candidate. A CRUD ledger or member-bounded CRUD is not: the ceremony costs more than the typing buys.
- **Kept, not yet exercised:** Effect has zero imports in all three repos. What is undemonstrated is not Confect compatibility; it is how Effect services are actually composed inside Convex actions under this stack. Anyone reading `runtime` should take `effect` as wanted and unproven, not as a working pattern to copy.
- **Checked and dismissed:** the claim that Confect drags React into a Solid app. In the lockfile React appears as a peer context of `convex@1.46.0(react@19.3.1)` and `better-auth(react@19.3.1)`, so it comes from Convex and Better Auth, and a `@confect+server@…_react@…` store path only reflects the peer context it inherited. Confect's own footprint is ~3.5MB, which is not a reason to remove it; the reason is that nobody has run it. `effect` at 53MB of a 387MB `node_modules` is kept because the owner wants it, and that is a cost decision, not a technical one.
- **Supersedes:** `christ-online/docs/technical/decisions.md` → “2026-10-09 — Confect-first Convex domain modules”. That entry is marked superseded in place; its app-specific parts (member-bounded reads, domain names provisional until the product language settles) stay there, because they are not stack-shaped. The `convex/domains/<domain>/` *layout* is a separate decision and survives this one: it needs no dependency, and both apps are small enough to adopt it now.

## 2026-12-10 — Kobalte for accessible primitives, not hand-rolled

- **Decision:** Accessible primitives (dialog, menu, tabs, text field, tooltip) come from `@kobalte/core` 2.1.x. We build our own components on top of it and style them from our tokens.
- **Why:** `@kobalte/core@2.1.0` is stable and peers on `solid-js ^2.0.0`, so the earlier objection — that the Solid 2 build was alpha and pinned an exact RC — no longer applies. Focus traps, menu keyboard navigation, and correct aria wiring are genuinely fiddly, and hand-rolling them buys nothing. Verified against the lockfile: Kobalte 2.1.0 resolves against `solid-js` 2.0.5.
- **Considered and rejected:** Hand-rolling on native `<dialog>` and the Popover API (no dependency, but we would own focus and keyboard behaviour forever, and it would diverge from how Macro — our design reference — is built).
- **Supersedes:** the 2026-11-07 entry "Design system is tokens and recipes, not a component library" in `christ-online/docs/technical/decisions.md`. That reasoning was correct when Kobalte was alpha; it is not correct now. The entry is marked superseded in place and the replacement there is dated and titled to match this one, so either log resolves to the other.

## 2026-12-10 — No state management library

- **Decision:** No Atom, nanostores, Jotai, or similar. State uses Solid's own primitives, with module-level state where it must outlive a component (`createRoot(() => createSignal(...))`).
- **Why:** Solid 2 put async into the reactive graph. `createMemo(() => fetchUser(id()))` is an ordinary computation; `<Loading>` replaces `Suspense`; `isPending` reports an in-flight refetch; `refresh`/`affects` force recompute after a server write; `createOptimisticStore` + `action()` handle optimistic updates. Nearly every argument for a state library is already true of the runtime.
- **Considered and rejected:** `@effect/atom-solid` (peers on `effect ^4.2.1`, so it also forces an Effect bump off `4.0.1`; its remaining advantage — registry-scoped state readable outside components — is worth three lines of `createRoot`). Revisit only if something concrete needs Effect-native state with services and interruption.

## 2026-12-10 — Apps target Solid 2.0.5 (stable, not RC)

- **Decision:** Every app on this stack runs `solid-js` / `@solidjs/web` `2.0.5`.
- **Why:** Solid 2 reached stable on 2026-11-17. Staying on an RC has no upside, and `@kobalte/core` 2.x requires `solid-js ^2.0.0` — a prerelease does not satisfy that range.
- **Considered and rejected:** Staying on `2.0.0-rc.14` until something forced a move. It would have blocked Kobalte for no benefit.

## 2026-12-10 — Separate repos sharing one package, not a monorepo

- **Decision:** Each product keeps its own repo. The shared parts move into this package, which apps depend on at a pinned version.
- **Why:** The products have different owners and release cadence — one is shared with a collaborator, the others are personal. A monorepo would sync versions automatically but couple the products. Extracting the shared surface keeps both properties that matter: independent deployment, and one place to change the stack.
- **Considered and rejected:** One monorepo (automatic version sync, but couples unrelated products); per-repo templates (drift immediately); a `stack-sync` script rewriting each `package.json` (machinery to maintain, and it makes the developer look like the author of a version bump they did not decide).
- **Open:** enforced version sync needs `pnpm` config dependencies, which must come from an npm registry. Deferred until drift actually costs time.

## 2026-12-10 — Design tokens are per product, not shared

- **Decision:** This package ships no colour or brand values. Each app owns its own tokens.
- **Why:** Tokens are brand. ChristOnline is warm paper and steel blue; Life Portal is dark. Sharing values would force them to agree on something that is not shared. What is worth aligning is the *contract* — names like `surface`, `ink`, `edge`, `control`.
- **Considered and rejected:** A shared token package, which would have made every product look the same and made one product's rebrand another product's breaking change.
- **More detail:** [TOKENS.md](TOKENS.md) holds the shared name contract — surfaces, content, edges, states, accent, status, geometry, elevation, type. Names are shared; values are not. Chart colour is explicitly out of scope until two products need it.

## 2026-11-07 — Browser-only SPA with direct Convex data

- **Decision:** Apps on this stack ship as browser-only Solid SPAs. Product queries and mutations call Convex directly from the browser.
- **Why:** Convex already owns persistence, validation, auth, and realtime. A second app-server hop for ordinary data adds a runtime boundary without adding value.
- **Considered and rejected:** SSR (no current need); routing every product call through server functions (recreates the hop).

## 2026-11-07 — Cross-domain Better Auth

- **Decision:** Better Auth runs on Convex `http.ts` and uses its cross-domain client plugin. The SPA obtains the Convex JWT via `authClient.convex.token()`.
- **Why:** The app and the auth service are different origins, so browser cookies alone cannot carry the session.
- **Considered and rejected:** A generic auth proxy (leaves an avoidable app-server dependency); storing raw tokens by hand (bypasses the supported package).

## 2026-11-07 — One shared Convex client

- **Decision:** Each app reuses a single Convex client, attaching that request's own login token before a call and sending mutations immediately.
- **Why:** A fresh client per call wasted work; sharing one without per-request tokens could send one person's login with another person's data.
- **More detail:** `src/convex-client.tsx`
