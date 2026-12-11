# Reference examples

Four invented descriptions — three at three budgets, so the scaling rule in [SKILL.md](SKILL.md) §1 is visible, and one for the before/after form in §4. The project, issues and PR numbers are made up.

---

## 1 · A one-liner (≤ 40 words)

The whole description. No summary heading, no testing block, no risk line.

```markdown
## Fix the setup command in the README

No issue — docs correction. The README said `make install`; the target is `make setup`. One line, one file.
```

---

## 2 · A bug fix (≤ 120 words)

Symptom, cause, fix, in that order.

```markdown
## [#58](https://github.com/example/notes-app/issues/58) — Sort order flips on first load

<br>

[#58](https://github.com/example/notes-app/issues/58) · web

### Summary

The notes list defaults to **Newest first** when the user has notes and **A–Z** when empty. But `noteCount` is undefined until the count request resolves, and `undefined > 0` is `false` — so when the list loaded first, a user with notes saw A–Z and watched it flip.

`pickDefaultSort()` now waits for the count. The list already shows a skeleton while loading, so it holds a moment longer and the first paint is right. A user's own choice still wins.

### Testing

`npm test (312)` · typecheck + lint clean

- [ ] An account with notes paints **Newest first** with no flip

### Risk

Low — one guard clause. Worst case the skeleton shows a beat longer.
```

---

## 3 · The unlock case (≤ 150 words)

`Unlocked` replaces a "what's included" file list. One design note survives as `Worth a look` because it is the thing a reviewer has to check.

```markdown
## [#71](https://github.com/example/notes-app/issues/71) — Add a shared API client

<br>

[#71](https://github.com/example/notes-app/issues/71) · PR 1 of 2 · `packages/api-client` + web

### Summary

`ApiClient` wraps `fetch` with the auth header, retries and JSON errors in one place. The web app now constructs one at startup and passes it down.

### Unlocked

Any feature can call the backend through `ApiClient` instead of building its own `fetch` wrapper. The three existing wrappers can go once their callers move over.

### Worth a look

- The client sets the auth header **only when absent**, so a caller that already sets one keeps it. No request's headers change in this PR.

### Testing

`npm test -w api-client (24)` · web builds · typecheck + lint clean

### Risk

Medium — startup wiring. A mistake shows as an auth failure on any signed-in call; the revert is one file.
```

**Why it's an unlock and not a plan.** The capability is true on merge. _"This sets us up to consolidate the wrappers someday"_ would not qualify.

---

## 4 · A behaviour change (≤ 150 words)

Three states, two of which moved — past one state a table beats a sentence.

```markdown
## Only allow sharing of published notes

No issue — behaviour fix · web

### Summary

The share button read `visibility` alone and never checked whether the note was published, so drafts could be shared as a broken link. `canShare()` now checks `status` first.

### Behaviour change

| Note                  | Was           | Now                    |
| --------------------- | ------------- | ---------------------- |
| Draft, private        | no button     | unchanged              |
| Draft, public         | **Share**     | disabled + a reason    |
| Published, public     | **Share**     | unchanged              |

### Testing

`npm test (318)` · typecheck + lint clean

### Risk

Low — the check fails closed. Worst case a shareable note shows a disabled button.
```

**The `unchanged` rows are doing work.** Without them a reviewer can't tell whether the ordinary path was in scope.

---

## What these deliberately don't carry

- A `- [x]` per green check — the one prose line covers them.
- A file list, a mapping table, or a link to a rule file.
- The story of how the approach was reached.
- A `- [ ]` for a deliberate deferral or a blocked dependency — those go in `Worth a look`.
- A diagram. None of these is a decision tree.
- An `Unlocked` section where nothing is unlocked.
