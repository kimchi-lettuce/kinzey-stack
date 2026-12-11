# pr-review output template

Read this at Step 6, when you are about to write the findings file. It is the
format, not the process — the process lives in `SKILL.md`.

The skeleton is the contract the reader depends on: the same headings, the same
priority order, one stable ID per finding. A finding that could not be verified
belongs in "Recalibrated / withdrawn", not in a priority section.


## File skeleton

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

## Verdict box

One alert block, the type from Step 5:

```markdown
> [!NOTE]
> **⚡ DISCUSS** — 2–3 sentence summary of the overall picture.

> [!TIP]
> **🚢 SHIP IT** — 2–3 sentence summary.

> [!CAUTION]
> **⛔ RETHINK** — 2–3 sentence summary.
```

## Finding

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
