# Edge spacing: how many systems, and which should survive

2026-12-05, task-1796481980-yfiwss. Reading and plan only: no code changed. Asked by the user ("How many duplicated systems do we currently have?", "Is it planned or will we keep two duplicated systems?").

Follows [`2026-11-27-global-surface-parts.md`](2026-11-27-global-surface-parts.md) (through "Rollout batch 5"), [`2026-12-01-global-surface-parts-keep-or-cut.md`](2026-12-01-global-surface-parts-keep-or-cut.md), [`2026-11-09-global-surface-owned-inset.md`](2026-11-09-global-surface-owned-inset.md) and [`rail/CLAUDE.md`](../plugins/primitives/plugins/css/plugins/rail/CLAUDE.md).

## Answer in short

- **There are three mechanisms, written in about nine spellings.** The mechanisms: the parts' pad-and-step-out, the rail's publish / follow / bleed, and plain padding that publishes nothing. The supervisor's list of six is spellings; two of them are the same thing as a third, and one family was missing (the surfaces that are not on the parts: popovers, menus, dialogs, cards).
- **Panes are mostly on one system**: 130 of 157 `<PaneChrome>` sites in feature code state `layout`; 27 are left. Counted in panes the share is lower: two of the 27 are wrappers (the Website's chrome, about twenty pages; Pages' surface, two panes).
- **Nothing else is.** Panels are on the parts in Places only (7 sites against about 120 overlay sites in feature code). Cards are on the parts through `SectionCard` and `detail-sections` only.
- **The rail cannot be deleted.** The parts are built on top of it: a part region publishes all the rail's variables so that DataView, DataTable, `Loading`, `Placeholder` and the overlay hosts, which read the rail, keep working. The planned end is two layers, not one system: parts as the only thing feature code may write for a surface, the rail as a private detail of primitives.
- **Hand-written padding inside content has no planned destination.** About 1,100 padding classes in about 335 feature files, 222 `<Inset>`. The content parts that were to absorb them are frozen (D1) and their design is stopped (D11). Under those decisions this number does not go to zero: it is content, and it stays. The lint stops new files from adding to it in migrated apps.
- **Recommended bounded work**: delete the frozen content parts; finish the 27 pane sites and delete `PaneChrome inset`; one pilot of a popover host on `Part.Panel` before deciding on panels; fix three documents that contradict the lint. **Not worth it**: moving the shared primitives off the rail, moving `css/card` and the control panel onto parts.

## How this was counted

One script over `plugins/**/*.ts(x)`, excluding tests, `e2e/`, `lint/`, `check/`, `testing/` and `exhibits/`. "Feature" is everything outside `plugins/primitives` and `plugins/ui` (the lint's own line). Classes are matched as tokens in string literals with the lint's own patterns; JSX props are read from the opening tag. It is a regex census, not the ESLint walk: expect a few percent of error on class counts (the reviewer's independent scan found 1,082 padding classes in 331 files against this script's 1,103 in 336, and 9% fewer in primitives). Comments were removed by hand from the small counts after the review. The worktree was at main (`12a917abd3`, the batch 5 note). "Sites" are JSX call sites; a pane often has several (one per state arm).

Not checked: nothing was measured in a browser (every statement about what a class does is read from the stylesheet); the 1,103 padding classes were not classified by role; `prototypes/` is not counted (prototypes are free); the Website's and Mail's panes were not read; panes that draw no `PaneChrome` are not counted.

## A. Census

### The corrected list

| # | System | What it is | Seen by the lint |
|---|---|---|---|
| 1 | **Surface parts** | `<PaneChrome layout>`, `Part.Panel`, `Part.Card`, `Part.Full`, `Part.State`, `Part.StandIn`; three registered lengths (`--part-out-fill`, `--part-out-edge`, `--part-owed`); the `ui/tokens/surface-parts` group | it is the way through |
| 2 | **Rail** | 50 utilities (`rail-<step>`, `rail-x-`, `rail-y-`, `rail-owe-`, `rail-follow`, `rail-bleed`, `rail-band`, …), 10 variables, 4 lint rules, `useRailGuard`, and the `--pane-inset` floor | yes (`rail-*` banned in feature code) |
| 3 | **Old pane bodies** | `<PaneChrome>` without `layout`: `inset="document"` / `"content"`, the default body, `floatingHeader`, `header="card"`, `overlay`; `PaneScroll` | no (props) |
| 4 | **Surfaces not on the parts** (missing from the list) | the overlay hosts (`InlinePopover`, `PopoverContent`, `DropdownMenuContent`, `DialogContent`, `ControlPanelPopover`, menus, sheets), `css/card`'s `<Card>`, `Column inset`, the app-shell sidebar, the control panel. Each owns its inset through the rail or a plain padding, and takes a `padding` / `rows` / `inset` prop | no (props) |
| 5 | **Hand-written padding** | padding and margin classes, `<Inset>`, `insetClass()`, `style` padding, padding in a plugin's `.css`. The supervisor's 4 and 5 are one thing: `<Inset pad="lg">` is `p-lg` with a tag, the lint treats both alike and they share one debt list | yes, under debt entries |
| 6 | **Classes that pad without a padding name** | `cp-*`, `menu-field`, and four more utilities (16 in `app.css`) | no |

Beside these: vertical rhythm (`Stack gap` against `--part-gap`) and the frozen content parts.

"Section stacks with `inset: "none"`" (13 sites) are not a system: it is how a `detail-sections` stack says its pane already pays, and it goes with system 3.

### Counts

| | Feature code | Primitives and ui |
|---|---|---|
| **1. Parts** | | |
| `<PaneChrome layout>` | 130 sites in 80 files: `fill` 64, `flow` 49, `page` 17, `reading` 0, `wide` 0 | 2 |
| `Part.Panel` | 7 sites, 5 files, all Places | 3 |
| `Part.Card` | 0 written directly; reached through `SectionCard` (4 sites) and `detail-sections` (19 files define a stack) | 2 (`section-card`) |
| `Part.Full` / `Part.State` / `Part.StandIn` | 3 / 3 / 63 (24 files) | 0 / 0 / 2 |
| Frozen content parts (13 members) | **0** | 0 outside exhibits (83 sites in two exhibit files) |
| Local parts declared | 11, all Places | |
| **2. Rail** | | |
| `rail-*` class tokens | about 48 in code, in about 33 files: `rail-follow` 24, `rail-bleed` 7, `rail-x-<step>` 13, others 4 (5 more in comments) | 221 in 43 files, comments included |
| `--rail-*` read or written in TS / CSS | 0 (5 matches are Sonata's own "rail", unrelated) | 15 TS files, 3 stylesheets (`parts.css`, `data-table.css`, `scroll.css`) plus `app.css` |
| `eslint-disable rail/…` | 71 in 52 files: `no-adhoc-band` 65 (63 debt, 2 in a Places local part), `no-unowned-overlay` 6 | 9 |
| `useRailGuard` call sites | 0 | 2 (`OverlayPanel`, `ControlPanel`) |
| **3. Old pane bodies** | | |
| `<PaneChrome>` without `layout` | 27 sites in 15 files: default body 18, `inset="document"` 3, `inset="content"` 3, `floatingHeader` 1, `header="card"` 1, `overlay` 1 | 4 |
| `PaneScroll` | 1 (Mail) | 8 |
| `PaneMessage` | 91 in 37 files (a state's text on the pane edge: content of a `StandIn`, not a competitor of it) | 15 |
| **4. Surfaces not on the parts** | | |
| Overlay hosts | about 120 sites: `InlinePopover` 31, `ControlPanelPopover` 29, `DropdownMenuContent` 15, `DialogContent` 9, `LaunchAgentPopover` 8, `CursorAnchoredMenu` 7, `CaretTriggerMenu` 5, `TagPickerPopover` 5, `PopoverContent` 4, `BottomSheet` 4, `FloatingSurface` 4, `HoverPopover` 2 | |
| `padding=` on a host | 42 sites in 37 files (`InlinePopover` 21, `CaretTriggerMenu` 5, `Card` 5, `PopoverContent` 3, `BottomSheet` 3, others 5); 10 of them `padding="none"`: 6 on popover hosts, 3 on `<Card>`, 1 on a `BottomSheet` | 23 |
| `rows` on a popover host | 6 | 4 |
| `<Card>` (`css/card`) | 48 sites in 37 files | 10 |
| `Column inset` | 1 (Places' sidebar) | |
| Control panel members | 181 sites in 42 files | 206 |
| **5. Hand-written padding** | | |
| Padding classes | **1,103 in 336 files** | 651 in 148 files |
| Margin classes / `space-*` | 48 in 38 files / 3 | 84 / 2 |
| `<Inset>` / `insetClass()` | 222 in 150 files / 26 in 21 files | 32 / 12 |
| Padding or margin in a plugin's own `.css` | 403 declarations in 43 files | |
| Debt entries for the lint | 279 in 59 units; 39 units still exempt their whole directory | |
| **6. Unnamed padders** | | |
| `cp-*`, `menu-field`, `clip-room-for-hit-areas-y` | **1 token** (`clip-room-for-hit-areas-y`, in a Places local part); `cp-*` and `menu-field`: 0 in code (3 mentions in comments) | 62 |
| **Rhythm** | | |
| `<Stack>` / `gap="…"` props / `gap-*` classes | 1,735 in 653 files / 2,093 / 358 | 288 / 326 / 178 |

Two notes on earlier figures. Batch 5 wrote "about 55 `PaneChrome` sites without `layout`": that figure counts panes behind wrappers (`<WebsiteChrome>` has 10 call sites, Pages' `PageSurface` 3) and its `conversations` line (10) is stale: all 24 of that plugin's sites state `layout` now. Counted as opening tags it is 27. And feature code does not write the hidden-padding classes at all (one token, in a local part). The unlinted spelling that matters is the `padding` prop of the hosts (42 sites).

### Per app (feature code, largest first)

| Unit | Padding classes | `<Inset>` | `rail-*` | `PaneChrome` with / without `layout` |
|---|---|---|---|---|
| conversations | 188 | 17 | 7 | 24 / 0 |
| debug | 132 | 27 | 6 | 41 / 0 |
| stats | 124 | 2 | 0 | 1 / 1 |
| page | 92 | 35 | 0 | no pane of its own |
| apps/sonata | 64 | 11 | 2 | 0 / 3 |
| apps/mail | 40 | 25 | 3 | 0 / 3 |
| apps/desktop | 39 | 0 | 0 | no `PaneChrome` |
| apps/deploy | 34 | 25 | 2 | 11 / 1 |
| tasks | 33 | 1 | 4 | 10 / 4 |
| apps/places | 30 (all in its 11 local parts) | 0 | 0 | map, no `PaneChrome` |
| apps/prototypes | 27 | 7 | 0 | 0 / 3 |
| plugin-meta/facets | 26 | 3 | 0 | |
| shell | 23 | 1 | 3 | 1 / 0 |
| apps/pages | 22 | 3 | 2 | 2 / 7 (one wrapper with `overlay`, six state arms) |
| config_v2 | 21 | 0 | 2 | 2 / 0 |
| 40 more units | 208 | 65 | 25 | 38 / 5 |

The `rail-*` column includes the few tokens that are in comments. `stats` is 124 classes in one table file (a `DataTable` candidate, leaf work). `page` is the block editor (`Block` is a local part by the design doc).

### Which surfaces depend on which system

| Surface | Today |
|---|---|
| Pane body | Parts for 130 sites; old spellings for 27 |
| Pane header | `PaneChrome`'s own (`px-chrome-pane`, `--pane-inset`): neither system, one owner, not duplicated |
| Popover, menu, dialog, sheet | Rail (`rail-panel`, `rail-xs`, `rail-lg`, `rail-rows`, `rail-band` strips), with a `padding` prop. Parts in Places only |
| Sidebar | Rail, the owe topology (`rail-owe-sidebar` + `rail-follow` bands) |
| Titled card (`SectionCard`, `detail-sections`) | Parts (`Part.Card`); the `inspector` chrome keeps `rail-x-lg` |
| Plain card (`<Card>`) | Plain `p-card`, publishes nothing |
| Control panel | Its own closed vocabulary (`cp-*`), which reads the ambient rail |
| DataView, DataTable, `Loading` skeleton | Rail followers (`rail-follow`, 13 sites in `data-view`), in every surface |
| `Placeholder`, `PaneMessage`, `Band`, `Separator bleed` | Rail (`rail-text-indent`, `rail-x-pane`, `rail-band`, `rail-bleed`) |
| Content inside any surface | Hand-written padding |

## B. How they interact

**The parts publish the rail.** Read in `surface-parts/web/internal/parts.css`:

- A `flow`, `reading`, `wide` or `page` region pads to its text edge and sets `--part-out-fill`, `--part-out-edge`, `--part-owed: 0`, **and nine of the rail's ten variables**: `--rail-start` / `-end` and `--rail-text-start` / `-end` to `--part-out-edge`, `--rail-owed-*` to 0, `--rail-block-*`, `--rail-edge` (`--rail-row-pad` is not inherited and is left alone). In rail terms it is a paid region.
- A `fill` body and a `Part.Full` set the rail's inline variables to `initial`: no rail is published, as in a pane body before the parts. A follower then pays the floor, `--pane-inset`: a pane's `fill` body reads the one `PaneChrome` publishes; a panel's or a card's `fill` body and a `Full` set it to the distance they stepped out by. `--part-owed` carries the same number down to a nested `Full`.
- So the parts do not replace the rail's variables: they add three and keep driving the ten.

**Do the parts' variables duplicate the rail's?**

| Parts | Rail | Same thing? |
|---|---|---|
| `--part-out-edge` | `--rail-start` / `--rail-end` | Yes: one number under two names in a region (the parts' is one value for both sides and registered, so "no region" reads 0 without a fallback) |
| `--part-owed` | `--rail-owed-*` and the `--pane-inset` floor | Yes: a third name for "what a follower still pays", needed because padders must not reset it |
| `--part-out-fill` | none (the rail has the inverse: `--rail-text-*` = rail + row pad) | No |

**The reset is one-sided.** The 115 padding utilities in `app.css` (and `part-reset` on scrollers and row layouts) reset `--part-out-*` to 0. They do not touch `--rail-start`. So under a plain `px-md` box inside a `flow` region a part steps out by nothing (right), and a `rail-bleed` child still cancels the region's full rail and overhangs the box (the rail's second trap, unchanged). Read from the stylesheet, not measured.

**Shared primitives that read the rail** (class tokens in their source): `data-view` (13 × `rail-follow`), `data-table` (follower rows, and `data-table.css` reads the variables), `loading` (skeleton bands follow; text uses `rail-text-indent`), `placeholder`, `pane` (`PaneMessage`: `rail-x-pane`; the `document` region), `column` (`inset`, `Band`), `ui-kit` (`OverlayPanel`, popover, dropdown, dialog, sheet, `Separator bleed`, sidebar), `app-shell` (sidebar), `section-card` (inspector chrome), `detail-sections` (`railClass`), `control-panel` (`cp-*` read the ambient rail), `command-palette`, `diff-view`, `log-channels`, and `scroll.css` (the edge fade reads `--rail-start` and `--rail-owed-start`). Nothing in feature code reads a rail variable.

**What the rail's traps, lints and guard still protect on a migrated pane:**

| | On a pane with `layout` |
|---|---|
| Trap 1, nested followers each pay | Closed in `flow` / `page` (owed is 0, a follower adds nothing). **Live in `fill` and under a `Full`** (64 `fill` sites, every DataView pane): a `Loading` inside a following body still pays twice. `Part.StandIn` (63 sites) does not close it: it answers the opposite case, a state that pays the pane edge itself (`PaneMessage`, `Loading`) placed in a `flow` region that already paid |
| Trap 2, a bleed under a padder that does not publish | **Live** in every `flow` / `page` region (above). 8 `rail-bleed` in feature code, more inside primitives |
| Trap 3, a bleed inside a `ScrollArea` | Live everywhere, unrelated to the parts |
| `rail/no-adhoc-band` | Redundant in a linted file (a band needs a `px-*` the spacing lint already refuses). It protects files the spacing lint exempts (debt files, local parts) and primitives: 65 feature disables, 63 of them debt |
| `rail/no-pad-under-owner` | Does not know `layout`: it covers `inset="document"` (3 sites left), `Column inset` (1) and padded overlay panels. On a migrated pane it protects nothing; the spacing lint does where the file is linted |
| `rail/no-unowned-overlay` | Still the only guard on `padding="none"` of a popover or menu host (6 feature sites, all disabled with a reason): the spacing lint does not see props. `padding="none"` on a `<Card>` (3) or a `BottomSheet` (1) is guarded by nothing |
| `rail/no-panel-bleed` | Redundant in a linted file (`rail-*` is refused); protects debt files |
| `useRailGuard` | Attached to `OverlayPanel` and the control panel only (2 call sites). On a pane, migrated or not, it protects nothing |

**Documents that contradict the lint or the freeze** (found while reading):

- The `css` skill's section "Who owns the inset" shows `<div className="rail-x-lg"><DataView … /></div>` as the right way for a host; the lint refuses any `rail-*` in feature code. `rail/CLAUDE.md` describes the classes without saying they are for primitives only.
- The lint's own message lists the frozen parts (`Part.Section`, `Rows` / `Row`, `Facts`, `Rule`, `Strip`, `Callout`, `Disclosure`, `Option`, `Timeline`) as the way through (the 2026-12-01 note asked that it stop), and tells feature code to use `Part.Pane`, which `surface-parts/no-part-pane-in-feature` refuses.
- `surface-parts/CLAUDE.md`'s table "Which part for which shape" still recommends frozen members and options (`Head`, `Pinned`, `Callout`, `Card maxHeight`, `layout="wide"`).
- Every debt entry's reason says "The entry goes when this app is built from parts". With the content parts frozen that is not true of content (section C, system 5).

## C. Recommended end state

| System | End state | Reason |
|---|---|---|
| 1. Surface parts | **Keep**: the only thing feature code writes for a surface | The pane rollout held over five batches with no prop added since batch 1 |
| 2. Rail | **Keep, private to primitives. Do not delete, do not shrink now** | About fifteen primitives run on it, the parts publish it for them, and rewriting DataView, DataTable and `Loading` onto the parts' placements touches every list in the app for no visible gain. "Private" is not true yet: feature code holds about 48 tokens in debt files, and debt files do not empty by themselves (system 5). It becomes true only through task 11; until then the rail's four lints stay |
| 3. Old pane bodies | **Delete**: `layout` on every `PaneChrome` but two, then remove `inset` and the default body from its API | 27 sites left; a type error is a higher rung than a debt list. `floatingHeader` (the Website's chrome) and `header="card"` (Prototypes' canvas) stay as the two named exceptions: the arm without `layout` then takes one of those two and nothing else |
| 4a. Overlay hosts | **Undecided: one pilot, then the user decides** | The biggest remaining duplicate (about 120 sites, 42 `padding` props). Places paid for it with 4 new props and shifts of 4 to 12px. One host first |
| 4b. `<Card>`, control panel, sidebar | **Keep as is** | `<Card>` is a leaf box, not a titled surface; the control panel is already a closed vocabulary with no spacing prop; the sidebar has one owner. Converting them buys no behaviour |
| 5. Hand-written padding | **Keep, as content.** The lint and the ratchet stay | The only planned destination was the content parts. With them frozen, a "debt" file can leave the list only by becoming a local part, which moves the padding (Places: 30 classes, all in 11 exempt files). Say plainly that content padding is permanent, or revive content parts: this is the user's decision 1 |
| 6. Unnamed padders | **Leave**; bring under the lint only if it is derived | Feature code writes none today (1 token, in a local part). A list of names (`cp-*`, `menu-field`) is a guard shaped like the incident. The set of utilities that pad is already computed by the `padders-reset` check; a rule fed from it would catch any padder. Small, optional, and it would catch nothing today |
| Frozen content parts | **Delete** the 13 members (`Head` alone, `Section`, `Group`, `Pinned`, `Rows`, `Row`, `Disclosure`, `Facts`, `Rule`, `Strip`, `Callout`, `Option`, `Timeline`) and the unused options (`Pane wide`, `Card maxHeight` / `media`, `State tone` / `centred`) | 0 uses in any screen after seven migrations; about 480 of `parts.tsx`'s 1,127 lines, their share of `parts.css`, 83 exhibit sites, and a lint message that sends agents to them. Git keeps them. The reviewer checked that `Part.Card` does not depend on them (its head is `SectionHeaderRow`); what must stay is the `HeadLine` interface, the `.part-head-meta` and `.part-block` rules, and the lint's own test uses `Part.Section` and `Part.Rule`. **Keep `Pane overlay`**: Pages' page surface needs it (1 site, 2 panes). `layout="reading"` has 0 uses too (reading panes went to `page`): delete with the rest unless the user wants it kept |
| Rhythm | **Keep both, no task** | `--part-gap` is internal to the three surfaces (between a body's blocks); `Stack gap` is inside content. They do not state the same distance. The design doc already kept `gap` |

So the answer to "will we keep two duplicated systems?" is: two layers are kept on purpose (parts over rail), the old pane spellings go, popovers are open, and content padding is not a duplicate of the parts but work the parts no longer plan to take.

## D. The path

In order. Sizes are rough: small is under a day of agent work with one push, medium is two or three pushes with before/after pairs, large is a pilot plus a rollout.

| # | Task | Pixels | Size | Worth it |
|---|---|---|---|---|
| 1 | Fix the contradicting documents (css skill, `rail/CLAUDE.md`, the lint message, `surface-parts/CLAUDE.md`'s table, the debt entries' reason after decision 1) and state the two-layer end state in `surface-parts/CLAUDE.md` | none | small | yes |
| 2 | Delete the frozen content parts and unused options, their exhibits and harness assertions | none | small to medium | yes, after decision 2 |
| 3 | Panes on the default body, about 13 sites: plain `fill` (the welcome pane, Browser's page pane, `plugin-view`); Pages' six pending / missing / failed arms (a `PaneMessage` in a `PaneChrome`: `fill` or a stand-in); Stats' scoreboard (an `<Inset pad="xl">` column: `fill` keeps it as written, `page` would move it); Tasks' attempt pane (opens its own `rail-sm` region: read first) | none for the first two groups; the last two only if moved off `fill` | small | yes |
| 4 | Panes held for the user, written and compared: Chord's trainer, Sonata's two state panes. Never compared, still on `inset="document"`: Deploy's add-server form, Tasks' decisions tray (the same 12px to 16px move as the three panes of D9) | yes: 12 to 16px in one state each for the held ones (pairs in batch 5); 4px expected for the two others, pairs to make | small | the user's answer |
| 5 | `inset="content"` (Prototypes' gallery, Sonata's library: 3 sites): a theme token for the `fill` floor, no prop | none intended | small to medium | yes, or `inset` cannot be deleted |
| 6 | Pages' page surface (1 site, the page pane and the block pane): the part's overlay layer between the bars, unfrozen | possible | small to medium | yes |
| 7 | Mail's panes (3 sites and the one `PaneScroll`): read first | unknown | unknown until read | read, then decide |
| 8 | Delete `PaneChrome inset` and the default body: a `PaneChrome` states `layout`, or one of the two exceptions (`floatingHeader`, `header="card"`); make `PaneScroll` private; drop the `document` arm of `rail/no-pad-under-owner` | none | small | yes, it is what makes system 3 gone |
| 9 | Pilot: `OverlayPanel` (so `InlinePopover`, 31 sites) draws a `Part.Panel` itself, as `PaneChrome` draws `Part.Pane`; `padding` and `rows` leave its API. Before/after of every screen it reaches | yes (Places: 4 to 12px) | medium for the pilot | decide after decision 3 |
| 10 | If 9 holds: menus, dialogs, sheets, `ControlPanelPopover`; then delete `rail/no-unowned-overlay` and its 12 disables (the six self-contained surfaces that keep `padding="none"` today need a spelling on the part first) | yes | large | only if 9 is neutral or better |
| 11 | Feature code's `rail-*` tokens (about 48 in about 33 files) and the 63 `no-adhoc-band` debt disables, site by site | some | medium | only this makes "the rail is private" true and lets `no-adhoc-band` and `no-panel-bleed` go. Some sites leave when their host moves (9, 10), so after them, and only if the user wants the claim to hold |
| 12 | Unnamed padders under a derived lint | none | small | no: it would catch nothing today |

**Not worth it, said plainly:**

- **Primitives off the rail** (the design doc's step 5: delete followers, the owed and text-rail variables, three lints, the guard). It would end the two layers and remove about 40 utilities, but it rewrites DataView, DataTable, `Loading`, `Placeholder` and every overlay host with a visual risk on every list and menu, and no user-visible gain. Revisit only after task 10.
- **`<Card>` and the control panel onto parts.**
- **Burning down content padding app by app** (task-1795999952-4462c1 as written). Without content parts there is nothing to burn it into. What that task can still do is narrow the 39 whole-directory entries to files, so new files are linted: mechanical, small per app, no pixels.
- **The Website's panes** (about twenty marketing pages): local geometry by the parts' own table.

Order constraints: 3 to 7 before 8. 6 before 2, or 2 leaves `Pane overlay` in place. 9 before 10, 10 before 11. Nothing has to precede the panel pilot except the user's decision.

## Decisions for the user

1. **Content padding.** (A, recommended) It is permanent: content inside a surface stays hand-written, the lint and ratchet stay to keep surfaces' edges out of feature code and new files clean, and the burn-down task is reduced to narrowing entries. (B) Revive content parts with a visual standard, judged on a prototype, as the 2026-12-01 note describes.
2. **Frozen parts.** (A, recommended) Delete the 13 members and the unused options, `reading` included. (B) Delete but keep `reading` and `Rule` / `Pinned` (the two the 2026-12-01 note thought likeliest to return). (C) Keep frozen.
3. **Panels.** (A, recommended) Run the one-host pilot (task 9) and decide on the rest from its pairs. (B) Stop at panes: popovers keep their `padding` prop and the rail.
4. **Rail.** (A, recommended) Kept under the parts, not deleted, no shrink planned; feature code's remaining uses are cleaned (task 11) only after the panels, if at all. (B) Plan its deletion after the panels.
5. **`inset="content"`.** (A, recommended) A theme token for the fill floor, so the prop can be deleted. (B) Leave the three panes on the old prop; `inset` then stays for them.
6. **The held panes** (task 4): accept or refuse each move; the pairs for Chord and Sonata are in batch 5, the two `inset="document"` panes have none yet.

## Review

An independent agent re-derived a sample of the counts with its own scans and read the stylesheet and lint sources against sections B to D. It reproduced the pane counts by layout, the `Part.*` uses, `<Inset>`, the debt entries, the rail's utilities and variables, the one-sided reset and its consequence for a `rail-bleed`. What it found, all applied above:

- Of the "28" pane sites one was a doc comment (27), and two are wrappers hiding more panes, so batch 5's "55" is a count of panes, not an error. Only one of Pages' seven sites uses `overlay`.
- The held list was wrong: Deploy's server page is already pushed; the add-server form and Tasks' decisions tray were never compared.
- `rail/no-unowned-overlay` covers 6 of the 10 `padding="none"` sites, not all.
- The first draft said the rail becomes private "with the debt files" while also recommending that content padding is permanent: under that choice the tokens stay. Task 11 now carries it, and the claim is marked not yet true.
- "Make `layout` required" contradicted the two kept exceptions.
- `Part.StandIn` was credited with closing the nested-followers trap; it answers the opposite case.
- Small counts included comments: `useRailGuard` 3 to 2, hidden-padding classes 4 to 1, feature `rail-*` 56 to about 48; overlay hosts 110 to about 120.
- Two more contradicting documents; what deleting the frozen parts must keep; the default-body list of task 3 (9 to about 13 sites, two of them not plain `fill`).

Not checked by the reviewer: margin, stylesheet, control-panel and `Stack` counts, the per-app columns, the decision references, task sizes, and anything visual.
