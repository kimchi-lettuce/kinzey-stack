# Design standards

Project-agnostic design rules for every app on the stack. Each product owns its
brand, palette and layout — these are the structural habits that should look
the same everywhere. Minimal on purpose: add a rule only when it keeps biting.

## Principles

1. **Calm by default.** Hierarchy comes from size, weight and spacing, not
   decoration. One accent colour per product. Borders are hairlines, surfaces
   are quiet.
2. **Numbers first, prose second.** Amounts and dates use tabular numerals and
   align right; a headline tells you what to do before evidence explains why.
3. **Say what it is.** Status is colour **plus** a text label, never colour
   alone. Every view has explicit loading, empty and error states.
4. **Controls look like controls.** Buttons, inputs and selects carry a border
   or fill; hover and keyboard focus are always visible; navigation links are
   not underlined prose.
5. **Colour carries meaning, not decoration.** One accent hue for neutral data
   (bars, lines, rows); distinct/muted hues only where the colour *means*
   something (income vs giving vs lumps, status). Never a rainbow per item —
   the label is the identity. Data colours are muted (mid-chroma, ~55–70%
   lightness); bright saturated colour is reserved for small areas: status
   pills, the single highlighted value.
6. **Density with air.** A 4px spacing scale, one page max-width, and comfortable
   row heights beat cramped tables and sprawling cards.
7. **Agent-controllable.** Interactive controls are `@ui-sdk/solid` components
   with readable labels, so `window.agent.snapshot()` lists them. (Stack
   decision, 2026-12-24.)

## Measurable standards

The targets are the review gate, not a style opinion. "Check" says how a human
or an agent verifies it.

| # | Standard | Target | Check |
| --- | --- | --- | --- |
| D1 | Text contrast | body text ≥ 4.5:1 against its surface; muted text ≥ 3:1 | contrast checker or computed contrast |
| D2 | Type scale | ≤ 4 font sizes per screen (e.g. 12, 13–14, 16, 22–24); weights 400/500/600 only | class audit |
| D3 | Spacing | multiples of 4px; page gutter 24px; section gap 24–32px | class audit |
| D4 | Radius | one scale: 8px controls, 12px panels, 999px pills | tokens / class audit |
| D5 | Targets | interactive elements ≥ 32px tall (44px touch) | inspect |
| D6 | Status | colour + text label on every state pill/badge | inspect |
| D7 | Numbers | `tabular-nums`; currency right-aligned; one money format per view | inspect |
| D8 | Motion | transitions ≤ 200ms, honour `prefers-reduced-motion` | inspect CSS |
| D9 | Focus | visible 2px focus ring on every keyboard-focusable element | tab through |
| D10 | States | loading, empty, error (and partial, where it exists) each render text | inspect routes |
| D11 | Measure | content max-width ≤ 1280px; prose blocks ≤ 75ch | inspect layout |
| D12 | Agent bridge | `window.agent.snapshot()` lists every interactive control by label | console / verify |
| D13 | Colour budget | one accent hue for neutral data; ≤ 3 semantic hues; data colours muted (no full-saturation rainbow per item); bright only for small areas | inspect chart / palette audit |

## Review checklist

Before a UI slice ships:

- [ ] D1–D2: text is readable and the screen has a clear type hierarchy
- [ ] D5/D9: you can tab to every control and see focus
- [ ] D6/D10: no state is implied by colour or silence alone
- [ ] D12: new controls appear in `window.agent.snapshot()` with a label

## Iterating

These live in the stack repo because both apps should converge on them. A new
standard is added here first with its target and check, then adopted in each
app. If a rule can't be checked mechanically or by a 10-second inspection, it
is not a standard yet — it is a preference.
