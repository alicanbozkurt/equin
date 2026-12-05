# surface-parts

The closed list of surfaces and content parts
([`research/2026-11-27-global-surface-parts.md`](../../../../../../research/2026-11-27-global-surface-parts.md)).
Step 1 built them ("As implemented: step 1"); the list was recut on
2026-11-30 after twenty real panes were read against it ("Revision:
2026-11-30"). Places is the first pilot ("As implemented: Places pilot"),
Tasks the second, surfaces only ("As implemented: Tasks pilot").

## What is in use, and what is frozen

Decided on 2026-12-01
([`research/2026-12-01-global-surface-parts-keep-or-cut.md`](../../../../../../research/2026-12-01-global-surface-parts-keep-or-cut.md)):

- **In use**: the three surfaces (`Part.Pane`, `Part.Panel`, `Part.Card`),
  `Part.Full`, a plain `Part.State` and `Part.StandIn`. Real screens are
  built from them.
- **Frozen**: every other content part (`Head` on its own, `Section`,
  `Group`, `Pinned`, `Rows` / `Row`, `Disclosure`, `Facts`, `Rule`, `Strip`,
  `Callout`, `Option`, `Timeline`) and the options no real screen uses
  (`Pane overlay`, `Pane layout="wide"`, `Card maxHeight`, `Card media`,
  `State tone`, `State centred`). **A screen that happens to fit may use a
  frozen part; no app migrates onto them; nothing is added; nothing is
  deleted.** Content inside a surface stays as it is written until the user
  decides to revive or delete them.

## What it is

A closed list of surfaces and content parts, none of which can state an inset
or a vertical distance: no part takes `className`, a padding prop, a gap prop
or `style`. One import:

```tsx
import { Part } from "@plugins/primitives/plugins/css/plugins/surface-parts/web";
```

| Surface | Slots (props) |
| --- | --- |
| `Part.Pane` | `toolbar` (0..n bars), `footer` (0..n bars), `overlay` (chrome floating over the body), `layout`: `flow` \| `reading` \| `wide` \| `page` \| `fill`. A real pane does not write it: `<PaneChrome layout toolbar footer>` renders it, and the pane's children are its body; the pane header stays `PaneChrome`'s. Written directly only where there is no pane (an exhibit's stage) |
| `Part.Panel` | `header`, `toolbar` (0..n), `media`, `footer` (0..n), `skin`: `menu` \| `card`, `layout`: `flow` \| `fill`. Popover, menu, dialog, sheet, sidebar, floating card: the host floats and sizes it |
| `Part.Card` | the head (`title`, `icon`, `hint`, `actions`, `meta`, `collapsible`: `open` \| `closed` \| a held `{ open, onOpenChange }`), `media`, `toolbar`, `footer`, `layout`: `flow` \| `fill`, `maxHeight`: `sm` \| `md` \| `lg`, `ref`. No children: a one-line card. A card in a card is drawn as a well. What `section-card` and `detail-sections` draw |

**The head anatomy** is one shape wherever there is a title: a lead `icon`, the
title, a muted `hint` and `actions` at the end of the line, then `meta`:
lines under the title line, each child one line (a subtitle, a description, a
`<Cluster>` of chips). `Part.Head` and `Part.Card` take exactly these;
`Part.Section` takes `hint` and `actions`. In a `Part.Head` the lead is as
wide as what it holds (a glyph, an avatar, a tile) and the title and the meta
lines start on one edge beside it.

**A bar** (`toolbar`, `footer`; one node, or an array for several stacked bars)
is a strip that does not scroll: its content on `text`, its hairline on `edge`.
Loose content sits on one line and wraps when the bar is too narrow. A block
part placed directly in a bar (a `Head`, a `Card`, a `Callout`) takes a whole
line, so one bar can be a multi-line header, or a card over a composer. A text
field directly in a bar takes the line's spare room. A bar whose content
rendered no DOM at all is not drawn (a slot-fed bar always is: it holds the
slot's own boxes). In a `reading`, `wide` or `page` pane the bars keep to
the column.

| Content part | Sits on | Props |
| --- | --- | --- |
| `Part.Head` | `text` | `title`, `icon`, `hint`, `actions`, `meta`. A page's heading in a body; as a `toolbar` bar it stays put |
| `Part.Section` | label on `text`; adds no inset | `label`, `count`, `hint`, `actions`, `collapsible` |
| `Part.Group` | `text`; adds no inset | none. Blocks that belong together, one tight step apart |
| `Part.Pinned` | box on `edge`, content on `text`; pins to the top of the body it scrolls in | none. The one part that pins |
| `Part.Rows` / `Part.Row` | row box on `fill`, content on `text` | Rows: `lead`. Row: `icon`, `hint`, `trailing`, `selected`, `onSelect` |
| `Part.Disclosure` | row on `fill`, body on `label` | `label`, `hint`, `initial` |
| `Part.Facts` | `text`; with `ruled`, item boxes on `edge` | `items`, `ruled` |
| `Part.Rule` | `edge` | none |
| `Part.Full` | `edge` | none |
| `Part.Strip` | box on `edge`, content from `text`, scrolls sideways | none |
| `Part.State` | `text`, or centred | `tone`, `centred` |
| `Part.StandIn` | nothing of its own: it makes the pane's body `fill` | none. A state in place of a pane's whole body |
| `Part.Callout` | `text` | `tone`, `icon`, `actions` |
| `Part.Option` | `text` | `title`, `description`, `trailing`, `selected`, `onSelect` |
| `Part.Timeline` | node rail in the lead cell, content on `label` | `items` |

Content the list does not know (a bare `<Input>`, a paragraph, your own
component) goes straight in a body and lands on `text` by doing nothing.

## Rhythm

A surface has two vertical steps, both skin (`parts.css`), and no part takes
one as a prop:

- `--part-gap`, between the blocks of a body: a pane `md`, a card `sm`, a
  panel 0 (a menu's rows abut);
- `--part-gap-tight`, inside a group: a Section's label and its content, the
  blocks of a Section, a Group or a Disclosure body, a head's lines (`xs`).

So the way to say "these are closer than those" is structure: put them in a
`Section` (labelled) or a `Group` (not). `Stack gap` is still legal in feature
code for what happens inside your own component; between parts, do not use it.

## Which part for which shape

| The screen has | Use |
| --- | --- |
| A heading with a subtitle, a meta line or chips | `Part.Head` in the body, or as the `toolbar` when it must stay |
| A header strip of several lines, or one that wraps | a bar: it wraps, and a block in it takes a line |
| A footer holding cards and an editor | one `footer` bar: the cards, then the editor |
| Something that must stay visible while the body scrolls | `Part.Pinned` in the body (it masks edge to edge); or a bar |
| A jump button, a progress card, a scrim over the body | `Part.Pane overlay`, each piece in a `<Pin>` |
| A card holding a table, a DataView, code, a tree | `Part.Card layout="fill"` |
| A card whose content must not grow past a height | `Part.Card maxHeight` |
| A box inside a card | `Part.Card` again: it is drawn as a well |
| A card with a header and nothing else | `Part.Card` with no children |
| A notice whose text starts past an icon | `Part.Callout icon` |
| A dashboard or a detail that should not run the width of a large window | `Part.Pane layout="wide"` |
| A pane that is a page: a heading over lists or cards, in one centred column on a wider inset than a pane of cards | `<PaneChrome layout="page">`: the column's max width and insets are the app theme's, the pane states no number |
| An empty, loading or failed state in a `fill` pane | `Part.State`: it stands on `text` there too |
| A loading, failed or missing state in place of a pane's content (`Loading`, a `Placeholder`, an error block) | `Part.StandIn` around it, where the content would be |
| A notice with several buttons | `Part.Callout actions`: they wrap, and drop under the text |
| Cards whose open state a host remembers | `Part.Card collapsible={{ open, onOpenChange }}` |
| A hero, a device frame, a canvas' own geometry, a marketing band | a local part (below) |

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

The two distances are the surface's skin: a panel is `space-xs` + `padRowX`
(density tokens); a pane and a card read the surface-parts token group (below).

## The look comes from the app: the token group

`Part.Pane` and `Part.Card` take every distance, height, radius and fill from
[`ui/tokens/surface-parts`](../../../../../ui/plugins/tokens/plugins/surface-parts/CLAUDE.md)
(`--part-pane-*`, `--part-card-*`), which an app's theme overrides. Each default
is what real screens drew before the parts (the section card; Tasks' panes), so
adopting a part changes no pixel, and an app that looks different keeps its
look through its theme, never through a prop or a fork of the part. A
difference a token cannot carry (a different anatomy, not a different number)
is not a skin: it stays its own component (`section-card`'s `inspector`
chrome).

Type is not in the group: the Card's title is the app's `SectionHeaderRow`
title (body, semibold), and the type-scale rule forbids a per-component type
token.

## Feature code writes no spacing: the lint

`surface-parts/no-spacing-in-feature` (`lint/`): outside `plugins/primitives`
and `plugins/ui` (which exempt themselves), a file states no inset: no padding
or margin class, no `space-x/y-*`, no `rail-*`, no `<Inset>`, no
`insetClass()` / `railClass()`, no `padding*` / `margin*` key in a `style`
object. `gap` stays. Its stylesheet half is the check
`surface-parts:no-spacing-in-feature-css`: a plugin's own `.css` declares no
padding or margin.

Three ways through, in this order:

1. **Build the screen from parts.** Content the parts do not know goes straight
   in a body.
2. **Declare a local part.** A shape the list lacks is a component of its own,
   in a file of its own, exempted in the plugin's `exempt/index.ts` with
   `kind: "local-part"` and `part: "<Name>"` (for both rule ids when it has a
   stylesheet). `./equin exempt list --local-parts` is the census: the same
   shape in two apps is a candidate for the list, in three it is promoted.
3. **Debt, for an app not migrated yet.** Each such app carries one
   `kind: "debt"` entry for its whole directory (generated 2026-11-30, 63 of
   them, all naming task-1795999952-4462c1). Inside it nothing is linted, so
   work in an unmigrated app is unaffected. `surface-parts:debt-only-shrinks`
   refuses a `debt` or `sanctioned` entry for these rules that covers anything
   the merge base with `main` did not exempt: an entry may be narrowed, moved
   into a child plugin's manifest or deleted, never added or widened. A
   migration narrows its app's entry to the files that still state an inset
   and says what they are (Tasks and the rollout batches), or
   deletes it when none is left (nothing reports a leftover one for the lint
   rule: remove it by hand).

So a **new** app or top-level plugin has no debt entry and is linted from its
first file.

Not seen by the rule (each a way an inset still gets written, to close as
primitives move onto parts): a class that pads without a padding name (`cp-*`,
`menu-field`), a spacing prop of a primitive (`<Card padding>`,
`<PopoverContent padding>`, `<PaneChrome inset>`), a `style` object not written
inline, a class built from a template. A per-site `eslint-disable` of the rule
is counted nowhere: do not use one, declare a local part.

## Rules that are not obvious

- **A pane and a panel scroll their body, not themselves.** The bars are fixed
  around a `Scroll`; the region is a box inside it. So a `<Sticky>` child of a
  body pins directly under the bars. A panel's bars reserve the body's
  scrollbar gutter (`scrollbar-gutter: stable`): with a classic scrollbar, bars
  and body end on one edge. **A pane reserves none** (`auto`), as every pane
  body before it: a classic scrollbar takes its width only while the body
  scrolls.
- **A Card's head is the app's section header row** (`SectionHeaderRow`,
  `variant="title"`): the whole head line is the fold trigger, with the row's
  hover fill, focus ring and lead chevron; a card that does not fold keeps the
  chevron's box when it has no body (a one-line card) so stacked titles line
  up. `hint` and `actions` sit at the end of that row at control size `sm`.
- **A Card's body is a column with the card's gap between its children.** A
  host that takes arbitrary content (`section-card`) wraps it in one box so the
  content's own rhythm is the only one.
- **A state that stands in for a pane's body is a `Part.StandIn`.** `Loading`,
  a `Placeholder`, an error block pay the pane edge themselves (they follow
  the rail); in a `flow` pane's region they would be inset twice. A
  `<Part.StandIn>` written where the content would be gives the pane a `fill`
  body while it is there, whatever the pane's `layout` (the region's
  `:has(> .part-stand-in)` rule), so a pane states its content's layout once
  and switches nothing by hand. It is no box (`display: contents`) and must
  be the body's one DOM child (through components and fragments, not
  through an element, and with nothing beside it): anywhere else it throws,
  so a component that renders one can only be hosted by a pane on the part. A state inside the content (a
  loading card) is not a stand-in. Forgetting it around a state costs the
  state the region's block padding on top of its own; it does not break the
  pane.
- **A panel's `skin` is its surface kind, not a spacing knob.** `menu` (the
  default) keeps the panel pad around the body; `card` is a floating detail
  card (a record's card over a canvas: the Places place card) and keeps the
  card pad around the body and its footer, like a `Part.Card`. A panel's
  `media` is one block edge to edge at the top of the body, scrolling with it
  (a hero). Its header bar is the way back from the card: a thin line (the
  `2xs` step around one quiet button on both axes, so the button's label
  lands on the card's text edge), not a toolbar. Recipe:
  `surface-parts/recipe-floating-card`.
- **A panel whose body is one list is `layout="fill"`**, as a card's: no
  inset on either axis, so a DataView starts on the header's hairline and
  ends on the footer's, and keeps the panel's gutter itself. A `Full` in a
  `flow` panel still has the panel pad above and under it.
- **A panel's body is kept across a reload under where the surface is
  written.** The build stamps `keep` on every `<Part.Panel>` (and on a
  hand-written `<Part.Pane>`, an exhibit's) (scroll's `vite/` stamp), as it
  does on a `<Scroll>`: two panels on one screen are two kept scrollers, not
  one shared site. A real pane's body is kept under the name every pane body
  has (below).
- **A pane on the part is `<PaneChrome layout>`, one spelling**: `PaneChrome`
  renders the `Part.Pane` itself and no `PaneScroll`, so a pane cannot be on
  the part without its scroller. The pane's kept scroll offset (under the
  name every pane body has, `pane`, so a pane moving onto the part keeps its
  reader's place), a DataView's pinned toolbar and windowed rows all hang on
  the part's own `Scroll` (Tasks' panes and the first rollout batch; the
  other apps' panes are untouched). `layout` excludes `inset`,
  `floatingHeader`, `header="card"` and
  `PaneChrome`'s `overlay` (type errors). A `<Part.Pane>` written by hand is
  a lint error (`surface-parts/no-part-pane-in-feature`): in a pane's body it
  is a second scroller inside the pane's own. Only `PaneChrome` and a stage
  with no pane (an exhibit) write one, under a sanctioned exemption. A
  `<PaneScroll>` under a `layout` pane would claim the same kept name: do not
  nest one.
- **A `Full` is the pane-edge floor again.** Inside it no rail is published and
  `--pane-inset` is the distance it stepped out by, so an unmigrated DataView or
  `Loading` skeleton on `edge` keeps the surface's gutter, exactly as in a pane
  body today. A `fill` body is the same state.
- **A region is a paid rail region** for unmigrated children on `text`: a
  `rail-follow` band adds nothing, a `rail-bleed` reaches the edge.
- **A row under a padder has no inline padding** (its text stays level with the
  loose text beside it; its fill does not leave the padder).
- **`page` is the layout of a pane that is a page**, and it takes no
  number: the column's max width (its box, side inset included), its side
  inset and its block padding are `partPageMaxW`, `partPagePadX`,
  `partPagePadTop`, `partPagePadBottom` of the app's theme (defaults 1180px
  and 24px on every side). One layout, not a density scale and not a width
  prop: panes of one app that disagreed join the app's value. The region is a
  paid rail region like `flow`'s, so a DataView in it stands on the column's
  edge (under a hand-written `px-xl` column it paid the pane edge a second
  time). A state in place of the body is a `Part.StandIn`, as in `flow`.
- **`reading`, `wide` and `page` make the body's scroller and each group of bars an
  inline-size container**: the containing block of a `position: fixed`
  descendant that is not portaled, and the nearest container of an unnamed
  `@container` query or `cq*` length inside.
- **A card's level counts from the nearest pane or panel**: a card in a
  popover opened from a card is a card, not a well.
- **A folding card needs a title** (the header is the trigger); without one
  `collapsible` does nothing.
- **`Part.Pinned` is the part that pins.** Its box steps out to `edge` and pads
  back, and it masks with `--chrome-mask` (a card publishes its own). It pins
  at the top of the nearest scroller: a pane's or a panel's body, or a bounded
  card's. Two in one body hand off: the later one covers the earlier.
- **A block in a bar takes a line only as the bar's direct child.** Inside a
  wrapper (a slot item's box, a `Stack`) it is one cell of the line like any
  other content.
- **A bar wraps.** Content that must stay on one line whatever the width goes
  in a `<Line>`.
- **A card's level is its nesting**, not a prop: wells and cards alternate.
- **A bounded or `fill` card clips** on its rounded corners (`overflow: clip`);
  any other card does not, so a focus ring inside it is never cut.
- **Wide content in a `Full`** overflows the Full; it does not widen it. A panel
  body then scrolls sideways; a pane body cuts it (a wide table goes through
  `data-table`'s own sideways path).

## Exhibits

Measured by `./equin check layout-geometry`; look at one with
`./equin run plugins/plugin-meta/plugins/exhibits/e2e/exhibit-shot.ts --id surface-parts/<name>`.
Geometry assertions are mostly about x: check a screenshot too.

- Proofs (`exhibits/internal/proofs.tsx`): `traps`, `wrappers`, `label-edge`,
  `nested-scroller`, `wide-full`, `classic-scrollbar`, `sticky` (a `Pinned`
  band under two toolbars), `sticky-text`, `virtual-rows`,
  `virtual-rows-scrolled`, `rail-on-edge`, the four `region-*` exhibits (the
  harness's own child kit in each body), and the revision's: `head`, `bars`,
  `card-body`, `rhythm`, `wide`, `page` and `page-narrow`, `state-in-fill`,
  `overlay`.
- Recipes (`exhibits/internal/recipes.tsx`), to copy: `recipe-detail`,
  `recipe-detail-cards` (a detail pane built from slot contributions: a Head
  over a stack of Cards), `recipe-canvas`, `recipe-floating-card`, `recipe-reading`,
  `recipe-card-grid`, `recipe-chat`, `recipe-form`. The record-list recipe
  needs the live app: `exhibits/recipe-record-list` (in `plugin-meta/exhibits`).
- The real DataView and `Loading` in a region, on both placements:
  `exhibits/in-surface-parts`, measured on a build by
  `./equin run plugins/plugin-meta/plugins/exhibits/e2e/surface-parts-compat.ts`.

<!-- AUTOGENERATED:BEGIN — do not edit; regenerated by `./equin build` -->

## Plugin reference

- Description: The closed list of surfaces and content parts, none of which can state an inset or a vertical distance (research/2026-11-27-global-surface-parts.md). Surfaces — Part.Pane (a pane's body, rendered by PaneChrome's layout prop: toolbar, footer, overlay, layout flow | reading | wide | page | fill), Part.Panel (popover, menu, dialog, sidebar, floating card: header, toolbar, media, footer, skin menu | card, layout flow | fill), Part.Card (a head, media, toolbar, footer, layout flow | fill, maxHeight; a card in a card is a well) — own their bars and their body's three edges (edge, fill, text). A bar wraps, holds block parts on lines of their own and keeps to a reading pane's column. Content parts — Part.Head (a lead beside a title line and meta lines), Section, Group, Pinned (the band that pins), Rows, Row, Disclosure, Facts, Rule, Full, Strip, State, StandIn (a state in place of a pane's whole body), Callout, Option, Timeline — each sit on one edge, take no className and no padding prop, and nest without adding an inset. The body pads to text; a part on fill or edge steps out by the region's own distance, which every padding utility and scroller resets. Rhythm is two steps per surface (between a body's blocks, inside a group), never a prop.
- Web:
  - Uses:
    - `primitives/collapsible.CollapsibleChevron`
    - `primitives/collapsible.FoldMotion`
    - `primitives/collapsible.useCollapsible`
    - `primitives/css/row.SectionHeaderRow`
    - `primitives/css/scroll.Scroll`
    - `primitives/css/scroll.ScrollKeep`
    - `primitives/css/sticky.Sticky`
    - `primitives/css/text.Text`
    - `primitives/css/ui-kit.ControlSizeProvider`
    - `primitives/css/ui-kit.SidewaysScrollProvider`
    - `primitives/row-actions.RowActions`
    - `primitives/select-scope.selectScopeProps`
  - Exports (types):
    - `CardLayout`
    - `CardMaxHeight`
    - `PaneLayout`
    - `PanelLayout`
    - `PanelSkin`
    - `PartBars`
    - `PartCalloutProps`
    - `PartCardProps`
    - `PartDisclosureProps`
    - `PartFact`
    - `PartFactsProps`
    - `PartFoldState`
    - `PartFullProps`
    - `PartGroupProps`
    - `PartHeadProps`
    - `PartOptionProps`
    - `PartPanelProps`
    - `PartPaneProps`
    - `PartPinnedProps`
    - `PartRowProps`
    - `PartRowsProps`
    - `PartSectionProps`
    - `PartStandInProps`
    - `PartStateProps`
    - `PartStripProps`
    - `PartTimelineItem`
    - `PartTimelineProps`
  - Exports (values): `Part`
- Cross-plugin:
  - Uses tokens: 48 vars — full list in [REFERENCE.md](./REFERENCE.md)
    - `ui/tokens/surface-parts` ×25
    - `ui/tokens/color-palette` ×12
    - `ui/tokens/density` ×9
    - `ui/tokens/shape --radius`
    - `ui/tokens/type-scale --measure-reading`
  - Imported by:
    - `apps/deploy/deployments`
    - `apps/events/sources`
    - `apps/places/places-map`
    - `auth`
    - `backup`
    - `debug/mcp-tools`
    - `primitives/pane`
    - `primitives/section-card`
    - `tasks/automations`
    - `tasks/decisions/inbox`
    - `tasks/supervisor-roles/pane`
    - `tasks/supervisor-roles/spend`
- Exemptions:
  - Exempted by:
    - `active-data` (1 debt)
    - `apps-core` (1 debt)
    - `apps/agent-manager` (1 debt)
    - `apps/browser` (1 debt)
    - `apps/chord` (1 debt)
    - `apps/deploy` (23 debt)
    - `apps/desktop` (1 debt)
    - `apps/events` (2 debt)
    - `apps/file-explorer` (1 debt)
    - `apps/home` (1 debt)
    - `apps/isle` (1 debt)
    - `apps/mail` (1 debt)
    - `apps/pages` (16 debt)
    - `apps/places` (0 debt)
    - `apps/plugin-studio` (6 debt)
    - `apps/prototypes` (1 debt)
    - `apps/sonata` (1 debt)
    - `apps/website` (1 debt)
    - `auth` (3 debt)
    - `backup` (1 debt)
    - `build` (5 debt)
    - `code-explorer` (1 debt)
    - `companions/menu-bar` (1 debt)
    - `companions/panel` (1 debt)
    - `config_v2` (7 debt)
    - `conversations` (75 debt)
    - `debug` (52 debt)
    - `fields/date` (1 debt)
    - `fields/formatted-text` (1 debt)
    - `fields/json` (1 debt)
    - `fields/multiline-text` (1 debt)
    - `fields/reorder-tree` (1 debt)
    - `fields/secret` (1 debt)
    - `framework/browser-server` (1 debt)
    - `framework/web-core` (1 debt)
    - `hints` (1 debt)
    - `history` (1 debt)
    - `infra/attachments` (1 debt)
    - `infra/background` (1 debt)
    - `infra/claude-cli` (1 debt)
    - `infra/events-test` (1 debt)
    - `integrations/youtube` (1 debt)
    - `layouts/miller` (1 debt)
    - `map` (1 debt)
    - `media/player` (1 debt)
    - `network/live` (1 debt)
    - `page` (1 debt)
    - `plugin-meta/exhibits` (1 debt)
    - `plugin-meta/facets` (1 debt)
    - `plugin-meta/plugin-view` (1 debt)
    - `primitives` (0 debt)
    - `reorder` (1 debt)
    - `reports` (1 debt)
    - `review` (6 debt)
    - `screenshot` (1 debt)
    - `search` (1 debt)
    - `shell` (1 debt)
    - `stats` (1 debt)
    - `tag-tree` (1 debt)
    - `tasks` (14 debt)
    - `ui` (0 debt)
    - `wish` (1 debt)

<!-- AUTOGENERATED:END -->
