# Content parts: shared structure, per-app look

2026-12-04, task-1796407534-ieuitl. Design only: nothing is built in the app and no app pixel changes. Follows [`2026-11-27-global-surface-parts.md`](2026-11-27-global-surface-parts.md) and [`2026-12-01-global-surface-parts-keep-or-cut.md`](2026-12-01-global-surface-parts-keep-or-cut.md), and answers the question the user's decisions D3 and D6 left open.

**Follow-up, 2026-12-05:** the four behaviours and the three distances this re-score pointed to were designed and scored in [`2026-12-05-global-content-behaviours-three-distances.md`](2026-12-05-global-content-behaviours-three-distances.md).

**Re-scored on 2026-12-04 against fifty real panes: the five structures do not describe them and the stop condition is hit. See "Re-score: 2026-12-04" at the end before acting on the recommendation.**

Prototype: `proto-1796407814-ts7j7s` (variants under "The test"). An independent agent reviewed a first draft against the code; "Review findings" at the end says what it changed.

## Context

The user's direction (D3): apps share the same primitives, so behaviour and placement are the same everywhere, and an app can fully customise the look of any part.

The content parts in `primitives/css/surface-parts` (`Section`, `Rows` / `Row`, `Facts`, `Callout`, `Option`, `Timeline`, `Disclosure`, …) do the opposite. Each one fixes structure, type and distance together, so a screen fits one only if the screen is allowed to change:

- Places pilot: no content part fit a site without a visible change; 11 local parts hold the app's padding.
- Tasks pilot: the two surfaces took their look from 21 theme tokens and landed on about ten apps with no visual change. Tasks' content still states spacing in 14 files.
- Twenty panes read in full: 5 fit, before and after the list grew from 15 to 18 parts.

The content parts are frozen (D1) until this is answered.

## Recommendation

1. **Five content structures instead of eleven content parts**: `Section`, `Group`, `List`, `Row`, `Note`. A structure fixes its slots, their order, the placements it allows and its behaviour. It states no distance, fill or type.
2. **The look is the app's theme**, through what the theme engine already has: tokens, enumerated tokens, type-role picks, sub-themes. No new mechanism.
3. **A token cannot move a piece. An enumerated token can choose between placements the structure declares**, and only those. That is the answer to the Sonata case, with low confidence until it is built.
4. **The frozen parts are replaced, not grown.** No app uses them (0 JSX sites outside the plugin).
5. **The prototype supports the direction and does not yet prove it.** Both real screens are redrawn from one stylesheet of structures, within 4px (Tasks) and 9px (Places) of main, and each takes the other app's look. But it covers one screen per app, and the Tasks screen it redraws holds none of Tasks' spacing debt. Before building: re-score the twenty panes against the five structures (cheap, a reading).

## What the two screens are made of

Measured on main on 2026-12-04 (element boxes and computed styles, 1400px wide).

| Shape on screen | Places place card | Tasks task detail |
|---|---|---|
| A row: something leading, a body, something at the end | Facts: a 20px icon, the fact (one or two lines), a copy button or a link. 40px, ruled, rows abut. One folds a body out under its text | Fields: a caption label, the value, `Hold` / `Drop task` at the end. As tall as their content, unruled, 16px apart |
| A heading | The pin, the name (20/28 semibold), three meta lines | The title (20/28 semibold), no lead |
| A labelled block | `Photos` with `See all 10` at the end; `TAGS` over chips | `NOTE FOR THE AGENT` over a field; each card's head (`Triage`, `Not triaged` at the end) |
| A note | A warm slip: quote icon, the user's words. 4/8px, radius 10 | (A warning box exists in the triage card, 8/12px, radius 9; not on screen in the state captured) |
| Blocks a step apart | 16px between blocks, 4px label to content | 16px in the Task card, 12px in Triage, 8px paragraph to button, 4px label to field |

The two apps draw the same shapes with different numbers, rules and type. The shapes recur; the looks do not.

## Where the line falls

**Structure: shared and fixed.** An app's theme cannot change it and feature code cannot state it.

- Which slots a structure has, and their reading order.
- The placements a structure allows for a piece. Where a structure allows more than one, the list is closed and declared by the structure (table below). A theme picks one; it cannot add one.
- That a row's title and its lines share one edge, and `trailing` ends the line.
- Behaviour: the trigger of a fold, keyboard and focus, `aria`, hover and selected states, what truncates, touch floors (`touchMin` on height tokens).
- No part takes `className`, a spacing prop or `style` (as today).

**Look: the app's theme.**

- Distances: insets, gaps, row heights.
- Radius, fills, borders and rules (width 0 means none), shadows.
- Type: which step of the type scale a slot uses, never a size.
- One of the placements a structure declares.

| Structure | Slots, in order | Placements the structure declares (a theme picks one) | A theme may set | A theme may not |
|---|---|---|---|---|
| **Row** | `lead` · body (`title`, then lines) · `trailing`; `detail` folds out under the body | None. The fold mark of a row is at the end, always (a row's lead is taken by its icon or label; the frozen `Disclosure` put the mark in the lead and had no lead) | Min height, block padding, lead gap, lead colour and type step, hover and selected fill, radius, inline padding under a fill | Reorder slots; put `trailing` under the body; start lines on another edge than the title; change what the trigger is |
| **List** | Rows | Lead track: each row's own width, or one column for the list | Gap between rows, rule width and colour | Rule some rows and not others; indent a row |
| **Row as a heading** (`role="heading"`) | Same slots | None | Title type step, lead gap, line gap | Put the lead above the title; centre it |
| **Section** | Head: title · `hint` · `actions`; body. `level`: `title` or `label` | Fold mark: before the title, or at the end of the head | Title and label type steps, label gap, title tone open and closed | Move `actions` to the start; make only the mark the trigger |
| **Group** | Blocks | None | The tight step | |
| **Note** | `icon` · body · `actions`; `tone` from a closed list | None | Padding, radius, border width, fill and edge strength, the colour of each tone, min height | Per-tone radius or border; put the icon above the text |
| A body's rhythm | Blocks | None | Block gap per surface (`partPaneGap`, `partCardGap` exist), tight gap, label gap | A gap per pair of blocks |

Honest about the line: a "placement" is a piece on another side, which the first draft called both structure and look. It is structure that the app selects. Two exist (fold mark side, lead track), each because two real screens differ on it: Sonata's inspector and the section card; Tasks' own header fields (each label its own width) and its settings rows (a fixed label column, `setting-row.tsx`). A third must come from a real screen, like a new part would.

A multi-line option row is a `Row` with lines, `trailing` and `selected` / `onSelect`. A facts list is a `List` of rows whose lead is an icon or a label. They are not separate structures.

## The mechanism: the theme engine, as it is

| Need | Mechanism | Precedent on main |
|---|---|---|
| A number or a fill | A token in a group; the app's theme sets it with `group.fragment(…)` | `ui/tokens/surface-parts`: 21 tokens, no visual change across about ten apps |
| One of a structure's placements, or a rule on or off | An **enumerated token** (`values: […] as const`, typed, a select in the customizer) | `ui/tokens/data-view` has 13 (`toolbarPillSurface`, `groupHeaderStyle`, …), read by `@container style()` (`pills-toolbar.tsx`, `group-header.tsx`). All are a skin or show / hide. **None moves a slot: that use is new** |
| Type per slot, inside the scale | A **role pick**: enumerated tokens (rung, emphasis, family) read by `<Text pick>` | General (`RolePart`): used by data-view, pane-title, Places and the settings card. Stays on the closed ladder |
| A region of an app that looks unlike the rest of it | A **sub-theme**: a few token values a region wears over the app's theme (`defineSubTheme`, contributed through `ThemeEngine.SubTheme`) | The website's page type scale, the media player, the file preview |

A new token group, `ui/tokens/content-parts`, with a customizer child like the surface group's. Size: about 50 to 60 tokens (each typed slot is up to three role-pick tokens; about six typed slots; the rest are distances and fills). Defaults are one neutral look; an app overrides what differs.

Two cautions from the code:

- A style query has a cost: `role-pick.ts` records that it made a picked text about 1.5 times as expensive to style. Rows are drawn at list scale. Where CSS can read the token as a plain value (an `order`, a track size), do that, as the prototype does for the fold mark. Use a style query only where it cannot, and measure a long list before shipping.
- `PaneChrome` forwards a sub-theme to a floating header only (`headerTheme`), and not at all under `inset="part"`. A sub-theme on a pane body or on a region inside a card is a `<Theme>` wrapper that does not exist as a part yet.

**What a token cannot do, and what covers it** (the seven findings of the Tasks pilot):

| Finding | Answer |
|---|---|
| 1. Sonata's inspector | Partly a look: the fold mark at the end (placement), the title's tone open and closed (two colours), no frame (border 0, transparent fill, radius 0), the rule under each section (a rule token), the header's asymmetric inset (two tokens). **Not a look**: its body opens a rail region (`rail-x-lg`), and the gap and inset of the stack belong to `detail-sections`, the host. So the inspector becomes a sub-theme only once its host draws parts. Low confidence; the first thing to build as an exhibit |
| 2. Two panes of one app want two insets | A sub-theme on that pane, through the wrapper above |
| 3. A state pays its own edge | Not a look question: the pane task (task-1796407517-u7ohyc) |
| 4. A card's gap token does nothing around arbitrary content | It works once the body is structures: the prototype's Task card body is a heading and a list, spaced by the card gap |
| 5. Type belongs to the row | Role picks |
| 6. A floating or card header over a `Part.Pane` | Not content: the pane task |
| 7. A nested section card is a well | Tokens for the well (fill exists; border, radius, inset to add); not drawn in the prototype |

**Variation inside one app is the weak point.** It is larger than the first draft said. Places alone draws four row looks: ruled 40px facts (`FactRow`), card-sized padded rows with a radius and a hover fill (`ResultRow`), a dense line (`ResultRowItem`), a bordered summary (`FoldSummaryLine`). Its notes have three tones, one with a border and a larger radius. Tasks draws header fields and, elsewhere, ruled padded settings rows.

One look per app does not hold these. What I propose, in order, and what I am not sure of:

1. **Record lists are not this design.** Search hits and picks are domain records: they are DataView rows, whose look has its own token group already. That takes `ResultRow`'s list form out.
2. **`List` gets one closed, semantic prop, `kind`: `fields` or `items`**, each with its own token values. `fields` are the facts of one record (the place card, the task header). `items` are things you pick or act on (options, results outside a DataView), where rows are padded under a fill. Two kinds, because the two differ in what the row is for, not in a number.
3. **A sub-theme** for a region that still differs (a dense transcript list).
4. **Local** for what is left (`FoldSummaryLine`).

Risk: `kind` is the first step of the path the recut took (a variant per misfit). The guard is the same as for placements: a new kind needs two apps. If the re-score of the twenty panes asks for a third kind, the row is the wrong cut and this design should stop there.

## The structures: keep, merge, drop

| Today (frozen) | Becomes | Why |
|---|---|---|
| `Rows` / `Row`, `Facts`, `Option`, `Disclosure`, `Head` | **`List` / `Row`** | All five are "lead, body, trailing" with a different fixed look. The miss every test named ("a row that is not one line of text") is the gap between them |
| `Section` | **`Section`** (one head anatomy, already shared with `Card`); gains `level` | The recut made them one anatomy |
| `Group` | **`Group`** | Kept |
| `Callout` | **`Note`** | Same slots; box and tones become look. The tone list gains `accent` and `neutral` |
| `Timeline`, `Strip` | **Dropped** | `Strip`: no use in any test. `Timeline`: one of the first twenty panes had one, and its items expand, which the part could not do. Revive from that screen as a row with a rail lead |
| `Rule`, `Pinned`, `Full`, `State` | Unchanged | Edge placements, not looks. Out of scope |

Eleven content parts become five structures. `Row` is not small: the real rows need about 13 props (`lead`, `title`, `trailing`, `detail`, `expanded` / `onExpandedChange`, `role`, `selected`, `onSelect`, `highlighted`, `onHover`, an action for the whole row under its own controls, `disabled`, `as`). None is a spacing prop. Whether one part with 13 props is better than five parts with 30 is a judgement; the argument for it is that the five never differed in slots, only in look.

**Shapes from the twenty panes that would still not fit**, by reading: a key at the start with its value at the end of the line (a row whose body is at the end); a static block on the `label` edge with no row above it; expanding timeline items; settings rows with a dimmed state and a top-aligned label (they may belong to the control-panel primitive; not checked).

## Local parts

**The test for "a look or its own shape":** describe it as the slots of a shared structure. If every piece lands in a slot without bending one and behaves as the structure does, it is that structure in the app's look. If a piece has no slot, or sits where the structure declares no placement, it is local.

Applied to Places' eleven local parts (read from their source and call sites, not rebuilt):

| Local part | Verdict |
|---|---|
| `FactRow` | A `Row` in a `fields` list. `FactRowButton` + `FactRowDetail` are `detail` (its `pl-xl` is the label edge) |
| `ResultRow` | Its DataView form (`ResultRowBody`) is DataView content. Its card form needs the whole-row action under its own controls: fits `Row` only with that prop |
| `TintedNote` | A `Note` for two of three tones. The page tone reads Places' own `--place-overlay`, and the slip alone has a border and a larger radius: one of the three changes visibly or stays local. `TintedNoteField` is a leaf |
| `FoldLine` | Two shapes under one name: a `Section` head, and a bordered summary that stays local |
| `PlaceCardHead` | A heading `Row`. The pin standing half on the hero stays local, as the row's `lead` content |
| `MediaPill` | Leaf work (a `Badge` look) |
| `MenuNote` | Goes when menus are panels |
| `PhotoMasonry`, `FilterBox`, `ChipRail`, `PickBarFrame` | Local: their own geometry |

Eleven become six or seven. A local part states what is inside its own box and never a surface distance (the rule of the 2026-12-01 assessment).

Tasks' 14 debt files hold about 25 source lines that state spacing (the pilot counted 37 lint statements: one line can hold several). Classified from the lines, not built: about 8 rows or lists, 3 notes, 2 wells, 3 labels or label indents, 5 a surface's or a bar's distance (the pane task), 3 leaf work.

## The test

`proto-1796407814-ts7j7s`. "Today" is a 2x capture of main. The other two views are HTML drawn from one stylesheet of structures that names no app; each look is one block of token values.

| | Place card | Task detail |
|---|---|---|
| Today (capture of main) | `proto-1796407814-ts7j7s?screen=place-card&view=today` | `proto-1796407814-ts7j7s?screen=task-detail&view=today` |
| Shared structures, own look | `proto-1796407814-ts7j7s?screen=place-card&view=own-look` | `proto-1796407814-ts7j7s?screen=task-detail&view=own-look` |
| Shared structures, the other app's look | `proto-1796407814-ts7j7s?screen=place-card&view=other-look` | `proto-1796407814-ts7j7s?screen=task-detail&view=other-look` |

`slots=on` outlines each structure's slots (lead, body, end) and the body's text edges, so the same boxes can be seen in the same order under both looks.

**What it does not show.** The Tasks screen is three cards (Dependency tree, Task, Triage) whose content is lint-clean on main: it is `Stack` and `gap`, not padding. So it shows that the structures can redraw Tasks' fields, and exercises **none of Tasks' 14 debt files**: no Tasks note, ruled row or well is drawn. Not drawn in either screen: a row's `detail`, `selected`, `highlighted`, an option row, a well, a second tone, an `items` list. The `fields` list and the note are drawn for Places only.

**Differences that remain: Tasks task detail** (every box of the three cards measured in the prototype against main: equal, except):

| Difference | Cause | To remove it |
|---|---|---|
| In Triage, the label and field sit 4px lower; the card is 4px taller | A body has one block gap. Main uses 16px in the Task card and 12px in Triage | Accept (recommended), or set the gap to 12 and move the eight fields up 4px instead |

**Differences that remain: Places place card** (same method):

| Difference | Cause | To remove it |
|---|---|---|
| The name is 9px further left, on the edge of its meta lines | Main draws the name in a ghost text field whose padding insets the text. In a `Row` the title and its lines share one edge | Accept (recommended: it is the alignment the structure exists for), or let the field keep its inset |
| The head is 4px lower | The head is the body's first block (12px body inset above it). On main it lives in the panel's `media` slot with its own 8px, which the pilot's review called a bent slot | Keep it in `media` (keeps the bend) |
| Everything under the head is a further 4px lower (8px in total; the card is 8px taller) | Head to `Photos` is the body's block gap (16px). Main has 12px there and 16px everywhere else | Accept, or a head-gap token |
| `Photos` (body type) and `TAGS` (caption) are two label styles in one card | Kept, as `Section level="title"` and `level="label"` | None needed |

Row heights (40 / 41 / 41 / 40 / 49 / 40px), rules, gaps, the note, the footer bar and every other box measured equal.

**Limits of the prototype, not of the design:** icons, the pin and the stars are approximated; chips are 4px wider than main's; hover, focus and fold are not interactive. The fold mark's side is two plain values in the prototype, on card heads only. The "other look" needs values no real theme has (Places has no section card, Tasks has no floating card); I chose them from each app's nearest values, and set the fold mark at the end in the Places look because Places' own folds put it there. A row's values keep the type the feature gave them (`Stack gap` and `Text` inside a slot stay legal).

## Alternatives rejected

| Alternative | Why not |
|---|---|
| Tokens only (numbers and fills) | Cannot move the fold mark or pick type: Sonata stays a fork, titles stay fixed |
| A closed set of named variants per part, picked per app (`ui/variant-region`) | A variant is a whole fixed look again: one per app, or apps bend to the nearest. `variant-region` swaps components per chrome region through user config, so a variant may change structure, which must not differ. Its closed-set idea is kept as enumerated tokens |
| Headless parts styled by the app (`className`, style slots) | Every app restates spacing; the lint's guarantee is gone |
| Local parts as the normal path (today's Places) | Eleven per small app, structure drifts, padding only moves to exempt files |
| Grow the list by misfit | Tried: 11, 15, 18 parts. The score did not move |
| One standard look for every app | Contradicts D3 |

## Cost

**Before building** (hours, a reading): re-score the twenty panes and the second twenty against the five structures; build nothing if the row asks for a third `kind`.

**Build** (two tasks; the first pilot of each structure will add to it, as both pilots did):

1. `ui/tokens/content-parts` and its customizer; `List` / `Row`, `Section` (`level`, fold mark side), `Note`, wells in `surface-parts`; the `<Theme>` region wrapper; exhibits measured under **two themes** by `./equin check layout-geometry` (same slot order, different distances), including a Sonata-inspector exhibit and a long-list styling cost.
2. Remove `Head`, `Rows`, `Facts`, `Option`, `Disclosure`, `Callout`, `Timeline`, `Strip`; rewrite the `recipe-*` exhibits and their proofs, which are built from them.

No app changes in either; no pixel changes.

**Migrate**, per app: a theme fragment matched to the app's pixels, and the content rewrite, with before/after pairs. Matching the fragment is the new cost: in the Tasks pilot it was most of the work (31 screens compared). Places: 4 or 5 local parts replaced, expected shifts as listed. Tasks: the 14 debt files, shifts unknown (not drawn). Then app by app under task-1795999952-4462c1.

**Risks**

- The row is too general, or `kind` starts a list of variants.
- Token count: 21 + 50 to 60. Mitigated by defaults and the customizer.
- Sub-themes become a named escape hatch. They are contributions (`ThemeEngine.SubTheme`), so a census is possible; none exists.
- Looks drift apart. That is D3's intent; a default look is what an app gets by setting nothing.
- Style-query cost at list scale.

## Open decisions

1. **Adopt "shared structure, the look in the theme"** (tokens, enumerated tokens for declared placements, role picks, sub-themes) (recommended), or keep the content parts frozen.
2. **Re-score the forty panes against the five structures before building** (recommended), or build first.
3. **The remaining differences**: accept the 4px (Tasks) and the 8px and 9px (Places) (recommended), or require zero. Zero costs one more gap token and keeps the head in the panel's `media` slot.
4. **Replace the frozen parts with the five structures** (recommended), or keep the old ones beside the new.
5. **Variation inside one app**: `List kind` (`fields` / `items`) plus sub-themes (recommended, low confidence), or one look per app and the odd lists change visibly, or more local parts.
6. **Who may declare a sub-theme**: any app, counted in a census (recommended), or only with the user's approval per region.
7. **`Stack gap` inside a body.** It stays legal today, and both redrawn Tasks cards are written with it. Keep it legal (recommended: inside a slot it is the feature's own layout) and accept that nothing forces a list of fields to be a `List`; or ban it between the blocks of a body, which makes the structures the only way and is a large migration.
8. **The first build's pilot**: Places and Tasks content together (recommended; Tasks' debt files are the part the prototype did not draw), or one.
9. **Values in a list of fields**: each after its own label, as Tasks' header draws them today (default), or on one column. A visual choice.

## Verification (of a later implementation)

- `./equin check layout-geometry`: each structure under two themes.
- Per migrated app: before/after pairs (`register_before_after`), with the expected shifts named in advance from the tables above. Any other shift is a bug.
- `./equin exempt list --local-parts`: Places' count falls from 11; Tasks' debt entry shrinks.

## Review findings

An independent agent (given the doc, the prototype, the evidence docs and the code, and told to find what is wrong) confirmed: enumerated tokens are typed and edited as a select; role picks are general and stay on the closed ladder; without CSS `if()` they fall back to style queries; 0 JSX sites of the frozen parts outside the plugin; `FactRowDetail`'s indent is the label edge; every element of both captures is in the prototype's markup. It did not run the prototype, so "measured equal" is my measurement alone.

| Finding | Change |
|---|---|
| The Tasks half of the test redraws lint-clean content and none of the debt | Said so in the recommendation and under "What it does not show"; the pilot decision now names Tasks' debt files |
| The line contradicted itself: edges were structure, yet two tokens moved a piece | Rewritten: a structure declares a closed list of placements, a theme picks one. Per-structure "may not" column added |
| `PaneChrome` does not forward a sub-theme to a body | Claim removed; the region wrapper is listed as work; who may declare one is an open decision |
| Variation inside one app is much larger than two sites (four row looks in Places) | Section rewritten as the weak point, with `List kind`, DataView for record lists, and a stop condition |
| "Derive ruled rows from a fill body" rested on a wrong host (`SettingRow` is in a ui-kit `Card`, with a fixed label column and a dim state) | Option removed; settings rows listed as not fitting |
| The enumerated-token precedent was miscited (`--bleed-region` is a plain variable); none on main moves a slot; style queries cost | Precedent corrected to `ui/tokens/data-view`; "new use" and the cost stated |
| The Sonata answer missed the rule under each section, the header's asymmetric inset, the rail region and the stack's owner | Listed; the last two are named as not a look |
| The prototype's structure CSS held a rule keyed on the screen, a hidden third rhythm step and distances in markup | Moved into look tokens (`--note-min-h`, `--tight-gap`, `--sec-label-gap`, `--ghost-pad-y`, `--label`); undrawn states listed |
| `Row` is nearer 13 props than 8; `Timeline` did appear in one pane; "thirteen parts" counted two kept ones | Corrected; unfit shapes listed |
| Token count and cost were low | 50 to 60 tokens; two build tasks; fragment matching named as the migration's main cost |
| Missing decisions | Added 2, 6, 7 |

Not acted on: drawing a second Tasks screen (the role settings card and the triage warning) in the prototype. It needs a state main does not show today and a third capture; the gap is stated instead.

## Re-score: 2026-12-04 (task-1796409161-dgdkzu)

Open decision 2, done as a reading. No code, no app change. Not scored by the design's author: four independent agents, one rubric, each told to find what does not fit and forbidden to read the earlier scores, "Local parts", "The test" and "Review findings" above. A fifth agent then checked twelve of the scores against the code (ten panes and the two items the stop condition rested on); what it changed is under "Spot-check".

**Verdict.** The five structures do not describe real screens, and the design should not be built as frozen. Of 50 panes, 13 hold no content at all (a lone DataView, viewer or canvas), 10 fit, 25 fit only with something the design does not have, 2 need a local part. All 10 fits are loose: they fit because the structure says nothing, not because it says the right thing, and no pane with more than about three content shapes fits. The stop condition is hit, narrowly: scorers asked for a third `List kind` seven times; the spot-check struck the two it examined, and one survives with more than one app behind it (a numbered or railed list of steps with a state per step: Settings, Website, Home, and the transcript's rail rows), which is the `Timeline` this design dropped. That is the smaller finding. The larger one is that the cut is wrong on both sides: `Group`, `Note` as a box and `Section level="title"` did almost no work in the apps, while the most frequent shape in the sample (a line of loose controls with no title: 14 of the 37 panes that have content) has no structure, and `Row` passes almost anything static (a label can be `lead` or `title`, a value `title` or `trailing`, a title can be any node) and fails only on edges and states. What held: a pickable row (`items` with `selected`), a facts row in a ruled list (`FactRow`), a boxed warning in one look.

### Method

- **The forty**: the same panes as the two earlier scores, recovered from the 2026-11-30 run's own sampling commands (all forty still exist on main).
- **Ten fresh**: the 72 `Pane.define` sites outside Debug, primitives, ui and the forty, sorted by path, ten at an even stride, fixed before any was opened, no substitution. Added because the first twenty have now been scored three times and this design lists their misfits; reported separately below.
- **Scope**: content only. The pane, its bars, Card and Panel boxes, `Rule`, `Pinned`, `Full`, `State` and floating chrome are out of scope and could not demote a pane; DataViews, editors, prose, charts and controls are leaves. This is a much easier test than the earlier ones, which scored the whole pane (see "Against the earlier scores").
- **Verdicts**: `EMPTY` (no in-scope content; fits only vacuously), `FITS`, `NEEDS` (fits only with something the design lacks), `LOCAL`. `(loose)` marks a fit that holds only because the structure states nothing.
- **Limits**: three panes were sampled, not read whole (the transcript: 3 of about 30 renderers; the plugin view: 6 of 12 sections; the song peek's contributed bodies). Line numbers are the scorers'; counts of looks and sub-themes are judgements, ±20%. Five panes belong to Debug or the exhibit pages though they live outside `plugins/debug`.

### The fifty panes

| | First twenty | Held-out twenty | Forty | Fresh ten | Fifty |
|---|---|---|---|---|---|
| `EMPTY` | 3 | 9 | 12 | 1 | 13 |
| `FITS` (all loose) | 4 | 3 | 7 | 3 | 10 |
| `NEEDS` | 12 | 7 | 19 | 6 | 25 |
| `LOCAL` | 1 | 1 | 2 | 0 | 2 |
| Fits, of panes with content | 4 of 17 | 3 of 11 | 7 of 28 | 3 of 9 | 10 of 37 |

**First twenty**

| Pane | App | Verdict | What the design lacks, or why it fits |
|---|---|---|---|
| replay | Deploy | NEEDS | Steps are an `items` list; missing a "played" state (dimmed, still clickable) and a second lead (`replay-player.tsx:597-619`) |
| servers root | Deploy | EMPTY | One DataView |
| event source run | Events | NEEDS | A grid of cells, label above value above note (`claude-cli-call-detail.tsx:63, 214`); two `fields` looks in one pane; a toned label over text with no box |
| files preview | Files | EMPTY | One viewer |
| home root | Home | NEEDS | A centred heading (`home-root.tsx:44-58`); a heading row may not centre |
| pages tree | Pages | NEEDS | Two rows of one list differ in tone and hover (`pages-sidebar-row.tsx:36-40`) |
| compositions | Plugin Studio | NEEDS | A line of two loose buttons over a DataView (`compositions-list.tsx:83-95`) |
| explorer | Plugin Studio | FITS (loose) | Three "N label" texts as title-only rows |
| song peek | Sonata | FITS (loose) | A label over a contributed body; bodies not read |
| guide | Website | NEEDS | Centred hero and a centred eyebrow note |
| vision | Website | LOCAL | A scroll-pinned zoom scene |
| backup run | Debug | NEEDS | Lines indented from their title's edge; status and a button inline after the title (`backup-run-sections.tsx:49-135`) |
| config detail | Settings | NEEDS | A right-aligned line of loose buttons (`config-detail.tsx:432-470`); a banner followed by a diff it toggles |
| all conversations | Agent manager | EMPTY | One DataView |
| shell output | Agent manager | FITS (loose) | Only by cutting one header into two rows |
| conversation | Agent manager | NEEDS | Rows on a rail that expand; a summary and controls on the title's line (`collapsible-card.tsx:209-452`); banners that fold out. Sampled |
| plugin view | Plugin Studio | NEEDS | Inline meta after a row title; a body behind a left rule; two list gaps and two type steps for one kind (`routes-detail-section.tsx:91, 137`). Sampled |
| stats | Agent manager | NEEDS | A right-aligned line of two toggle chips (`stats-panel.tsx:26-41`) |
| decision detail | Agent manager | NEEDS | A meta line with no title (`decision-card.tsx:124-142`); the options list fits cleanly |
| supervisors spend | Agent manager | FITS (loose) | A heading row; raw px gaps off the ramp |

**Held-out twenty**

| Pane | App | Verdict | What the design lacks, or why it fits |
|---|---|---|---|
| web page | Browser | EMPTY | The streamed viewport |
| sites index | Deploy | FITS (loose) | A title and a caption line over a DataView |
| event list | Events | EMPTY | One DataView |
| files home | Files | EMPTY | A redirect |
| new app | Home | NEEDS | A numbered step track with connectors (`new-app-page.tsx:254-287`); a centred line of chips; two block gaps |
| block detail | Pages | EMPTY | The block editor |
| composition detail | Plugin Studio | NEEDS | Three lines of loose controls; a big number with its caption on the same baseline (`membership-summary.tsx:40-45`) |
| prototype detail | Prototypes | EMPTY | The canvas |
| settings config index | Settings | EMPTY | One DataView |
| download | Website | NEEDS | Steps with the number above the title and a connector (`download-next-steps.tsx`); centred hero; per-pair margins (`download.css:13-23`) |
| story | Website | LOCAL | Prose under a centred display hero |
| account | Settings | NEEDS | Setup steps on a rail with done / active / upcoming (`setup-steps`); a line of Reconnect / Disconnect; a warning as bare coloured text |
| config nav | Settings | FITS (loose) | Two notices; really pinned bands in the column header |
| agent side | Agent manager | NEEDS | A Launch button alone on a line; the heading's title is an input |
| agent report | Agent manager | NEEDS | A second line that starts under the lead, not under the title (`subagent-pane-body.tsx`) |
| recovery | Debug | NEEDS | Rules between clusters only, and a filled header row per cluster (`recovery-view.tsx:220-250`) |
| exhibits | Debug | EMPTY | One DataView |
| notifications | Debug | EMPTY | One DataView |
| decisions | Agent manager | EMPTY | One DataView switcher |
| supervisors shared | Agent manager | FITS (loose) | A heading row and four settings rows on the declared lead column. Scored NEEDS; changed by the spot-check |

**Fresh ten**

| Pane | App | Verdict | What the design lacks, or why it fits |
|---|---|---|---|
| activity | Deploy | FITS (loose) | A title and a caption line over a DataView |
| event source detail | Events | NEEDS | A button with its result text on a line (`schedule-section.tsx:127-142`); a label toned by content (`status-section.tsx:130`) |
| sorting check | Mail | NEEDS | Four lines of loose buttons under prose (`sorting-check.tsx`); a row line toned by a data state; four block gaps |
| release detail | Plugin Studio | NEEDS | A button and a link chip on a line with no title (`release-artifact.tsx:84-118`) |
| prototype present | Prototypes | EMPTY | The presented frame |
| tips | Website | NEEDS | Long entries with a sticky date column that moves above the title when narrow, actions under the body, per-pair gaps, and a grid of tiles (`tips.css:229-376`) |
| agents root | Agent manager | FITS (loose) | A folding label over pickable rows |
| workflow node | Agent manager | FITS (loose) | Two leaves and one sentence read as a one-row list |
| exhibit | Debug | NEEDS | A heading line that holds a control (id and copy button) |
| conv decisions | Agent manager | NEEDS | The decision card's meta line; three action lines; one options list in two looks by state (`decision-card.tsx:317` and `:326`); four gaps in one card |

### What the earlier readings never covered

**Tasks' 14 debt files** (28 sites that state spacing; the design estimated about 25 lines, 5 of them a surface's):

| | Sites | Files |
|---|---|---|
| A surface's or a bar's distance (the pane task) | 13 | 5 hold nothing else |
| Leaf work | 3 | 2 hold nothing else |
| Fits a structure as frozen | 6 (4 loose) | 2: `triage-card.tsx` (a warning note), `task-decisions-panel.tsx` (loose) |
| Fits only with something the design lacks | 5 | 4: `attempt-pane.tsx` (an action line under a list), `events-section.tsx` ("Add a stream" inside a ruled run), `role-detail.tsx` (a fold with the mark and an icon in the lead), `setting-row.tsx` |
| Local | 1 | 1: `chain-connector.tsx` (a rule that is the content, solid or dashed by data) |

Half of Tasks' debt is not content. Building the five structures as frozen clears 2 of the 14 files; 7 wait on the pane task or a leaf whatever is decided here. `spend.css` apart: rows whose trailing is four cells aligned across rows (a table), and a clickable chart tile; neither is a structure.

The spot-check softened two of the four: `setting-row.tsx`'s `dim` is always passed with a disabled field (it is `disabled`), and its `top` is one rule ("the lead sits on the title's first line"); and the supervisors card is reproduced by two Lists (streams as `items`, settings as `fields`), leaving the "Add a stream" line, the rule under the last stream row and a zero gap between two blocks of one card.

**Places' eleven local parts** (20 forms across their call sites):

| Local part | This reading | The design's verdict above |
|---|---|---|
| `FactRow`, with its button and detail | A `Row` in a `fields` list, as frozen. The hours detail inside it is a second `fields` look (loose) | Same |
| `ResultRow` | Three forms. The dense item is a `Row` in an `items` list. The DataView body is a leaf. The card stays local: a photo strip above the title, Save ending the title line and a second mark ending the last line (`google-result-card.tsx:96-158`). It is stacked by hand in `ask-thread.tsx:218`, not drawn in a DataView | "Record lists are not this design" does not hold for the card form; "fits with a whole-row action" misses the photo and the two trailings |
| `TintedNote` | Four forms, one fits (the dense pick). The slip needs a border and radius on one tone (refused by `Note`); the page note needs a second accent and actions under the body; the full pick has a heading line over a body that starts under the icon | "A `Note` for two of three tones": one of four forms |
| `FoldLine` | The open title line is a `Section` head (loose). The folded form is local (only the count and mark trigger). The bordered summary is local | Same |
| `PlaceCardHead` | Local over a hero (the lead's offset is computed from a px constant); a heading row in a sheet (loose) | Same |
| `MenuNote` | A label over chips; its padding is the menu's edge | Same |
| `MediaPill`, `PhotoMasonry` | Leaf work | Same, or local |
| `FilterBox` | Local | Same |
| `ChipRail`, `PickBarFrame` | Floating chrome: a surface question, not content | Local |

Two parts go whole (`FactRow`, `MenuNote`), four lose one form and keep the file, five stay. Eleven become nine, not six or seven.

### The counts

**Distinct row looks per app** (a lower bound: only the sampled panes and the two sets were read):

| App | Row looks | Beyond one `fields` and one `items` look | Read as |
|---|---|---|---|
| Agent manager and Tasks | about 25 (14 in the debt files alone) | about 7 sub-themes, 5 local or new | Not one app's look: at least four regions (transcript, task detail, supervisors, decisions) |
| Plugin Studio | 8 | 3 sub-themes, 1 local | Sections are contributions: a sub-theme per contribution |
| Places | 6 | 2 sub-themes, 3 local | |
| Debug | 5 | 2 | |
| Events | 4 | 1 | |
| Settings | 4 | 2 (a warning row, the stepper) | |
| Website | 4 | 2 to 4, or local | Its rows are off the type ladder |
| Deploy, Mail | 2 each | 0 to 1 | |
| Home, Pages | 1 each | 0 to 1 | |

About 62 row looks in 11 apps, implying about 20 sub-themes and a dozen local parts on this sample alone. The design budgeted "a sub-theme for a region that still differs".

**Requests for a third `List kind`: 7.**

| Asked for | Where | After the spot-check |
|---|---|---|
| Steps: a numbered disc or rail lead, a connector, a state per step | Settings setup steps, Website download steps, Home stage track; the transcript's rail rows | Stands: three apps. It is the dropped `Timeline` |
| Log steps with a played state | Deploy replay | Struck: an `items` list, a sub-theme, and one missing state |
| Settings and control rows in one ruled run | Tasks supervisors card | Struck: two Lists; an action line is the residue |
| Clustered rows with a header and rules per cluster | Debug recovery | One sighting; better a DataView |
| Long-form entries | Website tips | One app |
| Table rows (aligned trailing cells) | Tasks spend | One sighting; a table |
| A read-only twin of an options list | Decision card | A state, not a kind |

**Requests for a placement or a slot the design does not declare: 16** (it declares 2). The ones with more than one pane: marks or meta directly after the title, not ending the line (7 panes); a centred heading (5 panes, Website and Home); the lead above the title (4: a stat grid, two step lists, a result card); a value at the end as the row's main text (3; the spot-check reads these as title and `trailing` where every row of the list agrees); a note's actions under its body (2); the fold mark in a row's lead (2); a footer or add row in a list (2). Once each: a second lead, the lead on the first line, a line that spans under the lead, lines indented from the title, a hint at the end of a section head or under its control, an icon in a section head, a sticky lead column, a rail as the lead track, actions under a row's body, trailing cells on one track.

**Look differences a token or an enumerated token cannot express: 28 recorded.** By kind:

| Kind | Count | Example |
|---|---|---|
| A look that follows data or state, not the region | 8 | A label red because it reports an error; a line toned met / missed; a step's disc by its state; an options list padded only when pickable |
| Two looks of one structure in one pane or card, with no region to name | 7 | Two list gaps and two type steps in the plugin view's contributed sections; two warning boxes in Tasks; two `fields` looks in one run pane |
| Rows of one list that differ | 5 | One row muted; extra padding on some rows; rules per cluster; the last stream row ruled and the last setting row not |
| A box on one tone and none on another | 4 | Tasks, Events and Settings draw a warning boxed and an error as a bare red sentence; Places' slip alone has a border. `Note` refuses a per-tone border |
| A one-sided border; geometry computed from a constant; a size off the ladder | 4 | The config notices' bottom rule; the place card's pin; `text-2xs` and raw rem |

**Rhythm.** Of 35 panes that state block gaps, 27 reduce to one block gap, one tight gap and one label gap after renormalising values; 8 do not without changing which things read as closer (two block or list gaps on one surface in 5, per-pair gaps inside a row or a page in 3). The one-gap-per-surface rule mostly holds.

**Use of each structure, and shapes with none**

| | Seen in (of 37 panes with content) |
|---|---|
| `List` / `Row` and `Section level="label"` | Nearly all; they carried every fit |
| `Row` as a heading | About 12; 3 need centring, 3 need marks after the title |
| `Note` | 6, of which 2 are pinned bands and 3 need a detail or a second actions placement. No boxed note in the fresh ten: every message there is a bare toned sentence |
| `Section level="title"` | Website only, and the plugin view once. In the apps a titled block is a Card's head |
| `Group` | 6 weak uses; never needed as itself |
| **No structure: a line of loose controls** (buttons, chips, a button with its result) | **14** |
| No structure: marks or meta after a title | 7 |
| No structure: a line of facts or chips with no title | 6 |
| No structure: steps on a rail or track | 4 (5 with the replay) |
| No structure: a centred heading | 5 |
| No structure: a cell with its label above its value | 2, and Tasks' triage stats |

### Against the earlier scores

| | First twenty | Held-out twenty |
|---|---|---|
| 2026-11-30, 18 parts, whole pane, strict | 5 full / 10 variant / 5 local | 9 / 7 / 4 |
| This reading, content only: fits or empty / needs / local | 7 / 12 / 1 | 12 / 7 / 1 |
| Of which empty | 3 | 9 |

The apparent gain (5 to 7, 9 to 12) is not the structures being right:

- **Scope.** Surfaces could not demote a pane this time. About thirty-five of the fifty panes carry a surface misfit that the earlier rule would have counted (hand-made bands, page columns, floating chrome).
- **Empty panes.** Twelve of the nineteen "fits or empty" hold no content; the same panes were the earlier "full" ones (a header over one DataView).
- **Looseness.** Every one of the 10 real fits is marked loose by its scorer. A structure that states no distance, fill or type cannot be contradicted by a distance, a fill or a type, which is what contradicted the frozen parts. No fit was produced by a structure rejecting a wrong reading and accepting a right one.
- Counting only panes with content and discounting the loose fits, the score is 0 of 37.

What would make "fits" too easy to mean anything, each seen in this reading: a `title` that takes any node (inline marks, icons and buttons disappear into it); a label free to be `lead` or `title` and a value free to be `title` or `trailing`, chosen after the fact; a title-only row (any line of text); `Section level="label"` over anything; a note with no box (any coloured sentence); one shape cut into two rows; a sub-theme with no rule for what a region is (any second look fits); a plain `Stack` of controls counted as a leaf. The last one moves about five verdicts: for compositions, stats, agent side, release detail and nearly config detail, the line of loose controls is the only misfit left.

### Spot-check

Twelve scores checked against the code by an agent told the scores could be wrong in either direction. Facts: accurate in all twelve, with two partly wrong (the order of rows in the supervisors card; a diff that is a sibling of its banner, not a fold of it). Verdicts: 1 of 12 changed (supervisors shared, NEEDS to FITS (loose): the scorer carried unused props of a shared component into the pane), applied above. Reasoning rewritten in three: the replay's steps are not a third kind; the supervisors card is two Lists; the Places result card is local under either reading. Its judgement: verdicts about right, supporting claims lean harsh (bands and leaves counted as content misfits in three panes; the value-at-end trap applied to lists whose rows all agree), no lenient error among the fits. The misfits that survived every check: the line of loose controls (5 of the 12), the label-above-value grid, the step rail, the played state. Taking one changed verdict in the nine `NEEDS` it checked as the rate, the 25 `NEEDS` are good to about ±3.

### What this says about the cut

- **Stop condition: hit, by one kind (steps), three apps.** Read strictly, the design stops here. Read generously (steps are a missing structure, not a kind of `List`), the design is one structure short and still fails the next two points.
- **Too many and too few.** Five is the wrong five. `Group` did no work. `Note` covers one look of one tone per app and is refused by the apps' own habit (a boxed warning, a bare error). `Section level="title"` belongs to cards. Missing, by frequency: the action line, the meta line and marks after a title, steps, a centred heading.
- **`Row` is the wrong cut in the way the design feared, by another route.** Not a variant per misfit, but one part whose slots accept any static arrangement, so that two apps "sharing" it share nothing checkable. It discriminated only where behaviour is involved (pick, select, highlight, a whole-row action), and there it was right every time.
- **Variation inside one app is not a weak point; it is the normal case.** About 25 row looks in the agent manager, 8 in Plugin Studio, 6 in Places. One `fields` look and one `items` look per app describes none of the larger apps, and the remainder is not regional: a third of the inexpressible differences sit inside one pane or one card.
- **What the evidence supports building, if anything**: the behaviours (a pickable row; a row that folds a detail out; a ruled facts list), since those are what apps actually share and what the scorers could check. It does not support a shared anatomy for static content with the look in the theme.
