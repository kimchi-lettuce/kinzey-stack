# Token contract

The set of token **names** every app on this stack exposes. Names are shared; **values are not**.

ChristOnline is warm paper and steel blue. Life Portal is dark. A finance chart on Life Portal and an attendance list on ChristOnline should be describable in the same vocabulary and look nothing alike.

## The rule

- Implement these names with your own values.
- Do not add a product's brand hue under a shared name. If you need something new, add it under a product-specific name, and propose the shared one here if a second app wants it.
- Never read a raw palette value in a component. Read the semantic name.

Convention: CSS custom properties are named `--co-*`; Tailwind maps them to `--color-*`, `--radius-*`, and `--shadow-*`.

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

## Charts

Life Portal's finance views are chart-heavy and ChristOnline's are not, so chart colour is **not** part of this contract. A product that needs categorical series should derive them from its own `accent` plus its status hues, and keep them in its own token file until a second product needs the same vocabulary.
