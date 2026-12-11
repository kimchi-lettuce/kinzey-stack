# pr-review — decision log

Append a dated entry whenever the skill changes: what changed, the failure it fixes, and the review that exposed it.

## 2026-12-12

**Moved the output format into `TEMPLATE.md`** (653 → 488 lines here, 169 there).
The file skeleton and a 102-line block of example findings were read on every
invocation to produce one artefact at Step 6. Failure it fixes: context spent on
the format before any reading happened. Progressive disclosure — the router stays
thin and the format loads when it is needed.

**Folded the generic tails of Lens A and Lens B** into one "apply without being
told" line each. Failure it fixes: sixteen equal-weight checkboxes invite ticking
and dilute the items that actually matter on this stack. Nothing stack-specific
was removed; the Tailwind-class-resolves trap and the stale-view trap stay.

**Considered and rejected:** cutting the lenses by half. Reading them showed they
are already dense with earned specifics, so the premise ("too detailed") was
wrong about where the length was.

## 2026-12-11

Forked from the stake-frontend pr-review skill and made stack-agnostic: the
Angular examples in Lens B became Solid 2 equivalents, the Artifact and
Stake-specific paths went, and a "This stack's own lenses" section was added for
the failures that have actually reached review here — tenant scoping, the
two-axis permission check, the linked `@kinzey/stack` build workarounds, and
"it compiles is not evidence".
