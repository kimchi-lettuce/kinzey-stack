# Stack skills

Agent skills that are true because of **this stack**, not because of any one app.

## The rule

Three kinds of agent knowledge, three homes. Putting one in the wrong place is how it rots or leaks.

| Kind | Test | Home |
| --- | --- | --- |
| **Personal** | Would this change how *someone else* builds? No — it is how one person likes work done. | The person's own skill library |
| **Stack** | It is a fact about Solid 2, Convex, Better Auth, Vite or the way this package is consumed. | **Here** |
| **App** | It is a fact about one product: its glossary, its roles, its tokens, its routes. | That app's repo |

The reason stack skills live beside the code rather than in a notes vault: a skill that says "Solid 2 removed `on()`" or "a linked package needs `optimizeDeps.exclude`" is only true for a *given version set*. Here it moves in the same commit as `stack.json`. In a vault it drifts silently and then lies to every agent that reads it.

**A wrong skill here is obeyed by every app at once.** The backend standard once told agents to validate everything with Confect; the code never used it, and the prose still steered new work. Skills get the review bar of code, and when one is superseded it is rewritten with its reasoning, not quietly deleted.

## What is here

| Skill | Use when |
| --- | --- |
| `pr-review` | Reviewing a PR or a branch range; writes ranked findings, and carries this stack's own lenses |
| `pr-description` | Writing the description for the current branch before opening a PR |
| `was-now` | A change to what people see — record before and after and publish them side by side |
| `perf-investigation` | A performance claim to check before implementing it |
| `catchup` | Returning after a gap or a fresh session; briefs the owner on what needs them, what changed, and any new terms — read-only |

## Linking them into an app

Skills are **discovered, not imported**: each agent host reads fixed paths, so a skill sitting in this repo is invisible until it appears in an app's skill directory.

```bash
pnpm skills:link ~/Developer/christ-online
```

That symlinks each skill into `<app>/.agents/skills/`, pointing back here, so an edit in this repo is live in every app immediately and nothing needs copying. Re-run it after adding or renaming a skill — it is idempotent and only refreshes links whose target has changed.

Links are machine-local: add `.agents/skills/` to the app's `.gitignore`, because the target path is absolute per machine.
