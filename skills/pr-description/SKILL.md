---
name: pr-description
description: Write a pull request description for the current branch in any repo — the shortest thing that lets a reviewer approve the change, sized to the diff. Use whenever the user asks to open, create, raise, put up or draft a PR, to push this branch up as a PR, or to write/describe a branch for a PR. Invoke it BEFORE running `gh pr create` or `gh pr edit --body`, never after. Opening the PR stays opt-in. It offers a before/after diagram first when the diff has a shape worth drawing, then asks whether to open/update a draft PR or hand over the copy only, and acts on whichever the user picks.
allowed-tools: [Bash, Read, Write, AskUserQuestion]
---

# Write a PR Description

**Write the shortest description that lets a reviewer approve this change.** Output it as a markdown code block for the user to copy. Opening the PR is a separate, opt-in step — never open one without the user saying yes.

The default failure here is length, not thinness. A reviewer skims; anything they'd skip costs the things they wouldn't.

## 0. Read the repo's own conventions first

Before writing, look for what the repo already asks of a PR, and let it override this skill where they conflict:

```bash
ls .github/pull_request_template.md .github/PULL_REQUEST_TEMPLATE* docs/pull_request_template.md 2>/dev/null
ls CONTRIBUTING.md CLAUDE.md AGENTS.md .github/CONTRIBUTING.md 2>/dev/null
```

- **A PR template exists** → fill its headings, applying the sizing and "don't write these" rules below inside them. Don't delete sections the template requires; write "n/a" or one line.
- **CONTRIBUTING / CLAUDE.md / AGENTS.md mention PRs, titles or commits** → follow them.
- **Nothing found** → use the spine in §3.

## 1. Size it to the diff first

Pick the budget **before** writing. It is the single biggest lever on quality.

| Diff                                    | Budget                         | Shape                                                                                                    |
| --------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Copy, config, asset, version, one-liner | **≤ 40 words**                 | Title + one sentence. Nothing else — no meta line, no `<br>`, no `Summary`, no testing block, no `Risk`. |
| Bug fix                                 | **≤ 120 words**                | Symptom → cause → fix. One testing line.                                                                 |
| Refactor, move, delete                  | **≤ 150 words**                | What moved, what didn't change, one testing line.                                                        |
| Tooling, docs, CI, agent config         | **≤ 150 words**                | What it changes for the next person, and how they use it.                                                |
| Feature, new component, new flow        | **≤ 250 words** + a screenshot | The full spine below.                                                                                    |

Over budget means cut, not compress. If a section is genuinely load-bearing past the cap, keep it and drop something else.

## 2. Work out the real base

Never assume `main`. Find the default branch, and check whether this branch is **stacked** on a parent feature branch — diffing against the default branch then pulls in work that isn't this PR's and makes the description wrong.

```bash
git branch --show-current
DEFAULT=$(git symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null | sed 's#^origin/##'); DEFAULT=${DEFAULT:-main}
git log --oneline "$DEFAULT"..HEAD | head -40
git diff --stat "$DEFAULT"...HEAD | tail -40
```

If the log shows merges from a parent feature or epic branch, diff against that too and pick the base whose diff is the **coherent unit of work** matching the branch name. If it's genuinely ambiguous, state the assumption and ask the user to confirm before they open it.

## 3. The spine

Sections in this order. **Summary, Testing and Risk always ship**; everything between them is optional — take **at most two** at the ≤150-word budgets, **three** at the feature budget. Most PRs use one or two. **The optional list is a menu, not a checklist**: a section goes in because the PR has that thing, never to fill the slot. Nothing is owed a heading.

```
## [ISSUE](<issue url>) — plain-English summary

<br>

> [ISSUE](…) · stacked on #NN · [design](…) · behind `flag-name` · <area/package touched>

### Summary

<1–3 sentences: what a user or caller gets, and why. Behaviour, not files.>

<screenshot / video, or a visible "Screenshot to follow" line>

### <optional sections: Behaviour change · How <the flow> works · Unlocked · Reused rather than built · Worth a look>

### Testing

<how to reach it, when a page or surface changed>
<one line of suites + counts>
- [ ] <only the checks still outstanding>

### Risk

<one line: the blast radius, and what limits it>
```

- **Title — `##`, and never dropped.** It is the reader's first line and the only one that says what this is, so it outranks every section heading: `##` for the title, `###` for the sections, nothing in between. Markdown headings already render bold; don't add `**`. **A bare `<br>` follows it whenever a meta line does**, because GitHub draws a rule under an `##` and the meta line otherwise sits tight against it — a blank line alone collapses. At the ≤40-word budget there is no meta line and so no `<br>`. Link the issue if there is one, then a plain summary. No issue for housekeeping: write the summary and say "No issue — <one clause>". **Repeating the PR title here is deliberate** — the body is what gets quoted, pasted and read in a notification email, and a body opening on a bare meta line has no intro at all.
- **Meta line** — one line, only the parts that are true. This is where the durable facts go (see §7), which is why they don't need repeating in prose.
- **Summary** — the first `###`. 1–3 sentences. **Skip it at the ≤40-word budget** — a one-sentence description has nothing to label.
- **Behaviour change** — the two states, in whichever form reads fastest: a `was → now` sentence, a table, or a pair of screenshots. §4 picks the form.
- **How <the flow> works** — a diagram of the logic the PR built, named for the flow it draws. Rare, and §5 is strict about when.
- **Unlocked** — what someone _else_ can now do that they couldn't before. Include it only when this change hands a capability to code outside the diff: a seam other modules can plug into, a primitive that retires a per-module workaround, a single source that ends a duplication. Name **who** it's for and **what they can now stop doing**, in one or two sentences.

  ```
  ❌ This could be extended later to support other payment types.
  ✅ Any module can now send email through `Mailer` — the three hand-rolled SMTP clients can go.
  ```

  Two guards. It must be **true on merge**, not a plan: a hypothetical someday is speculation. And it must be **outside this PR** — a helper your own new code consumes is not an unlock, it's the implementation.

- **Reused rather than built** — the component/helper you found instead of writing one, and the one parameter you had to add. Worth its place; it's the reuse trail.
- **Worth a look** — a non-obvious decision, a shared bug you found, or an open question needing a product/design call. **One bullet each, no preamble.** Cap at three.
- **Screenshot** — embed the real image, or leave a **visible** `**Screenshot to follow.**` line. Never an HTML comment: `<!-- screenshot -->` renders as nothing, so the reader sees an unexplained gap.
- **Testing** — **the reach-it line first** (§8), then one prose line of suites using the repo's real test command and counts: `npm test (214) · typecheck + lint clean`. Then `- [ ]` for outstanding checks.
- **Risk** — **one line, always** (except at the ≤40-word budget). What breaks if this is wrong, and what contains it: the flag it sits behind, the surface it can't reach, the revert. Don't drop it because the answer is dull — a reviewer reading no risk line can't tell whether you weighed it or forgot it. One line means one line — _Low — behind `new-checkout`; flag off is today's screen._

## 4. Show the before/after

**When existing behaviour changed, lead with the two states side by side — the table _replaces_ the paragraph, it doesn't sit above one.** This is the section reviewers ask for by name.

It applies where something outside the diff behaves differently: a user sees a different screen, a caller gets a different value, an existing route moves. A new surface has no before, and "previously nothing existed" is the negative §6 tells you not to argue.

**Keep the literal words `was` and `now`.** They scan faster than `Previously` / `Currently`, and they survive being quoted out of context.

Pick the form from what changed, not from how much you have to say — and escalate only when the smaller form stops working. A one-row table was a sentence. A before/after is never a diagram; that is §5, and it answers a different question.

| What changed                                      | Form                                   |
| ------------------------------------------------- | -------------------------------------- |
| One thing, one condition                          | An inline `was → now` sentence         |
| The same axis across 2+ states, inputs or flags   | A `Was` / `Now` table                  |
| Anything visual — layout, artwork, on-screen copy | Two labelled screenshots, side by side |

### Table — one row per state, and only the two columns

❌ A paragraph holding both states at once, which the reader has to unpick:

> Export used to be hidden outright while a sync was running and disabled with no explanation once the workspace was archived, and it now stays visible with the reason in the syncing case, while the archived case keeps the behaviour it had.

✅ The states, already unpicked:

```markdown
| Workspace state | Was                       | Now                          |
| --------------- | ------------------------- | ---------------------------- |
| Syncing         | Export hidden             | visible, disabled + a reason |
| Archived        | disabled, no reason given | unchanged                    |
| Ready           | enabled                   | unchanged                    |
```

A third column — "Why", "Issue", "File" — turns it back into the prose it replaced. Write `unchanged` where a row didn't move: the row that stayed put is half of why the table is worth reading.

### Images — a two-cell table, never two loose images

Two images on their own lines render stacked and full-bleed, so a reviewer scrolls between the halves of the comparison. A phone screenshot needs the width or it fills the column.

```markdown
| Was                       | Now                       |
| ------------------------- | ------------------------- |
| <img src="…" width="320"> | <img src="…" width="320"> |
```

**You can't attach the images yourself** — `gh pr create --body-file` uploads nothing, and a local path renders broken. Ship the table with each cell reading `**Screenshot to follow.**`, so both slots are visible and the user drops each image into the one it belongs in.

## 5. Diagram the logic — only when it's genuinely a tree

**A diagram explains what the change _is_, standing on its own. It is not a before/after** — §4 owns that, and a `was → now` drawn as boxes is a table with extra steps.

The bar is a **decision tree or lifecycle a reader can't hold in their head**: several terminal outcomes off one input, or a loop with a gate in it. Not size, not a move, not a flag with two sides.

| Shape that qualifies                             | Example heading                     |
| ------------------------------------------------ | ----------------------------------- |
| Many ways out of one input                       | **How an incoming webhook is routed** |
| A lifecycle with a gate                          | **The life of one job**             |
| Several input kinds resolving through one pipe   | **How it works**                    |
| A cycle where the output feeds the next input    | **The nightly loop**                |

Mermaid renders on GitHub (and most forges) but not in notification emails or anywhere the body is pasted, so the durable facts still live in the meta line and the `was → now` (§7). Across a stack of PRs, draw it once and repeat it rather than redrawing per PR.

### Offer it — ask, never draw

**Ask before writing the body**, since the diagram changes what the prose has to carry. Use **AskUserQuestion**, header `Diagram`, single-select, two options:

| Option | Label                     | What it does                                                  |
| ------ | ------------------------- | ------------------------------------------------------------- |
| 1      | **Add a mermaid diagram** | Its own `###` section, named for the flow, rendered by GitHub |
| 2      | **No diagram**            | The prose carries it, and the body stays shorter              |

**Name the picture in option 1's description**, not the format — "the five ways a webhook can end up" — so the user approves a specific diagram rather than the idea of one. If they pick option 2, drop it and don't re-offer.

If the branch doesn't clear the bar, don't ask. A question that can be answered "yes" on a copy change is how a copy change grows a flowchart.

## 6. Don't write these

- **Don't enumerate clean checks.** One prose line covers every green suite, typecheck and lint run. A `- [x]` per tool is five lines saying "nothing to see".
- **Don't explain pre-existing failures.** One clause, once: "remaining failures are pre-existing and unrelated". Never a paragraph reconstructing why.
- **Don't argue a negative.** If nothing changed, say nothing. The exception is where the negative _is_ the point — "flag off renders exactly what ships today".

  ```
  ❌ Accessibility: no template, style or markup is touched, so no keyboard, focus, screen-reader or ARIA behaviour can change…
  ✅ (nothing — a logic-only diff needs no a11y paragraph)
  ```

- **Don't narrate the journey.** Ship the conclusion. "I first tried X, then measuring showed…" is a standup update, not a description.
- **Don't restate repo rules, or link rule files.** A reviewer of a move can read the move; a per-file mapping table is the diff retyped.
- **Say each fact once.** A fact in the summary does not also belong in "What's included" and again in "Risk".
- **Don't list files.** Name the key type, module or component once. Never paste code unless the change _is_ three lines and the code is clearer than the sentence.
- **Never invent** test results, screenshots or issue numbers. Leave a placeholder or the `- [ ]`.
- **`- [ ]` is only for work that will actually be done.** A **deliberate deferral** ("tests deferred until the design is signed off") and a **blocked dependency** read as unfinished work a reviewer should hold the PR for, when they are scope decisions someone already made. Move them to `Worth a look`.
- **Don't bury the reviewer's route in a checkbox.** "Click through the settings page" is your to-do; the reviewer needs the same path as an instruction they can follow now — see §8.

## 7. Facts that outlive the review

The description is often the source for release notes, changelogs and status updates, which read the body rather than the diff. Keeping these in the meta line and the behaviour section is what makes a short description _better_ than a long one for that — the facts sit where they can be found instead of being mined out of prose.

| Fact                                                                      | Where it goes              | Why it's read                                                              |
| ------------------------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------------- |
| Issue link(s), sibling PR numbers                                         | Meta line                  | Lets one feature spread across several PRs be read as one item             |
| Feature flag — **its existence, plus the name if you have it**            | Meta line                  | "Shipped in 2.4" without the caveat is an over-claim                       |
| Area — the package, app or module touched                                 | Meta line                  | Routes the change and tells a reader where to look                         |
| A screenshot, GIF or video                                                | Body                       | The cheapest figure for anyone writing it up later                         |
| `was → now`                                                               | Behaviour change           | Quotable as-is                                                             |
| Symptom + fix, one sentence each                                          | Body of a fix              | The changelog line, already written                                        |
| **What it unlocks** — a capability now available to code outside the diff | `Unlocked`                 | Answers "why should I care?"                                               |
| Import path + signature, for a new shared helper or component             | Reused / Behaviour section | A helper is unusable in a write-up without them                            |
| Design or docs URL                                                        | Meta line                  | A destination link for the reader                                          |
| Migration, breaking change, new pin                                       | `Worth a look`             | The one thing a reader must act on                                         |

None of this is a section to fill in. If a fact doesn't apply, it isn't in the description.

## 8. How to reach it — only when a routed page changed

Skip it entirely for a shared component, library, util, mock, tooling or docs change. Include it when the PR adds or changes a **routed page or endpoint**, or the journey into one, and name the real route.

Derive it from the diff, never guess: grep the router config, route constants or endpoint definitions for the page or handler the diff touches, and quote the **actual path value**, not a constant's name. One line per app or surface, folded into Testing:

```
**web** — `/settings/billing/payment-methods/new`
**api** — `POST /v1/payment-methods`
```

If the route takes a parameter, isn't routed at all (a modal or sheet), or more than about four pages changed, name the **entry route of the flow** and the step that reveals the screen. If you can't resolve a route, leave the line out.

**A surface that can't work yet is part of reaching it.** If the reviewer will hit a 404, an empty state or a stub because a dependency hasn't shipped, say so on the line that tells them how to open the screen — not three sections up. A reviewer who reads a 404 as a defect files a review comment against working code.

## After outputting the description — ask, with two options

**Check for an existing PR before asking**, because it decides what the first option means:

```bash
gh pr view --json url,isDraft,state 2>/dev/null   # empty output = no PR yet
```

Then put the choice to the user with **AskUserQuestion** — one question, single-select, exactly these two options. Never act on either before they pick, and never offer a third.

| Option | Label                                                           | What it does                                                                               |
| ------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 1      | **Open a draft PR** — or **Update the open PR** when one exists | Pushes the branch and creates the PR as a draft, or merges this body into the existing one |
| 2      | **Just the copy**                                               | Nothing is pushed or opened. The description above is the whole deliverable               |

Header: `PR`. Phrase option 1 with the real base and PR number so the user is approving a specific action — "Push and open a draft PR against `feat/parent-branch`", "Update #42's body". If the branch has unpushed commits beyond this description's scope, say so in the option's description rather than in prose above it.

### If they pick option 1

Open PRs as **draft** — the user marks them ready themselves. Never pass anything that opens it ready, and never flip an existing PR's draft/ready state.

1. **Confirm the base if it isn't the default branch.** A stacked PR targets its parent, or the diff and the description are both wrong. If the base was ambiguous in §2, settle it now — don't guess it into `gh pr create`.
2. **Push** (setting upstream if it has none): `git push -u origin "$(git branch --show-current)"`
3. **Write the body to a temp file** so the multi-line markdown survives, and create the PR. End the body with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

   ```bash
   gh pr create --draft --base <base> --title "<title>" --body-file <path>
   ```

   **The title.** If the repo enforces a title format — Conventional Commits (`type(scope): description`), an issue-key prefix, a CI title check — follow it exactly; check §0's files and recent merged PR titles (`gh pr list --state merged --limit 10`) to find out. With squash-merge the title usually becomes the commit subject and changelog line, so describe what **this PR ships**, not the issue's overall goal. With no convention, a plain imperative sentence.

   **Updating an existing PR instead:** fetch the current body first and **merge** into it — users add screenshots and notes by hand, and `--body-file` overwrites the lot.

4. **Report the URL** and remind the user it's a draft they mark ready themselves.

### If they pick option 2

Stop. Don't push, don't create, don't re-offer. The description is already in the transcript for them to copy.

## Reference

[EXAMPLE.md](EXAMPLE.md) — worked descriptions at several budgets, so the scaling rule is visible.
