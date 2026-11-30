# surface-parts

**No app uses it yet.** Step 1 of
[`research/2026-11-27-global-surface-parts.md`](../../../../../../research/2026-11-27-global-surface-parts.md)
("Build the parts, change no app"): the parts exist and their claims are
measured; that doc's "As implemented" section is the record. The pilots
(Places, then Tasks) are separate tasks.

## What it is

A closed list of surfaces and content parts, none of which can state an inset:
no part takes `className`, a padding prop or `style`. One import:

```tsx
import { Part } from "@plugins/primitives/plugins/css/plugins/surface-parts/web";
```

| Surface | Slots (props) |
| --- | --- |
| `Part.Pane` | `toolbar` (0..n bars), `footer` (0..n bars), `layout`: `flow` \| `reading` \| `fill`. The child of a `PaneChrome` left at its default inset; the header stays `PaneChrome`'s |
| `Part.Panel` | `header`, `toolbar` (0..n), `footer` (0..n). Popover, menu, dialog, sheet, sidebar: the host floats and sizes it |
| `Part.Card` | `title`, `actions`, `collapsible`, `media`, `toolbar`, `footer` |

A bar prop takes one node, or an array for several stacked bars.

| Content part | Sits on | Props |
| --- | --- | --- |
| `Part.Section` | label on `text`; adds no inset | `label`, `count`, `actions`, `collapsible` |
| `Part.Rows` / `Part.Row` | row box on `fill`, content on `text` | Rows: `lead`. Row: `icon`, `hint`, `trailing`, `selected`, `onSelect` |
| `Part.Disclosure` | row on `fill`, body on `label` | `label`, `hint`, `initial` |
| `Part.Facts` | `text`; with `ruled`, item boxes on `edge` | `items`, `ruled` |
| `Part.Rule` | `edge` | none |
| `Part.Full` | `edge` | none |
| `Part.Strip` | box on `edge`, content from `text`, scrolls sideways | none |
| `Part.State` | `text`, or centred | `tone`, `centred` |
| `Part.Callout` | `text` | `tone`, `actions` |
| `Part.Option` | `text` | `title`, `description`, `trailing`, `selected`, `onSelect` |
| `Part.Timeline` | node rail in the lead cell, content on `label` | `items` |

Content the list does not know (a bare `<Input>`, a paragraph, your own
component) goes straight in a body and lands on `text` by doing nothing.

## The edges, and how they are produced

A region (a surface's body) has three edges: `edge` (its box), `fill` (where a
row's hover fill starts), `text` (where content starts). A fourth, row-local
edge, `label`, is where a row's label starts after its lead cell (`Rows lead`,
`Disclosure`, `Timeline`).

Mechanism (`web/internal/parts.css`): **pad and step out**. The region pads to
`text` and declares two registered lengths, `--part-out-fill` and
`--part-out-edge`. A part on `fill` or `edge` steps out by them. A box between
the region and the part whose content edge is not the region's must reset both
to 0, or the part overhangs it. What resets today:

- every `@utility` in ui-kit's `app.css` that pads on the inline axis (the
  `surface-parts:padders-reset` check fails on one that does not). A one-sided
  padder (`pl-*`) resets both sides; a zero padder (`p-none`) resets nothing;
- scrollers and clips: `Scroll`, `Clip`, `ScrollArea`'s viewport,
  `OverlayPanel`'s scrolling body, the sidebar's content (`part-reset`);
- layout primitives whose cells do not span them: a row `Stack` (so `Cluster`
  and `Inline`), `Line`, `Grid`, `Center` (`part-reset`).

What does **not** reset, so a part below it steps out of the wrong box: padding
written in raw CSS (a plugin's own `.css`, a `style` object, a primitive's
internal class), an inline margin, a `max-width` column, a side border.

The two distances are the surface's skin (tokens that exist today): a panel is
`space-xs` + `padRowX`, a pane 0 + `documentPadX`, a card `padCard` less the row
pad + the row pad.

## Rules that are not obvious

- **A pane and a panel scroll their body, not themselves.** The bars are fixed
  around a `Scroll`; the region is a box inside it. So a `<Sticky>` child of a
  body pins directly under the bars, and the bars reserve the body's scrollbar
  gutter (`scrollbar-gutter: stable`): with a classic scrollbar, bars and body
  end on one edge.
- **`Part.Pane` is a second scroller inside `PaneChrome`'s `PaneScroll`**, which
  then never scrolls. Whether it should replace `PaneScroll` is a pilot
  decision.
- **A `Full` is the pane-edge floor again.** Inside it no rail is published and
  `--pane-inset` is the distance it stepped out by, so an unmigrated DataView or
  `Loading` skeleton on `edge` keeps the surface's gutter, exactly as in a pane
  body today. A `fill` body is the same state.
- **A region is a paid rail region** for unmigrated children on `text`: a
  `rail-follow` band adds nothing, a `rail-bleed` reaches the edge.
- **A row under a padder has no inline padding** (its text stays level with the
  loose text beside it; its fill does not leave the padder).
- **`reading` makes the body's scroller an inline-size container**, which is
  also the containing block of a `position: fixed` descendant that is not
  portaled.
- **No part pins.** A sticky band that must mask edge to edge is not in the
  list; `surface-parts/sticky` shows the old rail's `rail-bleed` doing it.
- **Wide content in a `Full`** overflows the Full; it does not widen it. A panel
  body then scrolls sideways; a pane body cuts it (a wide table goes through
  `data-table`'s own sideways path).

## Exhibits

Measured by `./equin check layout-geometry`; look at one with
`./equin run plugins/plugin-meta/plugins/exhibits/e2e/exhibit-shot.ts --id surface-parts/<name>`.
Geometry assertions are mostly about x: check a screenshot too.

- Proofs (`exhibits/internal/proofs.tsx`): `traps`, `wrappers`, `label-edge`,
  `nested-scroller`, `wide-full`, `classic-scrollbar`, `sticky`, `sticky-text`,
  `virtual-rows`, `virtual-rows-scrolled`, `rail-on-edge`, and the four
  `region-*` exhibits (the harness's own child kit in each body).
- Recipes (`exhibits/internal/recipes.tsx`), to copy: `recipe-detail`,
  `recipe-canvas`, `recipe-reading`, `recipe-card-grid`, `recipe-chat`,
  `recipe-form`. The record-list recipe needs the live app:
  `exhibits/recipe-record-list` (in `plugin-meta/exhibits`).
- The real DataView and `Loading` in a region, on both placements:
  `exhibits/in-surface-parts`, measured on a build by
  `./equin run plugins/plugin-meta/plugins/exhibits/e2e/surface-parts-compat.ts`.

<!-- AUTOGENERATED:BEGIN — do not edit; regenerated by `./equin build` -->

## Plugin reference

- Description: No app uses it yet (research/2026-11-27-global-surface-parts.md): the closed list of surfaces and content parts, none of which can state an inset. Surfaces — Part.Pane (a pane's body: toolbar, footer, layout flow | reading | fill), Part.Panel (popover, menu, dialog, sidebar: header, toolbar, footer), Part.Card (title, actions, collapsible, media, toolbar, footer) — own their bars and their body's three edges (edge, fill, text). Content parts — Part.Section, Rows, Row, Disclosure, Facts, Rule, Full, Strip, State, Callout, Option, Timeline — each sit on one edge, take no className and no padding prop, and nest without adding an inset. The body pads to text; a part on fill or edge steps out by the region's own distance, which every padding utility and scroller resets.
- Web:
  - Uses:
    - `primitives/collapsible.CollapsibleChevron`
    - `primitives/collapsible.FoldMotion`
    - `primitives/collapsible.useCollapsible`
    - `primitives/css/scroll.Scroll`
    - `primitives/css/text.Text`
    - `primitives/row-actions.RowActions`
  - Exports (types):
    - `PaneLayout`
    - `PartBars`
    - `PartCalloutProps`
    - `PartCardProps`
    - `PartDisclosureProps`
    - `PartFact`
    - `PartFactsProps`
    - `PartFullProps`
    - `PartOptionProps`
    - `PartPanelProps`
    - `PartPaneProps`
    - `PartRowProps`
    - `PartRowsProps`
    - `PartSectionProps`
    - `PartStateProps`
    - `PartStripProps`
    - `PartTimelineItem`
    - `PartTimelineProps`
  - Exports (values): `Part`
- Cross-plugin:
  - Uses tokens: 25 vars — full list in [REFERENCE.md](./REFERENCE.md)
    - `ui/tokens/density` ×12
    - `ui/tokens/color-palette` ×11
    - `ui/tokens/shape --radius`
    - `ui/tokens/type-scale --measure-reading`

<!-- AUTOGENERATED:END -->
