# Surface parts: what to keep before more apps migrate

2026-12-01, task-1796156928-sr25x9. An assessment of [`2026-11-27-global-surface-parts.md`](2026-11-27-global-surface-parts.md) after its three tests. It changes no code and deletes nothing: the user decides from it.

Sources: the design doc in full; `surface-parts` on main; the Places pilot in its worktree (`att-1796053611-qk2zxr`, not pushed), whose section "As implemented: Places pilot" is not on main yet. "Counted" means counted for this doc with `rg` on those two checkouts. An independent agent checked a first draft against the same sources; "Review" at the end says what it changed.

## Recommendation

1. **Sort the list by evidence, not by kind.** Three tiers (below): what a real screen uses, what the Tasks pilot will test, and what nothing has tested or is planned to test. Only the third tier is frozen.
2. **Frozen means**: it stays in the file and its exhibits, a screen that fits it may use it, no app is asked to migrate onto it, nothing is added to it, and the lint message stops listing it as the way through. Delete or revive after Tasks, on the user's go.
3. **Keep the lint rule as it is until Tasks reports**, and fix the local-part path now (rules below). Narrowing the rule is a candidate, not a recommendation: I could not write a narrow rule that is not shaped like the incidents.
4. **Run Tasks on the surfaces only**, with no content part and no rhythm change, judged on the counts at the end.

The reading behind it: what a real build used is the frame (a surface's bars, body inset, edge placement, state). Everything else on the list is supported by readings, and the one reading that was later built was wrong about which parts absorb the sites.

## The three results, read together

| | Predicted or scored by reading | Built |
|---|---|---|
| Places | A classifier: "six parts absorb about 34 of 42" (card body, callout, facts, rows among them) | 16 of 44 places, all through `Panel`, `Full` and `State`. No content part, no `Card` |
| First twenty panes | 5 / 10 / 5 before and after the recut; a part owns 36% of spacing sites | Nothing built |
| Second twenty (held out) | 9 / 7 / 4; 38% of sites. Seven of the nine are a lone DataView or a redirect; the last five changes were not re-scored | Nothing built |

- The pane scores are careful body-level readings and Places' 16 of 44 (36%) agrees with their share. What Places adds is the composition: the share that held is all frame.
- The list went 11 parts / 30 props, 15 / 37, 18 / 50, then 4 more props on `Panel` in Places. The in-sample score did not move; the held-out one is mostly panes with no content.
- A content part fixes structure, type and distance together, and screens vary all three (the recut found each rhythm role spanning three to five steps across panes). So a content part fits an existing screen only if the screen may change. Every test asked for no visible change. Whether a standard look is wanted is a visual decision that has not been put to the user.

## The list in three tiers

Uses are JSX sites, counted in the Places worktree. On main no app renders any part (counted: 0 outside exhibits).

### Tier 1: used by a real screen. Keep

| Part / prop | Evidence |
|---|---|
| `Panel` `header`, `footer` | 6 panels in 4 files. Places' band disables went from 7 to 2 (both in one local part) |
| `Panel layout="fill"` | Added in Places: the list sat 4px low without it |
| `Panel skin="card"` | Added in Places, 2 uses. A card-skin panel is a card that scrolls, so `Panel` and `Card` may be one surface with a skin. Decide in Tasks. Low confidence |
| `Panel media` | Added in Places, 1 site feeding two cards, and bent: the place card's head and text live in it. Watch |
| `keep` (Pane, Panel) | Added in Places. Not layout: it fixes a shared scroll-restore site |
| `Full` | 2 uses |
| `State`, plain | 3 uses. It must own its text style (Places wraps its text) |

These four `Panel` props exist only in the Places worktree. They and the pixel shifts they caused (4 to 12px, traced to three skin rules, shown as pairs) are the frame's real cost: the frame is not free either.

### Tier 2: no real use, tested by Tasks. Keep until it reports

| Part / prop | Evidence |
|---|---|
| `Pane` `toolbar`, `footer`, `layout` `flow` / `fill` / `reading` | 58 strip sites and 16 reading columns in the app. Never rendered in an app; no Places site fit it. Replacing `PaneScroll` is its test |
| `Card` head (`title`, `icon`, `hint`, `actions`, `meta`, `collapsible`), `toolbar`, `footer`, `layout="fill"` | What `section-card` and `detail-sections` draw (counted: 17 files import them). No Places site fit a `Card`. `meta` and the fixed head type are the least sure: 4 scored panes reject the type |
| `Panel toolbar` | 0 uses in Places; 3 held-out prototypes |

### Tier 3: no real use, no test planned. Freeze

| Part / prop | For (all readings) | Against |
|---|---|---|
| `Rule`, `Pinned` | The `edge` placement of a hairline and of a pinning band; 73 band disables; 3 scored panes | Unused in Places (its rules span the text column). `Pinned` unused in the second twenty. The likeliest to come back: Tasks may need either |
| `Pane overlay`, `Pane wide`, `Card maxHeight`, `Card media`, `State tone` / `centred` | 4, 7 and 5 scored panes | Never built in an app. `overlay` "owns no placement" per its scorers. `centred` was tried in Places and removed as a regression |
| `Head` standalone | 6 scored panes | 4 reject its fixed type. Its anatomy lives on in `Card` |
| `Section` (`label`, `count`, `hint`, `actions`, `collapsible`), `Group` | 92 body-inset sites, shared with Panel bodies | Overlap with a Card's head, noted by both scorers. `Group` only carries rhythm, which no build has exercised |
| `Rows` (`lead`), `Row` (`icon`, `hint`, `trailing`, `selected`, `onSelect`) | 80 prototypes | One line, 28px, unruled. `css/row` already has a `Row` |
| `Disclosure` (`label`, `hint`, `initial`), `Facts` (`items`, `ruled`) | 22 and 27 sites | Places' three fold triggers and its fact list did not fit |
| `Callout` (`tone`, `icon`, `actions`) | 16 sites | Places' 5 notes did not fit. The closest miss: its reviewer judged them expressible with an accent tone and a compact size |
| `Option`, `Timeline`, `Strip` | 44 sites, 7 and 44 prototypes | Unused in Places and in the second twenty |

The one miss every test names is **a row that is not one line of text**. `Row`, `Option`, `Facts` and `Disclosure` each cut a corner of it. If tier 3 is revived, merging those four into one row box with free content comes before any new part. I am not confident that fits without a visible change either.

## Places' nine local parts

Counted: nine declared parts export 19 components, 16 with one call site. Their files hold 31 padding or margin statements; the app's other files hold none (one primitive spacing prop the lint does not see remains, `Column inset`). The lint reported 61 before.

| Reading | Parts |
|---|---|
| App-specific geometry | `PlaceCardHead` (an overlap in px of the pin), `FilterBox` (drop zones), `PhotoMasonry` (a column flow; its `px-xs` is a hand-written body inset inside a `Full`) |
| The missing shared row | `ResultRow` (restates the row pad and hover fill), `FactRow` (its fold-out restates the label indent, `pl-xl`) |
| Leaf work, not a surface shape | `MediaPill` (a `Badge` look), `TintedNote` (a tinted box) |
| Thin: one element with a class | `FoldLine` (two unrelated buttons under one name), `MenuNote` (hard-codes another plugin's menu inset) |

**As it ran, "local part" is an escape hatch with a name.** The file is exempt from the whole rule, so it may pad anything, and three of the nine restate a surface's own distance by hand. About half of the app's spacing statements moved rather than went away. The threshold set before the pilot was 4; Places has 9, its reviewer called 4 thin.

What would make it a design path:

- A local part states what is inside its own box and never a surface distance: it lands on `text` by doing nothing, or on `edge` in a `Full`.
- A leaf look is a task on its leaf primitive, not a local part.
- One element with a class and one call site is not a part. The census (`./equin exempt list --local-parts`) prints lines, call sites and padding statements per part, so a thin one shows in review.

None of this is enforceable by the lint: it is review discipline plus a visible count. That is a weak rung, and it is the honest one available.

## The lint

**Bought in Places:** bars, body insets and state stand-ins moved onto surfaces (16 places); band disables 7 to 2; no `rail-*` class left; the debt entry deleted. **Not bought:** the other places are the same classes in nine exempt files, and the migration added 4 props to a shared part.

**The ratchet** (`debt-only-shrinks`, per-app entries) held and costs little. Keep it.

**The rule.** A narrower rule (ban `rail-*`, `<Inset>`, margins, `space-*`, `style` padding; allow a padding class) would dissolve seven of the nine local parts. I do not recommend it yet:

- The lint cannot tell a body wrapper's `p-md` from a note's, so hand-padded bars and bodies stay writable inside a surface. The design doc says it itself: rung 1 covers the parts only.
- A list of banned spellings is the shape that failed in slices 1 to 3.
- Two of the Places local parts (`PhotoMasonry`, `FactRow`) contain exactly the surface-distance padding the narrow rule would allow.

So the choice is between a wide rule that moves padding into exempt files and a narrow rule that lets some of it back onto region edges. Tasks can price both: run it under the rule as it is and record, per leftover statement, which side it falls on.

**Consequence to accept meanwhile:** a new app is linted from its first file. With tier 3 frozen it builds content from frozen parts where they fit and local parts where they do not.

## The alternatives

| | Costs | Buys |
|---|---|---|
| **A. Keep all 18, continue** | If Places is typical (unknown): per app about a fifth of its component lines rewritten (848 of 4,496 deleted, 555 new lines of local parts) and about nine exempt files, over 63 debt units. The list keeps growing by test. If the rhythm parts are adopted, most screens change visibly | The design's full aim: one look across apps, content an agent cannot misplace, a closed vocabulary for the fidelity eval. None of it measured yet |
| **B. Evidence tiers** (recommended) | Gives up "feature code writes no spacing" for content until a build supports it. Hand-picked values inside content stay. Still pays the frame's costs: skin shifts per surface, props found per pilot, and the `PaneChrome` change | What a build has shown: edges, bars, body inset, state, the ratchet |
| **C. Stop, back to the rail** | Keeps 10 variables, 50 utilities, 4 lint rules, 85 disables and the three traps the parts' proofs close. No test argues for it | Nothing, unless `Part.Pane` cannot replace `PaneScroll` |

A and B need the same `PaneChrome` work. They differ in whether Tasks' content is also rewritten onto tier 3.

**What would change the answer**

- Towards A: the user wants a standard look. Show one real screen (the Places card) in a prototype with variant chips: as today, and built from the content parts. Tier 3 is then judged on that, not on pixel-neutrality.
- Towards A, weak: Tasks leaves sites that a frozen part would take unchanged. The sample is small (about 20 content sites), so this can suggest, not decide.
- Towards C: `Part.Pane` cannot keep the floating header, the kept scroll offset or `VirtualRows` without a visible change.

## The Tasks pilot under B

1. `Part.Pane` becomes the pane's scroller as an **opt-in body mode of `PaneChrome`**. Only Tasks' panes switch.
2. `section-card` and `detail-sections` draw a `Part.Card` at today's token values. This is not small: 17 importing files across about nine apps change with it, so it ships with before/after of every screen it reaches.
3. Content inside the cards stays as written.

Tasks is a thin test of content (counted: 35 spacing lines in 21 files and 7 declarations in one stylesheet, about 10 of them body wrappers a `Pane` takes). It is a real test of `Pane` and `Card`, which is what it should be judged on:

| Count | Pass |
|---|---|
| Before/after pairs: Tasks and every screen the two hosts reach | Identical, or each shift traced to a named skin rule and accepted by the user |
| Spacing statements removed by a surface, against moved to an exempt file | At least the body wrappers and bar strips removed; report both numbers |
| Props added to `Pane` or `Card` | At most one each. More: the cut is wrong, stop (Places added four to `Panel`) |
| Each leftover statement: legal under the narrow rule or not; restates a surface distance or not | Reported. This prices the lint choice |
| Local parts declared, with the census columns above | Reported; none thin |
| `rail-*`, `<Inset>`, rail disables in Tasks | 0 |
| Other apps' pane scrollers | Untouched |

## Not decided here

- **Landing the Places pilot.** Tier 1 assumes it lands: its four `Panel` props are not on main. It is reviewed and its shifts are shown as pairs; I would land it as it is and leave its nine local parts declared until the lint choice is made.

## Low confidence

- `Pane`: the piece that reaches every app is the least tested.
- Whether `Panel` and `Card` are one surface. One app's evidence.
- Whether to narrow the lint. Stated as open on purpose.
- Whether `Rule` and `Pinned` belong in tier 3 or beside the surfaces. They are edge placements like `Full`, but only `Full` has a use.
- Places is one small app whose pane is a map; nine local parts may not be typical.
- Figures quoted from the design doc carry its margins (±10 to 15%).

## Review

An independent agent checked the first draft against the sources. It agreed with freezing the content parts and testing `Pane` and `Card` in Tasks, and found: use counts that were text matches, not JSX sites (17 / 5 / 6 are 6 / 2 / 3); a keep-or-freeze line drawn by kind where the evidence is the same on both sides, now the three tiers; "narrow the lint" in the headline against "not before Tasks" in the body, and a mitigation that does not hold, now an open choice with its risk; alternative A's cost inflated and its benefits omitted; B called pixel-neutral when the frame caused every Places shift; the claim that the pane scores overestimate, which Places does not support; host reach undercounted (13, is 17); Tasks presented as a strong content test. All are corrected above. Not acted on: moving the per-part tables to an appendix.
