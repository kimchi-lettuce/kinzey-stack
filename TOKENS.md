# Token contract

The set of token **names** every app on this stack exposes. Names are shared; **values are not**.

ChristOnline is warm paper and steel blue. Life Portal is dark. A finance chart on Life Portal and an attendance list on ChristOnline should be describable in the same vocabulary and look nothing alike.

## The rule

- Implement these names with your own values.
- Do not add a product's brand hue under a shared name. If you need something new, add it under a product-specific name, and propose the shared one here if a second app wants it.
- Never read a raw palette value in a component. Read the semantic name.
- Every token has a **light and a dark value**; the same components paint in both
  appearances. The values are yours, the two-appearance shape is not.
- The raw-palette rule is a wall, not a preference: `kinzey-check-tokens` fails
  the build on a raw palette utility in `src/` (see "Enforcement").

Convention: CSS custom properties are named per product (`--co-*` in
ChristOnline, `--lp-*` in Life Portal); Tailwind maps them to `--color-*`,
`--radius-*`, and `--shadow-*`.

## Required

### Surfaces

| Token | Meaning |
| --- | --- |
| `surface-0` | the page behind everything |
| `surface-1` | a panel or card face |
| `surface-2` | a control, menu, or dialog face |
| `surface-3`, `surface-4` | progressive elevation above `surface-2` |
| `page` | alias of the page background |
| `panel` | alias of the panel face |
| `control` | alias of the control face (buttons, inputs) |
| `inset` | recessed areas: code blocks, wells, empty states |
| `menu` | menu and popover face |
| `dialog` | dialog and modal face |

### Content

| Token | Meaning |
| --- | --- |
| `content-0` … `content-4` | the text ramp, strongest to faintest |
| `ink` | primary text = `content-0` |
| `ink-muted` | secondary text = `content-1` |
| `ink-subtle` | tertiary text, captions = `content-2` |
| `ink-disabled` | disabled text = `content-3` |
| `ink-placeholder` | placeholder text = `content-4` |

### Edges and states

| Token | Meaning |
| --- | --- |
| `edge` | hairline between a surface and its container |
| `edge-muted` | quieter hairline, for dense lists |
| `hover` | translucent overlay for a hovered non-control row |
| `active` | translucent overlay for a pressed row |
| `selected` | translucent accent tint for a selected row |

### Accent

One per product.

| Token | Meaning |
| --- | --- |
| `accent` | the product's single accent |
| `accent-hover` | accent under hover |
| `accent-soft` | accent at low opacity, for tinted backgrounds and focus rings |
| `on-accent` | text/icon colour on a solid accent fill |

### Status

Each with a solid and a soft form.

| Token | Meaning |
| --- | --- |
| `success`, `success-soft` | confirmed, complete, on track |
| `warning`, `warning-soft` | needs attention, not failure |
| `danger`, `danger-soft` | error, destructive, over budget |

### Geometry

| Token | Meaning |
| --- | --- |
| `radius-sm`, `radius-md`, `radius-lg`, `radius-xl`, `radius-full` | corner radii; controls are pills |
| `control-sm`, `control-md`, `control-lg` | control heights, one per bar |

### Elevation

| Token | Meaning |
| --- | --- |
| `shadow-control` | contact shadow under a button or input |
| `shadow-raised` | a card lifted off the page |
| `shadow-menu` | menu and popover |
| `shadow-dialog` | dialog and modal |

### Type

| Token | Meaning |
| --- | --- |
| `font-sans` | the UI face |

## Optional

A product may add these; consumers must not assume they exist.

- `content` ramps beyond five steps, `surface-5+`
- `control-xs`, `control-xl`
- `edge-focus`, `edge-hover`, `control-hover`, `control-active`
- `accent-active`, `danger-hover`, `on-danger` — required if the product uses the shared `Button` and its `danger` variant; ChristOnline ships them.
- `font-serif`, `font-mono`, `tracking-tight`
- `duration-fast`, `duration`, `ease`

## Two appearances (light and dark)

Both apps ship **light**, **dark**, and **system** (follow the OS). Tokens exist
so that is a values change, not a screen-by-screen migration.

- **Values, per appearance.** Each token has a light and a dark value. Dark is
  not an afterthought: check both before merging a screen.
- **Swap with one attribute.** Put `data-theme="light" | "dark"` on `<html>`
  and set `color-scheme` to the same value, so form controls, scrollbars and the
  UI SDK's `light-dark()` tokens follow the chosen appearance rather than the OS.
  In Tailwind v4, `@theme inline { --color-ink: var(--lp-ink); }` leaves the
  variable reference inside the utility, so flipping the attribute repaints
  without rebuilding CSS.
- **Text on a soft tint needs its own value.** A colour used as a solid fill
  (`accent`, `success`, `warning`, `danger`) and as text on a soft tint of
  itself usually needs different lightness in light mode. Life Portal ships
  `--lp-accent-ink`, `--lp-success-ink`, `--lp-warning-ink` and
  `--lp-danger-ink` alongside the fills, plus `on-accent` for text on a solid
  fill.
- **Mechanism lives in the stack:** `createTheme` from `@kinzey/stack/theme`
  owns mode resolution (`light` / `dark` / `system`), the
  `prefers-color-scheme` listener, `data-theme` + `color-scheme`,
  `<meta name="theme-color">` and the iOS standalone status bar, the local copy
  for first paint, and `follow()` for a server-stored value. The app passes its
  storage key and chrome colours:

  ```ts
  import { createTheme } from "@kinzey/stack/theme";

  export const theme = createTheme({
    storageKey: "life-portal.theme",
    colors: { light: "#f6f8fb", dark: "#0b111a" },
  });
  ```

  Import that module before the first render and call
  `theme.follow(() => prefs.data()?.theme)` in the app shell.
- **Persistence stays per app, in Convex:** one row per authenticated user
  (`platform_preferences`: `userId`, `theme` as the closed union
  `light | dark | system`, `updatedAt`), a `getPreferences` query and a
  `setTheme` mutation that authenticate first and reject unknown values. The
  local copy paints the first frame; `follow()` adopts the stored value once
  the query lands, so the choice follows the person from laptop to phone — and
  later echoes of the app's own writes are ignored rather than fighting a
  newer local pick.

## Enforcement

`kinzey-check-tokens` (the bin from this package, also exported as
`@kinzey/stack/check-tokens`) scans `src/` and exits non-zero on a raw palette
read:

- Tailwind palette utilities — `text-white`, `bg-sky-500/15`,
  `border-t-white/8`, `hover:bg-amber-300`, `from-emerald-400`,
  `ring-rose-500`, … with any variant prefix.
- Arbitrary colour values inside a colour utility — `bg-[oklch(...)]`,
  `text-[#1b1408]`, `shadow-[inset_0_-1px_0_rgb(...)]`.

It skips tests, generated files (`routeTree.gen.ts`) and comment-only lines.
A deliberate exception carries a reason on the same line or the line above:

```tsx
{/* tokens-allow: modal scrim is theme-agnostic */}
<DialogBackdrop class="fixed inset-0 bg-black/60" />
```

Wire it into the app's CI after `typecheck` (`"check:tokens":
"kinzey-check-tokens"`, then `pnpm check:tokens`). A new screen that reaches
for `text-white` fails the pull request instead of waiting for the next
appearance change. CI wiring is in `CI.md`.

## Charts

Life Portal's finance views are chart-heavy and ChristOnline's are not, so chart colour is **not** part of this contract. A product that needs categorical series should derive them from its own `accent` plus its status hues, and keep them in its own token file until a second product needs the same vocabulary.
