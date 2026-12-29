# @kinzey/stack

The shared application stack for my SolidJS + Convex apps. One place to change how they are built, without making them one project.

Currently applies to **christ-online** and **life-portal**.

## What lives here

| Path | What it is |
| --- | --- |
| `src/convex-client.tsx` | Convex client, provider, `useQuery`, auth token fetcher |
| `src/auth-client.ts` | Better Auth client + the cross-domain storage helper |
| `src/convex-provider.tsx` | The app-level provider component |
| `src/chart.tsx` | `Chart` — TanStack Charts in Solid 2, binding the framework-neutral DOM host |
| `src/shell.tsx` | `AppFrame` — the signed-in viewport frame (safe-area header, one scroll root, in-flow bottom tab bar) and `PullToRefresh` |
| `src/theme.ts` | `createTheme()` — light/dark/system appearance: mode resolution, `data-theme` + `color-scheme`, meta chrome, system listener, local first paint, `follow()` for a server-stored value |
| `src/vite.config.ts` | `createViteConfig()` — the shared build pipeline |
| `src/tsconfig.base.json` | Base compiler options |
| `scripts/check-tokens.mjs` | `kinzey-check-tokens` — fails CI when `src/` reads a raw palette colour instead of a semantic token |
| `stack.json` | Canonical version set for every app |
| `DECISIONS.md` | This stack's decision log |
| `TOKENS.md` | Shared token names, the two-appearance rule (light + dark values), and the raw-palette guard |
| `DESIGN.md` | Project-agnostic design principles + measurable standards (D1–D12) |
| `CI.md` | Deploy + CI recipe: backend-first deploy, tests + token check workflow, per-app checklist |

## What does not live here

- **Design token values or brand.** Each product owns its look. ChristOnline is warm paper and steel blue; Life Portal is dark navy and blue in dark mode, and its own light palette in light mode. The *names*, the appearance mechanism (`src/theme.ts`) and the guard (`scripts/check-tokens.mjs`) are shared; the values are not.
- **Anything app-specific.** `convex/` schema and domains, routes, components, product docs.
- **The UI components themselves.** The stack's choice of UI primitives is **Vercel UI SDK** (`@ui-sdk/solid` + `@ui-sdk/core`), styled with Tailwind, with styled starting points copied from the **shadcn.io Solid registry using the `ui-sdk` base**. Screen-level components (buttons, inputs, cards, dialogs) are copied into each app's own files and styled from that app's tokens; colour, border and responsive classes stay with the app. Kobalte is *not* adopted (no agent control). See `DECISIONS.md` → "UI primitives are Vercel UI SDK" for the full reasoning, the `optimizeDeps.exclude` requirement, and the per-app agent bridge. The exceptions are the framework-level pieces that carry no brand: `src/chart.tsx` (the Solid 2 lifecycle binding TanStack does not ship yet) and `src/shell.tsx` (`AppFrame` + `PullToRefresh` — platform layout/inset structure, with app-owned class props for appearance).

## Status

**Wired into both apps.** ChristOnline and Life Portal import `convex-client`, `auth-client`, and the Convex provider from here; their local copies are deleted. Both apps also declare `optimizeDeps.exclude: ["@kinzey/stack"]` and a `server.fs.allow` entry for this directory, because the package ships TypeScript source and is linked from outside their checkouts.

Both apps consume the package as a git dependency (`github:kimchi-lettuce/kinzey-stack#vX.Y.Z`), so a fresh clone installs without a sibling checkout and Vercel can build from source. Local live editing still works through `link:` when needed. See `RELEASING.md`.

Still local to each app, deliberately:

- `vite.config.ts` — the `createViteConfig()` factory here is **not** used yet. A linked package resolves its plugin imports from its own `node_modules`, which is how two Vite copies end up driving one build. The factory becomes usable once the package is published and its tooling is installed as real dependencies.
- `tsconfig.json` — each app keeps its own, because the `convex/*` path differs per repo.
- `utils.ts` (`cn`) — too small to be worth a package boundary.

## Keeping versions in sync

`stack.json` is the record. `DECISIONS.md` is the reason.

To move a version: change it in `stack.json`, apply it to each app, and add a dated entry to `DECISIONS.md` **only if the move is a decision** — a bump that just tracks a patch release can skip the log.

Enforced sync (pnpm config dependencies + catalogs) is not set up. It requires the package to come from an npm registry, which is not worth the plumbing yet. See `DECISIONS.md` → "Separate repos sharing one package".

## The decision rule

If a decision would change how any *other* app on this stack builds, it belongs in `DECISIONS.md` here. Otherwise it belongs in the app's own log. App decisions that rest on a stack decision link here instead of restating it.

## Releasing

Apps consume this package as a git dependency pinned to a tag, so a change here is not visible to an app until it is tagged and the app's pin is bumped. See [`RELEASING.md`](RELEASING.md).
