# CI and deploy wiring

How apps on this stack get from `main` to production. The *shape* is shared;
the concrete ids, secrets and env values belong to each app.

## The rule

1. **A push to `main` is a deploy.** No app ships by hand on the normal path.
2. **Ordered backend-first.** Convex schema/functions deploy *before* the SPA
   that calls them. A frontend live ahead of its backend is an outage.
3. **Tests gate it.** `pnpm test` and `pnpm typecheck` run before deploy;
   typecheck alone is not enough.
4. **The workflow file lives in the app**, not in this package: the ids,
   secrets and env are app-specific, this repo is private (GitHub cannot call
   reusable workflows across private repos), and a shared workflow would force
   a stack tag bump to change one app's CI. This doc is the template.

## Vercel build: ordered deploy on push (default)

Put `CONVEX_DEPLOY_KEY` in the Vercel project's **Production** env, and make
the build deploy Convex first:

```json
// vercel.json
"buildCommand": "npx convex deploy --cmd 'pnpm build'"
```

`npx convex deploy` pushes the backend from `CONVEX_DEPLOY_KEY`, then runs
`pnpm build` with the deployment's URL env available. On a push to `main`,
Vercel's git auto-deploy becomes: Convex deploy → SPA build → publish.

- Generate the key with `npx convex deployment token create <name> --deployment prod`
  (or the Convex dashboard: deployment → Settings → deploy key, `deployment:deploy`).
- Scope it to **Production only**. Never put the prod key in Preview — a
  preview build would push to production Convex. Previews without a key stop
  at the `convex deploy` step.
- `scripts/deploy.mjs` (prebuilt Vercel route) is a manual path and skips
  `convex deploy`; run `npx convex deploy` first if you use it by hand.

## GitHub Actions: tests

`.github/workflows/ci.yml` in the app:

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm test
      - run: pnpm typecheck
      - run: pnpm check:tokens
```

`pnpm/action-setup@v4` reads `packageManager` from `package.json`; do not also
pass `version` or it errors on the duplicate. No secrets are needed for this
workflow.

`pnpm check:tokens` runs the `kinzey-check-tokens` bin from this package, which
fails on raw palette utilities in `src/` (`text-white`, `bg-sky-500`,
`bg-[#fff]`, …). Add `"check:tokens": "kinzey-check-tokens"` to the app's
scripts. The rule, the `tokens-allow: <reason>` escape hatch and what counts as
a raw colour are in `TOKENS.md` → "Enforcement".

## Optional: GitHub Actions owns both deploys

Use this only if you want one pipeline instead of Vercel's git build:

1. Disconnect Vercel git auto-deploy: `vercel git disconnect --confirm-name <project>`.
2. Mint a Vercel token at <https://vercel.com/account/tokens>. `vercel tokens
   create` refuses an OAuth CLI session (`classic_token_required`); a classic
   token from the dashboard has to create it.
3. Repo secrets: `CONVEX_DEPLOY_KEY`, `VERCEL_TOKEN`. Repo variables:
   `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, plus the app's `VITE_*` build env.
4. After the test steps, run `npx convex deploy` with `CONVEX_DEPLOY_KEY`, then
   `node scripts/deploy.mjs` with `VERCEL_TOKEN`/`VERCEL_ORG_ID`/`VERCEL_PROJECT_ID`
   in the environment.

## Per-app checklist

- [ ] `npx convex deployment token create <name> --deployment prod`
- [ ] Vercel Production env: `CONVEX_DEPLOY_KEY` + the app's `VITE_*` values
- [ ] `vercel.json`: `buildCommand` = `npx convex deploy --cmd 'pnpm build'`
- [ ] `.github/workflows/ci.yml` (tests + typecheck + token check)
- [ ] `scripts`: `"check:tokens": "kinzey-check-tokens"` and the CI step that runs it
- [ ] Push a commit to `main` and confirm: Actions green, Vercel deploy runs
      Convex first, production works

First adopter: **Life Portal** (2026-12-27).
