# pr-review — decision log

Append a dated entry whenever the skill changes: what changed, the failure it fixes, and the review that exposed it.

## 2026-12-11

Forked from the stake-frontend pr-review skill and made stack-agnostic: the
Angular examples in Lens B became Solid 2 equivalents, the Artifact and
Stake-specific paths went, and a "This stack's own lenses" section was added for
the failures that have actually reached review here — tenant scoping, the
two-axis permission check, the linked `@kinzey/stack` build workarounds, and
"it compiles is not evidence".
