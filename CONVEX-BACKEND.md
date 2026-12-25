# Convex backend standard

Applies to every app on this stack. It is the *how* of the backend; each app's own
standard page records its product-specific deltas — its domains, its access model,
its privacy rules — and links here.

Apps on this stack are Convex backends. Plain `convex/server` and `convex/values` are the authoring surface; Effect is the typed-effects and service layer used inside it where a service earns one. Neither is a separate backend surface.

## Target layout

```text
convex/
  AGENTS.md
  README.md

  _generated/

  auth.ts
  auth.config.ts
  convex.config.ts
  http.ts
  schema.ts

  domains/
    <domain>/
      README.md
      schema.ts         # when the domain owns tables
      contracts.ts
      functions.ts
      policies.ts       # optional
      projections.ts    # optional
      services.ts       # optional

  platform/
    <technical capability>/
      README.md
      contracts.ts
      functions.ts

  shared/
    <pure helper>.ts
```

Backend authoring belongs under `convex/`. Do not create a separate top-level directory or package for a framework or library, and do not name application files after one. Generated code lives under `convex/_generated/` and the frontend should continue to use the usual `convex/_generated` API surface.

## Domain principles

- The backend is one Convex deployment and one transactional system. Use domain modules, not microservices.
- Each table has exactly one owning domain.
- A domain owns its tables, contracts, functions, and invariants.
- Cross-domain reads and writes are explicit, not accidental table reach-throughs.
- Domain names are provisional until each app's product language is settled. Do not carry domain names over from an earlier product.
- The root schema composes individual domain schemas. It should not become the long-term dump of every table definition.
- Platform code handles shared technical concerns such as storage, integrations, authorisation, or HTTP plumbing. It should not own product rules.

## Standard domain shape

Required:

- `README.md`: domain intent, ownership, and invariants.
- `schema.ts`: the tables this domain owns, when it owns any.
- `contracts.ts`: Effect schemas, `convex/values` validators, types, constants, and shared input/output contracts.
- `functions.ts`: public-facing Convex functions.

Optional:

- `policies.ts`: authorization and domain rules.
- `projections.ts`: explicit read models and privacy-sensitive output shaping.
- `services.ts`: Effect services for dependencies or reusable business workflows.

Most domains should start with `README.md`, `schema.ts` where applicable, `contracts.ts`, and `functions.ts`. Only add deeper layers when they hide real complexity.

## Function rules

- Keep public functions thin.
- Validate every input and output with a typed contract: `convex/values` at the function boundary, Effect schemas where a service or contract owns the shape.
- Prefer typed contracts over one-off validators and ad hoc shapes.
- Enforce authorization server-side before reading or writing data.
- Bound every query by the signed-in member. Reads are per-member unless a projection deliberately exposes shared data to a role; a query that scans a table for "any authenticated user" is a data leak, not a demo.
- Use explicit projections for privacy-sensitive reads. Helper-facing responses must not accidentally return full member records.
- Avoid cross-domain direct table access. Route cross-domain behavior through the owning domain's explicit operations.

## Effect boundaries

- Effect lives inside the Convex backend; it does not become a second backend surface.
- Backend authoring belongs under `convex/`.
- Do not name application files or directories after the library.
- Add a service only when it hides real complexity. A domain that is CRUD plus a pure function does not need one.
- Treat `convex/_generated/` as generated output.
- Treat `convex/convex.config.ts`, `convex/tsconfig.json`, and any unavoidable Better Auth integration files as Convex-runtime configuration rather than domain source.
- Agent-facing guidance lives in the app's own `convex/AGENTS.md`; this page carries the architecture rationale and is the same for every app.

## Agent workflow

When changing the backend:

1. Read the app's `AGENTS.md` and `docs/agent-lessons.md`, and `convex/_generated/ai/guidelines.md` in the app.
2. Use the domain structure in this document.
3. Let Convex regenerate its types; do not hand-edit `_generated/`.
4. Run the repository typecheck/build (`pnpm typecheck`).
5. Show changed files and await explicit approval before any commit.

## Table naming and renames

Convex has **one flat table namespace and no folders**. `convex/domains/<domain>/` is code layout only; the dashboard lists all tables alphabetically, and mounted components (`convex.config.ts`) are the only separate namespace. A table name is global, load-bearing API: it appears in generated bindings, `ctx.db.query(...)`, grep results and agent context.

- **Prefix new tables with their owning domain:** `finance_transactions`, `chat_threads`, `property_listings`, `platform_config`. Avoid bare nouns (`transactions`, `config`) that only make sense inside a folder. Unprefixed tables in an existing app are legacy: keep them until a real migration; do not add new bare names.
- **Keep a table map in each domain README:** table → what it holds, and what never belongs in it. Put the critical invariants next to the table definition too — e.g. the card ledger vs monthly commitments.
- **Convex cannot rename a table in place.** A rename is a staged migration, never a cosmetic edit:
  1. Add the new tables *alongside* the old ones in schema.
  2. Export data, rewrite JSONL table names, import into the new tables (export/import preserves `_id` and `_creationTime`, so audit references stay valid). Rehearse on the dev deployment.
  3. Update schema + code/queries, run typecheck, tests and verify flows.
  4. Deploy, verify prod, then drop the old tables in a follow-up deploy.
- **Do not rename during an unrelated change.** If a name is merely inconsistent, document the legacy map; rename only when the cleanup is worth owning the cutover.

## Migration discipline

Use small, reviewable slices. The initial starter functions may remain at the Convex root until a natural domain migration slice is chosen. Do not perform a wholesale rewrite to "apply" this standard; move code when it can be named confidently under its owning domain.
