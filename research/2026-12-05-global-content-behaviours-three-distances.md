# Content inside surfaces: four behaviours as parts, three distances

2026-12-05, task-1796473419-o63781. Design and prototype only: nothing is built in the app and no app changes. Follows [`2026-12-04-global-content-structures-per-app-look.md`](2026-12-04-global-content-structures-per-app-look.md), whose re-score dropped the five structures, and the user's decision D7 = A (dec-1796409179-f77kb5): design only the four behaviours that repeat across apps, and the three vertical distances.

Prototype: `proto-1796473592-9aqdn2` (links under "The prototype").

## In short

- **The four parts, as I specified them, hit the stop conditions I set before scoring. I recommend building none.** Fifty panes, Tasks' debt files and Places' local parts hold 45 real instances of the four behaviours. 6 fit as specified, 5 more fit loosely, 23 fit only with a visible change, 11 need something the design lacks. No part reaches the 60% I required, two are asked for additions by several apps, and by my own looseness rule the fits are too loose to count.
- **One rule I got wrong: the fold mark.** Every real fold row that draws a mark draws it at the start; I had fixed it at the end. With the mark at the start 6 of 8 would fit. That does not rescue the part: one survivor is still under the "two parts" bar, the correction was made after seeing the scores, and three of the six fold from an inline label, not a whole row. It is a lead for a new design, not a result of this one.
- **The three distances hold pane by pane, and that is all that was measured.** Of 37 panes that state a vertical gap between blocks, 17 already use one value per role, 15 do after changing one to three values by 2 to 10px, 5 do not. Two readers gave the same role to 51 of the 52 gaps both found. What does not hold is one set of values per app: inside the agent manager, `tight` is 0, 2, 4, 8 or 12 depending on the pane. How many panes would move under per-app values was not scored.
- **It clears little.** Tasks: the parts clear 1 of 15 debt files, and a role clears a second. Places: 1 of 11 local parts. Across the fifty panes the parts would own at most 29 of 269 hand-written spacing statements (11%). Most hand-written content spacing belongs to shapes neither half covers.

## What was asked, and what was fixed before scoring

The design has two halves and no part for static content.

**Half 1: four parts, one per behaviour.** A part fixes behaviour and the place of its own pieces. It takes no `className`, `style` or spacing prop. Its look comes from tokens the app's theme sets, with a sub-theme for a region that must differ.

| Part | Behaviour it fixes | It owns | Excluded |
|---|---|---|---|
| `PickList` / `PickRow` | The whole row is one target (`onPick`). `selected` (list `mode`: `action`, `single`, `multi`), `highlighted` / `onHighlight` (a hover linked elsewhere, or the keyboard cursor), `disabled`. Controls inside stay live. Arrow keys move between rows. Content is free `children`, plus `actions` at the end | Row padding, min height, radius, hover / selected / highlighted fills, gap between rows, focus ring | Record lists (DataView), dropdown menu items |
| `FoldRow` | The whole row is the trigger (`aria-expanded`, `aria-controls`, Enter / Space). The part draws the fold mark, **at the end**. `detail` is revealed with the shared fold motion. Controls inside stay live | The detail's start indent and block padding, the mark | A card whose head folds its body, a DataView group header |
| `Facts` / `Fact` | A ruled list of the facts of one thing. Each fact: `lead` (icon or short label, one column per list), the fact (`children`), optional `action` at the end, optional `detail` (then it folds like `FoldRow`) | Rule between rows, min height, block padding, lead column width and gap | One row indented or ruled differently |
| `Notice` | One boxed message that warns. `tone`: `warning` or `danger`. Optional `icon`, free `children`, `actions` after the message | Padding, radius, border, fill, text colour per tone | A band on a surface edge, a bare coloured sentence, a toast, an info or accent note |

**Half 2: three vertical distances.** Content may use only `block` (between blocks of a surface's body), `tight` (between things that belong together) and `label` (a label to what it labels), plus zero. Feature code names the role and never a number. Horizontal gaps are out of scope.

**Stated before any scorer started** (written to a file first; the reviewer checked the wording below against it):

| | Stop condition |
|---|---|
| S1, per part | Kept only if at least 60% of its real instances fit (as specified, or with a shift of at most 4px), from at least 2 apps, after the spot-check. A part that fails is dropped, not grown |
| S2, whole | If fewer than 2 parts survive, or the survivors remove under 10% of the content spacing statements in the sample: build no part |
| S3, distances | Recommend them only if at least 70% of panes that state vertical gaps reduce to the three roles, and two readers give the same role to at least 80% of gaps |
| S4, growth | A part for which panes of 2 or more apps ask for more than 2 additions is cut wrong |
| Looseness | A fit must cite behaviour in the code. If over a quarter of fits are loose, the result is void |

| Predicted | Scored |
|---|---|
| Tasks: 2 or 3 debt files cleared, 6 to 8 of 28 sites (the earlier count: 14 files) | The parts clear 1 file (`triage-card.tsx`); a role clears a second (`chain-connector.tsx`, loosely). The scorers counted one statement per class token in 15 files (48), so the site figures cannot be compared; a part owns 8 of the 48 |
| Places: 2 local parts go whole | 1 (`FactRow`); 2 lose a form |
| Parts remove 10 to 15% of hand-padded sites | At most 11% of the statements in the fifty panes |
| A fifth of vertical gaps shift or need a sub-theme | Not measured in that unit. Pane by pane, 15 of 37 panes need at least one value changed; under one set of values per app it would be more. The prediction was too low |

## Method

Same panes and rules as the 2026-12-04 re-score. I did not score.

- **Four independent scorers**, one rubric, each told that a wrong "fits" is worse than a wrong "does not fit", and forbidden to read any research doc dated 2026-11-27 or later. Three took the fifty panes (17, 17, 16). The fourth took Tasks' 14 debt files and stylesheet and Places' 11 local parts with their call sites.
- For each item: every instance of the four behaviours with its evidence in code and a verdict (`FITS`, `FITS (loose)`, `FITS-CHANGED`, `NEEDS`, `NOT`), content the part would wrongly accept (`WOULD-MISUSE`), every hand-written spacing statement classed as a surface's, a leaf's, a part's or other, and every vertical gap with a role.
- **A fifth agent spot-checked** 18 instance verdicts, 6 `NOT` rows, 3 panes for missed instances, all 8 fold rows, all 8 panes scored as not reducing, and the 3 Tasks files scored as cleared. Before opening any score it gave its own roles to the gaps of six panes.
- Limits: three panes were sampled, not read whole (the transcript, the plugin view, two editor or canvas bodies). Statement counts are the scorers', one per class token. The role agreement is between two readers of one rubric, which inflates it.

## Result: the parts

45 real instances after the spot-check (`NOT` rows left out; an instance drawn by one component in two scored places is counted once):

| Part | Instances | Fits | Fits, loose | Fits with a visible change | Needs an addition | Excluded look-alikes | Would be misused | S1 (fits, loose fits and changes of 4px or less) | S4 (additions asked by 2 or more apps) |
|---|---|---|---|---|---|---|---|---|---|
| `PickList` | 9 | 2 | 0 | 3 | 4 | 40 | 11 | Fails: 33 to 44% | Trips: 4 additions from Deploy, Pages, Places |
| `FoldRow` | 8 | 0 | 0 | 7 | 1 | 19 | 5 | Fails: 0% | No: 2 additions, one app |
| `Facts` | 17 | 2 | 2 | 8 | 5 | 3 | 11 | Fails: 24% | Trips: 3 additions from Events, Mail, Debug, Plugin Studio |
| `Notice` | 11 | 2 | 3 | 5 | 1 | 45 | 13 | Fails: 45% | No: 1 addition |
| All | 45 | 6 | 5 | 23 | 11 | | | | |

- **S1** fails for all four. For `PickList` the range depends on whether a 1px padding change on a loosely fitting row counts.
- **S2** follows: no part survives, so none is built.
- **S4** trips for `PickList` and `Facts` independently.
- **Looseness**: 5 of the 11 fits are loose (45%, over the quarter I allowed), so by the rule the fit counts are void. A void result cannot support building either, and S4 and the needs do not depend on fits, so the conclusion is the same: none.

What each part taught:

**`PickList`: the behaviour is already shared, and most rows are not this.** One of the two clean fits and two of the three changed ones are the existing `Row` primitive (`primitives/css/row`, about a hundred uses in feature code) with `selected`; the other clean fit is Places' own `ResultRow`. The 40 look-alikes are DataViews, menus and tab strips. The additions asked for are one per screen: a row that only lights up and picks nothing (Places), a break before a group (Deploy), an icon-rail form and a per-row tone (Pages). The risk is misuse: record lists such as the spend rows and the attempt pane's conversations have exactly this shape, and an agent would reach for `PickRow` where a DataView belongs.

**`FoldRow`: wrong on one rule, and not rescued by fixing it.** Seven of the 8 real fold rows draw a mark, and all seven put it at the start: Plugin Studio's export groups, the website's install script, Settings' scopes, the agents sidebar's System folder, the closed decisions line, Tasks' shared prompt, Places' earlier answers. Only Places' hours row, which is a `Fact`, has it at the end. The spot-check read all seven in the code and found that with the mark at the start six are plain fits (Plugin Studio's has a rule beside its detail, which no token holds). Their boxes differ in every app (no padding to 8px, with and without a radius or a border), which is what the tokens are for. The eighth is the transcript's row, which draws no mark and needs a node column with a rail and a footer outside the fold. Three cautions on the six: the website's, Settings' and Tasks' triggers are an inline label or caption, not a full row, which the scorers recorded and the spot-check passed over, and making the whole row the trigger changes how they behave; fixing the mark at the start moves it on Places' hours row, which is a real fold with the mark at the end; and S2 forbids a lone surviving part whatever a re-read finds.

**`Facts`: the anatomy is not shared.** The 17 instances disagree on where the value goes: after a lead column (Places, one Events block), at the right edge (Events, Plugin Studio), or under its label (Mail, Plugin Studio, Events). Plugin Studio has two of the three in one app. A list part with one placement moves the others visibly; three placements is a variant per misfit again. The spot-check also struck Tasks' `SettingRow` (10 uses, scored a loose fit in three places): its values are controls, so it is a settings form, the shape `control-panel`'s `Setting` already draws. A scorer called the same shape in Settings a misuse. And `Facts` needs a `lead` kind (icon or label) as a prop, not a token: in the prototype, Places' icon lead under Tasks' look would sit in a 176px label column.

**`Notice`: rare, and already one look where it exists.** 11 boxed warnings against 45 bare coloured sentences, edge bands and stand-in messages. The clean fits are in Settings' config detail and Tasks' triage card, and they already share a look (`rounded-md`, a 30 to 50% tone border, a 10% tone fill, 12px by 8px). The others are floating cards over a canvas (Browser, Prototypes) or a sunken box with only its icon toned (Home): fitting them changes their elevation and alignment. Misuse is the larger number: 13 places where a sentence or an accent note would be boxed, among them Places' note slip, which is drawn in the warning colour and is not a warning.

**Looks inside one app.** The tokens-per-app premise holds for `Notice` and for Tasks' and Places' own rows, and fails in the agent manager: its pick rows are 0px apart in the agents sidebar and 4px apart in a decision card, and its three fold rows have three boxes. A sub-theme per region would be needed from the first app.

## Result: the three distances

| | Panes |
|---|---|
| State no vertical gap between blocks (a lone DataView, viewer, canvas or prose) | 13 |
| Reduce as they are | 17 |
| Reduce after changing values | 15 |
| Do not reduce | 5 |

32 of 37 (86%) reduce, and the two readers gave the same role to 51 of the 52 gaps both found (about ten more were found by one reader only), so S3 passes. The agreement is between two readers of one rubric. Tasks' debt files and Places' parts add no failure (one Tasks card depends on how its 8px card gap is read).

**This is a pane-by-pane result.** A pane "reduces" when each role has one value inside that pane. Nobody scored the panes against one set of values for their app, which is the form a theme token would take.

**The panes that do not reduce.** The 2026-12-04 re-score counted eight and did not name them. This reading also scored eight; the spot-check kept five and refuted three:

| Pane | Why |
|---|---|
| Pages: pages tree | The sidebar's gaps are chosen per pair: 8px, 2px plus a head's own padding, 6px |
| Home: new app | Three block distances in four ordered levels (40px or more, 24, 16), one sized from the container's height |
| Website: download | One column carries 28, 48, 56, 64 and 14px on purpose (its sub-theme calls them the page's score) |
| Website: tips | A distance per pair (8, 10, 20, 16), most off the ramp, matched to its prototype |
| Settings: account | Four ordered levels under one surface (24 > 12 > 8 > 2). Borderline: the spot-checker read it as reducible with a shift |
| Refuted: Website guide, vision, story | The guide's block gaps are band padding (a surface's), and what is left reduces. The vision's are scroll geometry and the story's are margins inside prose, both out of scope |

**What the shifts are.** In the 15 panes, by 2 to 10px: a label gap of 2px beside one of 4 or 8 (six panes), two `tight` values in one pane (2 and 4, 4 and 8, 8 and 12; seven panes), a block gap off its surface's other one, such as 8 or 12 beside 16 or 24 (five panes). In about five of them the change alters which things read as closer (the config notices' issue groups, the transcript's fold detail, a decision's exchanges).

**Values per app do not hold.** Each pane is consistent with itself far more often than an app is with itself. The agent manager's `tight` is 0, 2, 4, 8 and 12 across its panes, and its `block` is 12 in a decision and 24 in a supervisor's pane. By count, 80% of an app's column gaps sit on its three commonest steps (884 column `Stack` gaps in feature code, 710 on their app's top three), which says nothing about roles: the same step is `tight` in one pane and `label` in the next. So per-app values would move panes that reduce today as well as the 15, and how many is unknown.

## The design that the evidence supports

### The three distances

Two of the three already exist, per surface. `surface-parts` declares `--part-gap` ("between the blocks of a body") and `--part-gap-tight` ("inside a group") for each surface, `--part-gap` from the theme tokens `partPaneGap` and `partCardGap` (`ui/tokens/surface-parts`), and a part body already spaces its direct children by `--part-gap`. They do little today because a body is usually one hand-written `Stack` (finding 4 of the Tasks pilot). So the design is to let feature code name them, not to add a second set:

- **Spelling.** A column `Stack` takes a role: `gap="block" | "tight" | "label" | "none"`. `block` and `tight` read `--part-gap` and `--part-gap-tight`; `label` is the one new distance. A row keeps the ramp (`direction="row"`, `Inline`, `Cluster`, `Grid`: about 710 uses in feature code, untouched). No new component.
- **Values.** The surface the content sits in supplies them, from its app's theme: `partPaneGap`, `partCardGap` and their panel sibling exist; `tight` is a fixed 4px per surface today and would become a token, and `label` a new one. So `block` in a card is the card's and in a pane the pane's, and an app sets up to three values per surface kind, not three in all.
- **Relation to `Stack gap` today.** The brief's 2,076 is the 2026-11-27 count; there are 2,531 `gap="…"` props now. 1,077 are column `Stack`s in feature code outside Debug: 193 are `none` and 884 name a ramp step (sm 244, xs 201, 2xs 196, md 135, lg 49, xl 36, others 23). Those 884 are what would be restated, plus about 370 in primitives and Debug before the rule can be a type.
- **Enforcement.** A lint with per-app debt that only shrinks (the mechanism `surface-parts/no-spacing-in-feature` uses): a column `Stack` in a migrated app takes a role. A type (`gap` typed by `direction`) is possible, since `direction` is a prop with four dynamic uses to handle, but a type is global: it can only replace the lint once every column `Stack` in the repo is restated, about 1,250.
- **What it does not do.** A role is still chosen by hand: an agent can write `tight` where `block` belongs. It removes the number, not the judgement. It removes no statement the surface-parts lint counts: gaps were never in that count. And its cost in moved pixels is not known (above).

### The parts

None. What the scores leave as leads, none of them a recommendation to build:

1. **A fold line with the mark at the start.** Six instances in four apps (the website, Settings, the agent manager with Tasks, Places), behaviour already in `primitives/collapsible`, each trigger hand-drawn. About ten spacing statements across the sample. If wanted, it is a new design with its own stop condition and its own reading.
2. **Picking.** `Row` is the shared pickable row. The gaps are states on it (a linked highlight), each asked by one app.
3. **Facts.** Places keeps `FactRow` as a local part. Tasks' `SettingRow` is a candidate for `control-panel`'s `Setting` (not checked here).
4. **A warning box.** About 21 hand-written boxes exist in feature code with near-identical classes. That is a leaf's job (like `Badge`), not a content part with a per-app look.

## What it would remove

| | Total | A surface's | A leaf's | A part's (upper bound) | Other content |
|---|---|---|---|---|---|
| Fifty panes | 269 | 103 | 35 | 29 (11%) | 102 |
| Tasks' 15 debt files | 48 | 13 | 4 | 8 | 23 |
| Places' 11 local parts | 35 | 6 | 6 | 9 | 14 |

"A part's" counts every statement inside an instance, including instances that only fit with a change or an addition. Of content statements alone (a part's plus other), the parts would own 22% in the panes. The earlier design cleared 2 of Tasks' 14 files; this one's parts clear 1 of 15, and a role clears a second.

Where the rest is, by frequency in the scorers' leftovers: record lists that should be DataViews; a label over a value in a grid; boxed neutral or accent notes; sub-headed groups and indented sub-lists; labelled form fields; numbered steps on a rail; entity and page headings in the body; and one-off geometry. That is static content, which this design was told not to give an anatomy.

## The prototype

`proto-1796473592-9aqdn2`. "Today" is a capture of main (2026-12-05). "Design" is HTML drawn from one stylesheet of the four parts and the three distances that names no app; each look is one block of token values.

| Screen | Today | Design, own look | Design, the other app's look |
|---|---|---|---|
| Places: a place's card (`Facts`, a folding fact) | `proto-1796473592-9aqdn2?screen=place-card&view=today` | `proto-1796473592-9aqdn2?screen=place-card&view=design&look=own` | `proto-1796473592-9aqdn2?screen=place-card&view=design&look=other` |
| Tasks: a background supervisor (settings as `Facts`, a fold line) | `proto-1796473592-9aqdn2?screen=role&view=today` | `proto-1796473592-9aqdn2?screen=role&view=design&look=own` | `proto-1796473592-9aqdn2?screen=role&view=design&look=other` |
| Tasks: a decision's options (`PickList`) | `proto-1796473592-9aqdn2?screen=options&view=today` | `proto-1796473592-9aqdn2?screen=options&view=design&look=own` | `proto-1796473592-9aqdn2?screen=options&view=design&look=other` |
| Tasks: a triage warning (`Notice`) | `proto-1796473592-9aqdn2?screen=notice&view=today` (drawn from the literal classes of `triage-card.tsx`: main shows no stale triage today) | `proto-1796473592-9aqdn2?screen=notice&view=design&look=own` | `proto-1796473592-9aqdn2?screen=notice&view=design&look=other` |

Visual choices, each a chip:

| Choice | Values | Link |
|---|---|---|
| The three distances, painted | `guides=distances` (blue block, green tight, red label); `guides=parts` outlines the parts | `proto-1796473592-9aqdn2?screen=place-card&view=design&guides=distances` |
| Where the fold mark sits | `fold-mark=start` (what the hand-drawn fold lines do; the default) or `end` (as scored, and what Places' hours row does) | `proto-1796473592-9aqdn2?screen=role&view=design&fold-mark=end` |
| How a picked row shows | `selected=fill`, `bar`, `check` | `proto-1796473592-9aqdn2?screen=options&view=design&selected=bar` |
| The warning box | `notice=tinted` (today's), `outlined`, `bar` | `proto-1796473592-9aqdn2?screen=notice&view=design&notice=bar` |
| One set of distances per app, or a pane keeps its own | `rhythm=app` (the decision card takes the app's 24 / 12 / 8) or `pane` (it keeps 12 / 4 / 4) | `proto-1796473592-9aqdn2?screen=options&view=design&rhythm=app` |

What it shows that the scores also say: under the other app's look the Places hours lines sit 12px apart, because Tasks' `tight` is not Places' `tight`; and the decision card loosens visibly under `rhythm=app`.

Limits: the place card's photos and pin are left out and its icons are approximate; the supervisor's pane draws its settings as `Facts`, which the spot-check says they are not (it is a settings form, kept because it is the Tasks screen whose spacing is debt); the triage failure stays a bare sentence in both views, as in the code; the prototype sets the three distances per app look, the simpler form the doc no longer recommends; the design views were compared with the captures by eye, not measured; hover and focus are live, the fold and the pick work, the fold has no motion.

## Decisions for the user

| # | Decision | Recommendation |
|---|---|---|
| 1 | Build the four parts as specified, or none | **None.** S1, S2 and S4 each say so, and the fits are too loose to count |
| 2 | The three distances as roles on column `Stack`s (`block`, `tight`, `label`), built on the gaps `surface-parts` already has | **Adopt as the direction; build nothing yet.** S3 passes pane by pane (32 of 37 panes, 51 of 52 roles agreed). It restates 884 gaps, removes none of the counted spacing debt, and its cost in moved pixels is unmeasured |
| 3 | Measure that cost before anything is built: re-read Tasks' and Places' panes against one set of values per surface kind per app, and count the panes and pixels that move | **Yes, first.** It is a reading, like this one. Without it the choice below is a guess |
| 4 | One set of values per app (panes move; the agent manager's `tight` runs from 0 to 12 today), or a pane may keep its own through a sub-theme (nothing moves, and the hand-picking moves into sub-themes) | **Decide after 3.** My lean is per app with the shifts shown as before/after pairs, since consistency is what D3 asked for, but the evidence here contradicts it for the agent manager. `rhythm=app` against `rhythm=pane` shows the difference on one card |
| 5 | A fold line with the mark at the start | **Not from this design.** If wanted, a new small design with its own stop condition. The mark's side is a visual choice either way: `fold-mark=start` against `end` |
| 6 | A warning box as a plain leaf primitive, in the look Settings and Tasks already share | **Optional, small, separate.** Not a content part |
| 7 | `PickList` and `Facts` | **Drop both.** `Row` is the pickable row; facts have no shared anatomy |
| 8 | The rest of content spacing (about three quarters of it in this sample) | **Leave as written, behind the per-app debt entries.** Four designs have now failed on content; nothing here supports a fifth |

## Spot-check

18 instance verdicts checked against the code. Every cited fact was true (one line number off by one). Six verdicts changed, applied in the counts above. In the tables below † marks a row that holds a corrected verdict; the row's text and the tables' total lines are the scorers' own and are not edited:

| Item | Scored | Corrected | Why |
|---|---|---|---|
| 13 config detail, invalid banner (`Notice`) | NEEDS | FITS-CHANGED | The issue list fits in `children`; the actions move under it |
| 19 decision detail, options (`PickList`) | NEEDS | FITS-CHANGED | Unpicking is the caller's `onPick`; the rows shown without a draft are static |
| 42 event source detail, caveats (`Facts`) | NEEDS | Not an instance | A label over free-text lines is static content |
| 40, T6, T7, T8: Tasks' `SettingRow` (`Facts`) | FITS (loose), NEEDS | WOULD-MISUSE | Its values are controls: a settings form. So `setting-row.tsx` is not cleared |
| 10, 11, 31: Website guide, vision, story (distances) | DOES-NOT | 10 reduces; 11 and 31 out of scope | Band padding, scroll geometry, prose margins |
| 32 account (distances) | DOES-NOT | Kept, borderline | Reducible with a shift on one reading |

It found no missed instance in five panes scored empty, and all six `NOT` rows it checked were what the code is. Its judgement: verdicts about right, leaning harsh (three NEEDS that were changes or leftovers, three website panes), one lenient call (`SettingRow`).

## Review

An independent agent reviewed a first draft against the score files, the pre-stated conditions, the code and the prototype, told to find what was wrong. It confirmed the statement totals, the instance table, the distances table and the gap counts, and found thirteen problems. Acted on:

| Finding | Change |
|---|---|
| The draft recommended building the fold line, which S2 forbids (one survivor), after a correction made post hoc | Now a lead for a new design; its three inline-label triggers and Places' end-mark row are stated |
| The draft recommended one set of values per app while its own evidence contradicts it, and quoted pane-by-pane shifts as that option's cost | The result is stated as pane by pane; measuring the per-app cost is now the first decision; the range is 2 to 10px |
| `surface-parts` already has `--part-gap` and `--part-gap-tight` per surface; the draft added three new tokens and said the existing ones apply to nothing | The roles are built on the existing two; only `label` is new |
| The looseness rule was waived | The fit counts are declared void, with why the conclusion stands |
| S4 was not reported; S1's percentages left out changes of 4px or less | Both columns added |
| The same component was counted twice for `PickList` and once for `FoldRow` | One rule: 45 instances |
| "2 files cleared" counted one cleared by a role; predictions were in other units than the scores | Stated per cause; the mismatches are said |
| "Once an app is clean the rule is a type" | A type is global: about 1,250 column `Stack`s first |
| Prototype: a rule naming an app in the parts stylesheet, a "today" warning drawn by the design's own styles with invented text, a boxed failure the code draws as a sentence, `fold-mark` defaulting to `end` | All four fixed |
| Counts: 30 part statements (29), `Row` uses, `sm` 245 (244), the guide's verdict | Corrected |

Not acted on: redrawing the supervisor screen without `Facts` (kept, with the caveat in the prototype's limits), and checking whether this reading's five panes are among the 2026-12-04 eight, which that doc did not name.

## The scores

Verdicts are the scorers'; † marks a row the spot-check corrected (above). "N not" counts excluded look-alikes. Spacing is surface / leaf / part / other. Ids such as 13a are the scorers'.

### The fifty panes

| # | Pane | App | Instances of the four behaviours | Would-misuse | Spacing S/L/P/O | Distances |
|---|---|---|---|---|---|---|
| 1 | replay | Deploy | PickList: NEEDS, group break (extra space before a group's first row, no arrow keys today); 4 not | 1 (Blocked accepted by Notice warning; Facts name clash) | 3/2/2/1 | REDUCES-SHIFT: tight 8 in Blocked vs 4 elsewhere, 8→4 (or 4→8); no reading change |
| 2 | servers root | Deploy | none; 1 not | 0 | 0 | NO-GAPS |
| 3 | event source run | Events | Facts 3a: FITS-CHANGED, value pushed right edge, goes after shared lead column; Facts 3d: NEEDS, grid placement of facts, label above value, cells in columns; Facts 3e: FITS, lead col w-32 = token, no rules; 4 not | 2 (3b, 3c accepted by Notice danger/warning) | 5/0/0/2 | REDUCES-SHIFT: label 2→4, tight 12→8; no flip of what reads closer in call body |
| 4 | files preview | Files | none; 0 not | 0 | 0 | NO-GAPS |
| 5 | home root | Home | none; 1 not | 0 | 1/0/0/0 | REDUCES |
| 6 | pages tree | Pages | PickList 6a: NEEDS, icon-rail form (glyph alone, label as accessible name) + per-row tone; 3 not | 1 (6b: PickRow accepts field-shaped button) | 0/0/2/2 | DOES-NOT: sidebar block gaps chosen per pair (8 / 2+head-pad / 6) |
| 7 | compositions | Plugin Studio | none; 1 not | 0 | 4/0/0/0 | REDUCES |
| 8 | explorer | Plugin Studio | none; 2 not | 1 (stats pass as Facts list) | 1/0/0/0 | REDUCES |
| 9 | song peek | Sonata | none; 0 not | 0 | 7/0/0/0 | REDUCES |
| 10 † | guide | Website | none; 1 not | 1 (Notice warning would take soon-note) | 2/0/0/0 | DOES-NOT: block distance from per-role rhythm scale 36/48/64/72/80/112 |
| 11 † | vision | Website | none; 1 not | 0 | 5/2/0/7 | DOES-NOT: scroll-story viewport-unit geometry, not gaps; prose 8/12 two tights |
| 12 | backup run | Debug | Facts 12a: FITS-CHANGED, Grant access moves to row's end (action); Facts 12b: NEEDS, nested sub-list in a fact with own sub-heading, indented; 2 not | 1 (12c: Notice danger takes bare coloured text) | 0/0/0/3 | REDUCES-SHIFT: Targets rows 4→2; no relative change inside Targets |
| 13 † | config detail | Settings | Notice 13a: FITS; Notice 13b: NEEDS, detail region after the actions inside the box; Notice 13c: FITS(loose), "after the message" does not say where; Notice 13d: FITS-CHANGED, actions move from own right-aligned row to after message; 2 not | 1 (13f: settings row passes as Fact) | 0/1/4/2 | REDUCES-SHIFT: block 12→8; in invalid notice issues 8 vs lines 4 collapse to 4=4, issues stop reading as groups |
| 14 | all conversations | Agent manager | none; 1 not | 0 | 0 | NO-GAPS |
| 15 | shell output | Agent manager | none; 2 not | 1 (SO:231 "output file is gone" passes as Notice warning) | 3/0/0/0 | REDUCES |
| 16 | conversation | Agent manager | FoldRow 16a: NEEDS, leading node column with rail beside detail + always-shown footer outside fold; Facts 16d: FITS-CHANGED, inline key: prefix becomes lead column, wrapped value no longer wraps under key; 3 not | 1 (16c: FoldRow without detail draws static timeline line) | 10/2/2/3 | REDUCES-SHIFT: tight 2/4/8 to one value, 4→2 and 8→2 (or reverse); changes what reads closer |
| 17 | plugin view | Plugin Studio | FoldRow 17a: FITS-CHANGED, chevron start→end, border-l rail lost; Facts 17b: FITS(loose), badge as lead; Facts 17c: FITS(loose), trailing runtime text must live in children; Facts 17d: NEEDS, lead-less fact; Facts 17e: NEEDS, lead-less fact + sub-headings; 2 not | 0 new (XR UsesGroup would be pushed in) | 1/0/6/5 | REDUCES-SHIFT: 1→2; XR:80 8→12; PD:37 12→2 if tight, or 12 as label |
| 18 | stats | Agent manager | none; 0 not | 0 | 3/0/0/0 | REDUCES |
| 19 † | decision detail | Agent manager | PickList: NEEDS, single mode with deselect on re-pick + read-only state (rows with no target, not dimmed); 3 not | 1 (Notice warning would take "has finished" caption) | 0 | REDUCES-SHIFT: tight 2→4, 8→4 or answer box 4→8; exchange sides read as close as answer lines; label 2→4 no |
| 20 | supervisors spend | Agent manager | none; 3 not | 1 (PickList action mode takes spend rows; agent reaches for PickRow not DataView) | 0/2/0/2 | REDUCES-SHIFT: 14→block (12 or 16); if caption gets label, title→caption binds closer |
| 21 | web page | Browser | Notice: FITS-CHANGED, centred text/button go start-aligned, action after message, overlay elevation lost; 1 not | 0 | 0/2/1/0 | REDUCES |
| 22 | sites index | Deploy | none; 1 not | 0 | 3/0/0/1 | REDUCES |
| 23 | event list | Events | none; 1 not | 0 | 0 | NO-GAPS |
| 24 | files home | Files | none; 1 not | 0 | 0 | NO-GAPS |
| 25 | new app | Home | Notice: NEEDS, place under message for inline flow panel replacing actions (sign-in run); also FITS-CHANGED, actions stacked under message must move after it; 1 not | 0 | 4/0/1/2 | DOES-NOT: three block distances (≥40/12cqh, 24, 16) in four ordered levels |
| 26 | block detail | Pages | none; 0 not | 0 | 0 | NO-GAPS |
| 27 | composition detail | Plugin Studio | PickList multi: FITS-CHANGED, whole row (meta included) becomes target, chip pill look becomes row fill; 2 not | 0 | 0 | REDUCES |
| 28 | prototype detail | Prototypes | Notice Deleted: FITS-CHANGED, badge pill becomes icon+text in toned box, float lost; Notice Problems: FITS-CHANGED, same; Notice deleted-read error: FITS(loose), children = inline error + Retry; 0 not | 0 | 2/0/3/0 | REDUCES |
| 29 | settings config index | Settings | none; 2 not | 0 | 0 | NO-GAPS |
| 30 | download | Website | FoldRow: FITS-CHANGED, chevron start→end, trigger inline label not full row, detail indent 24 only roughly matches; 2 not | 1 (Notice warning would take Disclaimer caveats) | 4/5/1/8 | DOES-NOT: one column carries block 28, 48, 56, 64, 14 chosen per pair |
| 31 † | story | Website | none; 1 not | 1 (FoldRow takes UpdateSkill card, drops its box) | 6/3/0/33 | DOES-NOT: ~eight block distances per block kind, asymmetric above/below |
| 32 † | account | Settings | FoldRow: FITS-CHANGED, chevron start→end, trigger inline caption not full row; 5 not | 0 | 2/2/2/1 | DOES-NOT: 12 > 8 > 2 under block 24, four levels |
| 33 | config nav | Settings | none; 3 not | 1 (Notice would take stranded-config band, boxing it in header) | 4/0/0/0 | NO-GAPS |
| 34 | agent side | Agent manager | none; 2 not | 1 (Facts would take labelled form fields) | 1/0/0/0 | REDUCES-SHIFT: label 8→4 (or 4→8); same relation, closeness unchanged |
| 35 | agent report | Agent manager | none; 3 not | 1 (ReportCard error fold card accepted by Notice danger) | 7/0/0/1 | REDUCES |
| 36 | recovery | Debug | none; 4 not | 2 (record rows by PickList; row error by Notice danger) | 6/0/0/6 | REDUCES-SHIFT: tight 8 vs 2, 8→2 or 2→8; no closeness change; REDUCES once rows are a DataView |
| 37 | exhibits | Debug | none; 1 not | 0 | 0 | NO-GAPS |
| 38 | notifications | Debug | none; 1 not | 0 | 0 | REDUCES: the gap sits inside the DataView row |
| 39 | decisions | Agent manager | none; 2 not | 0 | 2/0/0/0 | NO-GAPS |
| 40 † | supervisors shared | Agent manager | Facts: FITS(loose), settings holding editors not facts; top-aligned lead has no spec prop; 3 not | 1 (radio rows: PickList single accepts dropdown options) | 1/0/1/1 | REDUCES |
| 41 | activity | Deploy | none; 1 not | 0 | 2/0/0/2 | REDUCES |
| 42 † | event source detail | Events | Facts status: FITS-CHANGED, value moves from right edge to after shared lead column, rule appears unless width 0; Facts caveats: NEEDS, lead placed above the fact; 5 not | 1 (Facts would take schedule form) | 0 | REDUCES-SHIFT: Status block 8→12 (caveats move further from facts); label 2→4 no closeness change; 8 row gap becomes Facts row padding |
| 43 | sorting check | Mail | Facts measures: NEEDS, lead above the fact (labels not short); Facts per-bundle/decider: FITS-CHANGED, numbers move from 8px after name to shared lead column, rules appear unless 0, heading has no place; 2 not | 1 (SortingOff accepted by Notice warning) | 1/0/0/0 | REDUCES-SHIFT: NP:76 12→16, stat rows 4→8, measure label→value 0→4; heading→rows and label→value become one distance |
| 44 | release detail | Plugin Studio | Facts info rows: FITS-CHANGED, value moves from right edge to after lead column, rules appear unless 0; Facts artifact: FITS-CHANGED, label moves from above path to lead column, path wraps; 3 not | 0 | 0/0/0/1 | REDUCES-SHIFT: label 2 (Artifact) vs 8 (Logs), one changes by 6px; closeness unchanged |
| 45 | prototype present | Prototypes | none; 0 not | 0 | 4/2/0/1 | NO-GAPS |
| 46 | tips | Website | none; 4 not | 2 (Facts would take tips list; PickList action would take grid cards) | 5/12/0/16 | DOES-NOT: distance per pair (8, 10, 20, 16), mostly off the ramp, pixel-matched to prototype |
| 47 | agents root | Agent manager | FoldRow SF: FITS-CHANGED, fold mark start→end, detail indent 20px→trigger's 4px text start; PickList SF: FITS, arrow keys added by part; 2 not | 0 | 1/0/3/0 | REDUCES-SHIFT: 16→24 (empty slot, no visible change); 12 becomes tight; no closeness change |
| 48 | workflow node | Agent manager | none; 1 not | 1 (Facts would take "Depends on" line) | 0 | REDUCES: if badges→deps is tight, 12→4 |
| 49 | exhibit | Debug | none; 2 not | 1 (Facts would take Theme label+select) | 1/0/0/1 | REDUCES |
| 50 | conv decisions | Agent manager | FoldRow ClosedDecisions: FITS-CHANGED, fold mark start→end; PickList Options: FITS-CHANGED, row gap 4 here vs 0 in pane 47 same app, one changes 4px unless sub-theme; 3 not | 3 (static options by PickList and by Facts; earlier-exchanges by FoldRow) | 2/0/2/0 | REDUCES-SHIFT: tight 2→4; 8→4 (or 8→12); exchanges sit as close as answer rows |

### Tasks' debt files

| File | Instances | Spacing statements, S/L/P/O | File verdict | Distances |
|---|---|---|---|---|
| T1 attempt-view/attempt-pane.tsx | none; 1 not (conversation rows: record list, would need hover-only actions); would-misuse 1 (PickList takes it) | 10: 2/1/0/7 | UNTOUCHED: 0 of 10 go (OTHER 7, SURFACE 2, LEAF 1); 3 would be PART if rows taken as PickRows | REDUCES-SHIFT: rows→Launch 6→2 (tight) or 6→8 (block); as tight Launch reads closer |
| T2 automations/prompt-section.tsx | none; 1 not (2 destructive captions) | 2: 0/2/0/0 | UNTOUCHED (LEAF): 0 of 2 go | REDUCES |
| T3 decisions/page-block/task-decisions-block.tsx | none; 1 not (typeahead dropdown, would also need keyboard cursor from outside input); would-misuse 2 (picker rows, popover trigger Row) | 5: 1/0/0/4 | UNTOUCHED: 0 of 5 go (OTHER 4, SURFACE 1) | REDUCES |
| T4 decisions/submit-bar.tsx | none; 1 not (hint caption) | 2: 2/0/0/0 | UNTOUCHED (SURFACE): 0 of 2 go | NO-GAPS |
| T5 decisions/task-decisions-panel.tsx | FoldRow "N closed": FITS-CHANGED, chevron start→end, detail indent 0 so token 0; 2 not; would-misuse 1 (panel head) | 4: 2/0/2/0 | PARTLY 2 of 4; the 2 remaining are SURFACE | NO-GAPS |
| T6 † supervisor-roles/events-section.tsx | Notice "N events gathering": FITS(loose), "after the message" ambiguous, status not warning; Facts SettingRows: FITS(loose), no dim; 2 not; would-misuse 1 (StreamRow records) | 6: 3/0/1/2 | PARTLY 1 of 6; remaining SURFACE 3, OTHER 2 | REDUCES (DOES-NOT if card-to-card 8 is block: 8 vs 24 in T7) |
| T7 † supervisor-roles/role-detail.tsx | Facts settings card: NEEDS, `dimmed` state on a Fact (dim opacity-50 forbidden today); FoldRow SharedPromptPeek: FITS-CHANGED (loose), chevron start→end, detail indent 16→18 or 0; 1 not | 2: 1/0/1/0 | PARTLY 1 of 2; remaining is SURFACE | REDUCES-SHIFT: two tight in one card 12→8 or 8→12; closeness order unchanged |
| T8 † supervisor-roles/setting-row.tsx | Facts: FITS(loose), editable setting counts as fact; `dim` NEEDS dimmed (counted at T7); `top` becomes part's lead alignment; 0 not | 1: 0/0/1/0 | CLEARED 1 of 1 | NO-GAPS |
| T9 task-description/description-view.tsx | none; 0 not; would-misuse 1 (PickRow takes click-to-edit box) | 1: 0/1/0/0 | UNTOUCHED (LEAF): 0 of 1 | NO-GAPS |
| T10 task-draft-form/chain-connector.tsx | none; 0 not | 1: 0/0/0/1 | CLEARED (loose): 1 of 1, becomes tight gap in parent; 2px holds only if theme tight is 2 | REDUCES |
| T11 task-draft-form/task-draft-form.tsx | none; 1 not (bare coloured sentence + frame around whole form); would-misuse 1 (Notice danger takes whole form) | 1: 0/0/0/1 | UNTOUCHED (OTHER): 0 of 1 | REDUCES |
| T12 task-events/task-events.tsx | none; 2 not (PushRow, attempt boxes); would-misuse 1 (push rows) | 3: 0/0/0/3 | UNTOUCHED (OTHER): 0 of 3 | REDUCES (REDUCES-SHIFT 8→4 if L240 read as tight) |
| T13 task-preprompt/preprompt-pill.tsx | none; 1 not (dropdown menu items) | 1: 1/0/0/0 | UNTOUCHED (SURFACE): 0 of 1 | NO-GAPS |
| T14 task-triage/triage-card.tsx | Notice stale: FITS; 1 not (failed sentence); would-misuse 1 (stat grid by Facts) | 2: 0/0/2/0 | CLEARED 2 of 2 | REDUCES-SHIFT: label 2→4; L80 8→12 or 8→4; order kept |
| T15 spend/spend.css | PickList .sp-glance: FITS-CHANGED (loose), lone pickable row; padding 10/11 not one token (1px); Enter only today, part adds Space; 0 not | 7: 1/0/2/4 | PARTLY 2 of 7 (PART 2); remaining SURFACE 1, OTHER 4 | REDUCES-SHIFT: 14→12 or 16 (off ramp); legend 3→2 or 4; order kept |
| **Total (48 statements)** | | 13/4/9/22 | CLEARED 3 (T8, T14, T10 loose; 4 statements), PARTLY 4 (19 statements), UNTOUCHED 8 (25 statements) | |

### Places' local parts

| Part | Forms and verdicts | Part verdict |
|---|---|---|
| L1 PlaceCardHead | card head with hero (standsOn set); phone sheet form (standsOn null, trailing Close); none is one of the four behaviours; no would-misuse | STAYS: own geometry (media/body overlap head) |
| L2 TintedNote / TintedNoteField | slip lead: NOT (editable accent note in warning colours; would-misuse by Notice warning); page: NOT (info note, overlay accent); pick: NOT (accent note); pick dense: NOT | STAYS: accent/info note, shape the design leaves out of Notice; all 4 forms stay |
| L3 FactRow / FactRowButton / FactRowDetail | FactRow via InfoRow: FITS; FactRowButton + FactRowDetail (HoursRow): FITS-CHANGED, detail indent 24→32 (8px shift) or 0 | GOES: hours detail indent shifts 8px |
| L4 PhotoMasonry / MasonryTile | masonry with tiles; no behaviour | STAYS: own geometry |
| L5 MediaPill / MediaPillButton | light Owner pill; scrim author pill; 1/n button; all leaves, no behaviour | STAYS: leaf work |
| L6 ResultRow / ResultRowItem / ResultRowBody | ResultRow with open: FITS; ResultRow without open: NEEDS, highlight-only row (no onPick) in a PickList; ResultRowItem: NEEDS, same highlight-only row; ResultRowBody: NOT (DataView row content) | LOSES-A-FORM: open form goes; Item and no-open go only with the NEEDS addition; Body stays |
| L7 FoldTitleLine / FoldSummaryLine | FoldTitleLine "Collapse sidebar": NOT (surface head folds body; would-misuse); "Expand sidebar": NOT; FoldSummaryLine: FITS-CHANGED, fold mark start→end, aria-controls added, indent 0 | LOSES-A-FORM: FoldSummaryLine goes; FoldTitleLine stays (surface head/chrome) |
| L8 FilterBox / FilterChipGroup / FilterDropPill | FilterBox with footer; chip group drop zone; dashed drop pill; drag and drop only, none of the four | STAYS: own geometry (chip groups, drop zones) |
| L9 MenuNote | read-only note in tag row's menu; no behaviour | STAYS: floating chrome (menu content, out of scope) |
| L10 PickBarFrame | spot form; pick hint; no behaviour | STAYS: floating chrome |
| L11 ChipRail | phone chips; no behaviour | STAYS: floating chrome |
