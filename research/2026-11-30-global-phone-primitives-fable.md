# Shared phone and touch primitives

Design for task-1796052701-jiu70j. Output: a plan, not code. A second, independent design of the same brief exists; this one was written without reading it.

## Context

equin is being made usable on phones. Seven gap investigations (`research/2026-11-14-*-ux-gaps.md`) and seven phone prototypes found the same problems in every app. Fixing them app by app would write the same sheet, the same long-press and the same 44px override seven times. This doc designs the shared building blocks, says how each is enforced, and says what is left for each app once they exist.

Sources: the seven gap docs, the seven prototypes (`~/.equin/apps/prototypes/<id>/index.html`), and a code inventory of what already exists.

Limits of the evidence: no gap doc used a real touch device or a real on-screen keyboard. Everything was measured at 390×844 in emulation. The plan includes a real-device pass (task B11).

## What the inventory changed

Five findings shaped the design more than the brief did.

1. **Hover-revealed controls are unreachable on a phone today, not just awkward.** The repo is on Tailwind v4, where `hover:` and `group-hover:` only apply under `@media (hover: hover)`. There is no sticky-hover fallback. On a phone, every control hidden behind `group-hover` can only be reached by keyboard focus. (Confirm against the installed Tailwind build in B4; the worktree had no `node_modules` to read.)
2. **The hover-reveal primitive already exists**, in two layers: `primitives/hover-reveal` (54 files) and `primitives/row-actions` (24 files, "the ONLY row-action cluster in the app"). Each keeps its reveal classes in one constant. A touch path added there reaches most of the app at once. About 30 other files hand-roll `opacity-0 group-hover:opacity-100` (the Pages block rail is one).
3. **Control sizes already come from tokens only.** `Button` has no `size` prop; height comes from `--control-height-*` in the `density` token group, through the `control-*` utilities, and lint (`control-size/no-adhoc-control`) bans ad-hoc sizes. So "44px on touch" can be one token change, not a restyle.
4. **Miller columns already show one column below 600px**, and `full-pane` already draws only the leaf. What is missing is Back, the swipe, and the drawer closing. Stack navigation is a small extension, not a new layout.
5. **Layout in this codebase adapts to its container; nothing adapts to the input device.** Miller measures its row, the DataView toolbar measures its band, `rail:` is a container query. That rule is right and the design keeps it. What does not exist is any touch signal (the media player has a private one).

## The model

Two questions, kept separate:

| Question | Answered by | Used for |
|---|---|---|
| **How is the user pointing?** (device) | `touch` = `(hover: none) and (pointer: coarse)` | sizes, hover reveal, drag activation, hiding shortcut hints |
| **How much room is there?** (space) | the container's measured width, as today; `phone` = viewport under 768px for things that belong to the whole window | one pane or several, table or rows, popover or sheet, drawer, the ⋯ button |

A tablet is `touch` and not `phone`: big targets and no hover, but columns and popovers. A narrow desktop window is `phone` and not `touch`: sheets and stack navigation, but mouse sizes. A touch laptop keeps mouse mode (its primary pointer hovers), and the gesture primitives still answer a finger, because they read each event's `pointerType`, not the mode.

Rule for feature code: **it never asks either question itself.** The primitives ask. This is what makes the constraints hold without per-app work.

## The primitives

Nine, from the brief's ten: safe areas and the keyboard merge into one (P5), and two are added (P10 audit, plus small items folded into P3 and P9). Each section gives what exists, the design, and how it is enforced, using the ladder in `CLAUDE.md`.

### P1. Input mode and phone signals

**Exists.** `useIsMobile()` (ui-kit, 4 consumers). `useMediaQuery` in `primitives/dom/render-mode` (the sanctioned render-time read). A private `TOUCH_QUERY` in the media player.

**Design.** New plugin `primitives/input-mode`:

```ts
useIsTouch(): boolean   // (hover: none) and (pointer: coarse)
useIsPhone(): boolean   // viewport < 768px; replaces useIsMobile
```

Both are built on `useMediaQuery`. Two Tailwind custom variants in `app.css`, next to `dark:` and `rail:`: `touch:` and `phone:`. The breakpoint and the query are each written once, in this plugin.

`useIsMobile` is deleted; its four consumers and the media player move over.

**Enforced.** Lint (rung 3): no `matchMedia`, no `(pointer:` / `(hover:` / `any-pointer` query strings, no `max-md:`-style viewport variants used as a phone test outside this plugin. `No flaw: a media query is a string; the API cannot stop one being written.`

### P2. Hover reveal has a touch path

**Exists.** `hoverRevealTarget` and friends, `useHoverReveal`, `RowActions` (which already folds a wide cluster and takes `alwaysVisible`). Lint `hover-reveal-safety/no-uncoupled-hover-reveal`. `hover-popover` and `floating-action` already open on a first tap (`useDisclosureIntent`).

**Design.** The touch path goes inside the primitives, so a caller cannot write a hover-only control:

- `hoverRevealTarget*`: on `touch:`, the target is visible and clickable. Nothing for callers to do.
- `RowActions`: on touch, the revealed cluster folds to **one always-visible ⋯** that opens its actions as a menu (a bottom sheet on a phone, by P4). Persistent and primary actions stay as they are.
- One opt-out, with the alternative required: `hoverRevealWhen(revealedOnTouch: boolean)` for a control that has no room to be always visible. The caller must pass the state that shows it on touch (for the Pages block rail: "this block is selected", set by long-press).
- Hover *information* (a pin's name, a scrubber's section labels) is not a control. It uses the existing first-tap-opens pattern, or is simply shown on touch.
- `Kbd` (shortcut hints in tooltips and labels) renders nothing on touch. One place.

**Enforced.**
- Rung 1 for everything using the primitives: there is no hover-only spelling.
- Rung 3 for the rest: a `classRules` lint `no-adhoc-hover-reveal` replaces the older rule. A class that hides (`opacity-0`, `invisible`, `hidden`, `pointer-events-none`) together with a `hover:` / `group-hover:` class that undoes it is an error outside the two primitives. Hover used for style (a background) is fine. The ~30 hand-rolled files migrate in the same push, so the rule lands with no debt list. `No flaw: Tailwind classes are strings.`
- The DataView toolbar's compact trigger, which is hover-revealed, is fixed by the same migration.

### P3. Touch sizes from tokens

**Exists.** The `density` token group (`controlHeightXs…Lg` = 24/28/32/36px, row and chip padding, `chromeBarH`, `chromePaneH`), the `control-*` utilities, `ControlSizeProvider`. `defineTokenGroup` keys take `default` and `darkDefault`. No hit-area utility exists.

**Design.** Two layers, because raising every control to 44px visually would break dense bars, and leaving them at 24px fails the thumb.

1. **`touchDefault`** on a token key, beside `darkDefault`. The theme injector emits it under the touch media query. The density group sets, on touch: controls 32/36/40/44px, row padding so a row is at least 44px, menu rows 48px, pane header 52px, a wider control gap.
2. **A hit area of at least 44px** on every control, whatever it looks like: the `control-*` utilities (the one place heights are defined) add a centered pseudo-element sized `max(100%, var(--hit-min))`. `--hit-min` is `0` for a mouse and `2.75rem` on touch. ui-kit's `Checkbox`, `Switch`, `Slider` thumb and swatch get the same.
3. Text inputs are at least 16px on touch (a `touchDefault` on the input type token). iOS zooms the page on focus below that. No gap doc caught it, because none used a device.

**Enforced.** Rung 1: sizes already have no per-call spelling, and the existing lint keeps it so. Measured, not assumed, by the audit in P10.

### P4. One adaptive overlay

**Exists.** ui-kit `Popover`, `DropdownMenu`, `Dialog`, `Select`, `Sheet` (all Base UI). `InlinePopover` (38 files), `CursorAnchoredMenu` (10), `useOpenDialog` (21), `hover-card`. One bottom sheet, private to `phone-actions`. Nothing switches form on a phone. Wish's form has a fixed 536px width.

**Design.**

1. **`BottomSheet` becomes a shared primitive**, moved out of `phone-actions` into ui-kit beside `Sheet`. It gains what the prototypes all draw: a grabber, drag down to dismiss, a scrim, a max height, its body scrolling and handing the drag to the sheet at the top, and the bottom inset from P5 (so it rises with the keyboard and clears the home bar). Geometry from the prototypes: 22px corners, 38×5 grabber, 85% max height.
2. **Overlays turn into the sheet on a phone by themselves.** `PopoverContent`, `DropdownMenuContent`, `SelectContent`, `DialogContent` and `CursorAnchoredMenu` render in sheet form when `useIsPhone()`. Callers change nothing. A submenu pushes inside the sheet. A dialog is a tall sheet. Width roles become "full width", which removes the fixed-width overflows (Wish 536px, the tag picker, prototype options).
3. One opt-out for an overlay that must stay beside its anchor on a phone: `phone="anchored"` (a color swatch, a caret-anchored slash menu if Pages keeps one).
4. **`BottomSheet` used directly, for a panel that is part of the app**, takes `detents` (`peek` / `half` / `full`) and `modal={false}` (no scrim, the content behind stays live). It publishes how much it covers as `--sheet-cover`. Places needs all three; Sonata and Prototypes need a plain one.

Build note: check whether the installed `@base-ui/react` ships a Drawer with snap points and swipe dismiss before writing the drag. If not, build on `useDragGesture` (`primitives/dom/movable`), which the global action bar already uses.

**Enforced.** Rung 1: the form is not the caller's choice. Fixed pixel widths on overlay content are already refused by `PopoverWidth` roles; the Wish form's inline width is removed in this task.

### P5. Viewport insets: keyboard, notch and home bar

**Exists.** Nothing reads `visualViewport`. `env(safe-area-inset-*)` appears only in the media player. The viewport meta has no `viewport-fit=cover`. The dialog already sizes in `dvh`.

**Design.** New plugin `primitives/dom/viewport-insets`:

- `viewport-fit=cover` in the one `index.html`.
- One `visualViewport` subscription publishes CSS variables on `<html>`: `--inset-top/left/right` (the safe areas), `--keyboard-inset`, and `--inset-bottom` = the larger of the home bar and the keyboard. Hook: `useKeyboardInset()`.
- **The app frame's root shrinks by `--keyboard-inset`** (`apps-core/layout`). Anything in normal flow at the bottom of a column (the conversation composer, a search field's results) then sits above the keyboard with no code in the app.
- `KeyboardDock`: a layout primitive for a bar that is *not* in flow. It pins to `--inset-bottom`. The Pages format toolbar and a selection bar use it.
- Who pads: the frame pads top, left and right once. Bottom is padded only by things anchored to the bottom (`BottomSheet`, `KeyboardDock`, the ⋯ button, toasts). A full-bleed app (a map, the Sonata roll, Keyboard Party) declares it and places its own controls with a `SafeArea` primitive.

**Enforced.** Rung 1 for in-flow content (it cannot end up under the keyboard). Rung 3: lint bans `env(safe-area` and `visualViewport` outside this plugin; the media player migrates.

### P6. Stack navigation

**Exists.** Miller: one column below 600px, older columns scrolled off to the left, `chrome.overlayBelow` to lay the leaf over the column before it (Mail). `full-pane`. Pane `useBack()` / `useClose()`. Column motion. The sidebar becomes a `Sheet` on a phone and never closes on navigate. The corner launcher that covered the sidebar toggle is already gone on phones (replaced by the ⋯ button).

**Design.**

- **Miller stack mode.** When one column fits, Miller draws only the leaf and keeps the others mounted but hidden, as `full-pane` does. No resize handles, no collapse bars.
- **Back in the pane header, automatically.** In stack mode a pane that has a parent shows a Back button titled with the parent, from the shared pane header. Apps do not add one.
- **Swipe back.** In a browser tab, the OS edge swipe already goes back, because panes use history; equin adds nothing. Installed as an app (`display-mode: standalone`), there is no browser swipe, so the layout host mounts `useEdgeSwipe` (P7) with the column slide.
- **A pane as a sheet.** `Pane.define({ chrome: { narrow: "sheet" } })`: when it is the leaf in stack mode, it opens as a `BottomSheet` over the pane before it. This is `overlayBelow`'s idea in phone form. Sonata's Song pane and a details pane use it.
- **The drawer closes on navigate.** In `sidebar.tsx` itself: a click on a link inside the phone sheet closes it. No router dependency, and complete, because `link-gesture/no-click-navigate` already forces navigation to be links.
- Headers with many icons use the existing `AdaptiveBar`, which moves overflow into a ⋯ panel.

Not built: a shared bottom tab bar. Only one prototype (Agent manager) proposes it, as one option of three.

**Enforced.** Rung 1: Back and the drawer closing are not the app's to forget.

### P7. Touch gestures

**Exists.** dnd-kit with one shared `useChromePointerSensor`, but four separate `{ distance: 4 }` declarations and no touch constraint, so a drag starts as soon as a finger scrolls, or never. No long-press anywhere. Pinch and pan private to the image viewer (`stage-gestures.ts`). `useDragGesture`. Ten files with a raw `onContextMenu`. A guard that warns when a drag surface forgets `touch-action`.

**Design.** New plugin `primitives/dom/gestures`, plus one change in `sortable-list`:

```ts
useLongPress(onLongPress, opts?)   // 500ms, 8px slop, touch and pen only, haptic where supported
useContextMenu(menu)               // right-click with a mouse, long-press with a finger; one menu
useEdgeSwipe(edge, onSwipe)        // P6
usePanZoom(opts)                   // pinch, double-tap, pan; lifted from the image viewer
useDragSensors()                   // the one sensor set for every dnd-kit context
```

- `useDragSensors()` returns mouse (4px), touch (250ms hold, 8px tolerance) and keyboard sensors, all gated as today. The four local declarations go. Tree reorder, sortable lists, page blocks and DataView reorder then work by touch together.
- `useContextMenu` replaces the ten raw handlers. On a phone its menu is a sheet (P4).
- Long-press also suppresses the OS callout and text selection on its target.

Not built now: a swipe-to-reveal row (one prototype, as an option) and pull-to-refresh (data is live; no prototype asks).

**Enforced.** Rung 1 for drag (no local sensor config left to write). Rung 3: lint bans raw `onContextMenu` and raw dnd-kit sensor construction outside the primitives. `No flaw: DOM event props cannot be removed from JSX.`

### P8. DataView on a phone

**Exists.** Views: table, list, gallery, icons, map. Item action zones (`revealed` / `persistent` / `primary`), all through `RowActions`. A toolbar that measures its band into `compact` / `narrow` / `wide`. The list drops trailing fields by priority. The table never drops a column; it scrolls sideways. `selection` (checkbox multi-select, bulk actions, a bar). View chips in `PillsToolbar`.

**Design.** All keyed on the DataView's own width, like its toolbar, so a narrow pane on a desktop gets it too.

- **Row actions:** an always-visible ⋯ on touch. Free from P2.
- **Table, compact:** rows wrap instead of columns. The title field takes the first line; the other fields flow under it as a meta line, dropped by the list's existing priority order. The column header becomes a sort chip.
- **View tabs, compact:** one chip naming the current view, opening the views as a menu. Never hidden behind hover.
- **Tree indent:** an indent token with a smaller compact value (24px → 12px).
- **Gallery, compact:** two columns; card actions as the ⋯.
- **Selection on touch:** long-press a row enters selection (checkboxes appear); the bulk bar is a `KeyboardDock` at the bottom.
- Search stays reachable in compact (a search icon that expands).

**Enforced.** Rung 1: the views decide; a DataView consumer has no phone option to set. Domain lists are already required to be DataViews, so every list gets it.

### P9. The phone frame

Coordination, not duplication: **task-1794628059-ok9gsm owns the global action bar on a phone.** This design gives it its building blocks and a direction.

- **Action bar.** On a phone the strip is not drawn. Its items (theme, view options, builds, help, notifications, health) appear in the ⋯ button's sheet as one more `PhoneActions.Action`, rendered from the same `ActionBar.Item` slot. The health dot becomes a badge on the ⋯ button. Needs P4.
- **Hints.** The "Switch apps" step points at a launcher phones no longer draw. The app launcher's own phone action carries that anchor instead, so the step lands on the ⋯ button. `actOn: "hover"` and `advanceOn: "anchor-hover"` read as a tap on touch, in the hints engine. A tour step whose anchor can never appear on this device is skipped, not waited for.
- **An app that must not be left by accident.** An app declares `phoneChrome: "hold-to-open"` on its `Apps.App`; the ⋯ button then needs a 2s hold. Keyboard Party uses it.
- **Toasts** stack above `--inset-bottom` and the ⋯ button.
- **Fullscreen** controls hide where the browser has no fullscreen API (iPhone Safari).

### P10. Phone audit script (added)

A repeatable e2e, `primitives/input-mode/e2e/phone-audit.ts --path <app>`, at 390×844 with touch. It reports what the gap docs counted by hand:

- interactive elements whose hit area is under 44px,
- controls that are hidden and have no touch reveal,
- horizontal overflow (`scrollWidth` over the viewport),
- fixed elements under the keyboard or the home bar.

It gives each build task a before and after number, and each per-app task an acceptance test. Report-only at first; a check once the apps are clean.

## Build tasks

Sizes: S = under half a day of agent work, M = about a day, L = several days.

| # | Task | Size | Needs |
|---|---|---|---|
| B1 | Input mode: `useIsTouch`, `useIsPhone`, `touch:` / `phone:` variants, migrate `useIsMobile`, lint (P1) | S | — |
| B2 | Phone audit script (P10) | S | — |
| B3 | Touch sizes: `touchDefault`, density values, 44px hit area, 16px inputs (P3) | M | B1 |
| B4 | Hover reveal touch path: primitives, `RowActions` ⋯, lint, migrate ~30 files, `Kbd` (P2) | M | B1 |
| B5 | Viewport insets: `viewport-fit`, inset variables, frame shrinks for the keyboard, `KeyboardDock`, `SafeArea`, lint (P5) | M | B1 |
| B6 | Gestures: long-press, context menu, drag sensors, pan-zoom, edge swipe (P7) | M | B1 |
| B7 | `BottomSheet` and adaptive overlays (P4) | L | B1, B5 |
| B8 | Stack navigation: Miller stack mode, Back, drawer closes, sheet panes (P6) | M | B6, B7 |
| B9 | DataView phone form (P8) | L | B3, B4, B6, B7 |
| B10 | Phone frame: action bar into the ⋯ sheet (with task-1794628059), hints, hold-to-open, toasts (P9) | M | B5, B7 |
| B11 | Real-device pass on an iPhone and an Android phone; file what emulation missed | S | B3–B10 |

Order: B1 and B2 first, together. Then B3, B4, B5, B6 in parallel (they touch different plugins). Then B7. Then B8, B9, B10 in parallel. B11 last.

Two pieces are worth pulling forward because they are small and fix top-severity gaps alone: the drawer closing on navigate (from B8, no dependencies) and the `RowActions` ⋯ (B4).

## Before and after, per app

What a user sees change from the primitives alone, before any per-app work. "—" means no visible change.

| | Agent manager | Pages | Places | Sonata | Files | Keyboard Party | Prototypes |
|---|---|---|---|---|---|---|---|
| **P2 hover reveal** | Sidebar pin and ⋯ always visible | Block rail no longer dead: long-press a block shows the grip and actions (needs the Pages task for the selection state) | Pin names shown on tap | Scrubber section labels and loop buttons visible | Row ⋯ always visible, no longer over the Size column | — | Card actions as a visible ⋯; version rows at full opacity |
| **P3 sizes** | 26px toolbar icons and the 29px Send get a 44px hit area; rows 44px | Checkbox, header buttons and format buttons hit at 44px | Chips, close X and sidebar rows hit at 44px | Transport and rail icons hit at 44px | Rows grow from 30px to 44px or more | Settings button 44px | Version arrows, swatches and switches hit at 44px |
| **P4 overlays** | Wish and new-child-task forms are full-width sheets; Send is on screen | Page ⋯ menu, color and link pickers are sheets | Tag picker and filter are sheets; the place card and list can be detent sheets (Places task) | Menus are sheets; Song opens as a sheet, not over the player | The ⋯ menu is an action sheet | Settings is a sheet | Options and size pickers are sheets |
| **P5 insets** | Composer sits above the keyboard; transcript keeps the rest | Format toolbar docks above the keyboard | Search results stay above the keyboard | Landscape controls clear the notch | Selection bar clears the home bar | Stage fills the screen; beads clear the home bar | Full-screen viewer clears the notch |
| **P6 stack nav** | Task detail and conversation get Back; the drawer closes after a tap | The drawer closes after picking a page | — (one surface) | Song pane is a sheet over the player; Back from player to library | A visible Back arrow; the drawer closes | — | Back from viewer to gallery |
| **P7 gestures** | Sidebar and task tree reorder by touch | Long-press selects a block; drag blocks after a hold | Long-press is available for drop-a-pin (Places task) | Scrub by drag without the page scrolling | Long-press a row for its menu; drag to move after a hold | — | Pinch and double-tap zoom the canvas |
| **P8 DataView** | Task list: wrapped rows, shallow indent, visible ⋯ | Page list rows 44px or more | The list in the sheet uses phone rows | Library tabs become one chip, not one icon | Wrapped rows show Kind and Modified again; a sort chip; long-press multi-select with a bottom bar | — | Gallery tabs become a chip (no more "Galle…"); two-column cards |
| **P9 frame** | Wish, notifications and health reachable from ⋯; the strip no longer covers the task close button | Same; the header is no longer clipped | Health dot off the search field | Health dot no longer half-covered | "Switch apps" tip points at the ⋯ button | ⋯ needs a 2s hold | Wish reachable; no off-screen strip |

## What the per-app work becomes

Read "D2–D9" as the eight per-app phone-design tasks that were dropped pending this (Pages, Places, Sonata, Mail, Agent manager, Files, Keyboard Party, Prototypes). If the labels mean something else, the table below still holds by app name.

Each becomes "adopt the primitives, then do only what is specific to the app". Adoption is mostly declaration; the remainder is listed.

| App | Adoption (small) | What remains specific to the app | Size after |
|---|---|---|---|
| **Pages** | Block rail uses `hoverRevealWhen(selected)`; format toolbar in `KeyboardDock`; `useDragSensors` | Block selection by long-press and the block action bar; slash menu form above the toolbar; the 250px column and the reserved rail gutter; a "/" placeholder or a + button | M |
| **Places** | Panels become a detent `BottomSheet` with `modal={false}`; tag picker automatic | List/map sheet content and peek states; map fit reads `--sheet-cover` instead of `use-covered-edges`; search field width; long-press to drop a pin; locate me | M–L |
| **Sonata** | Song pane `narrow: "sheet"`; tabs automatic | Keyboard zoom and scroll (88 keys at 4px); toolbar strip reflow; landscape layout; side rail labels | L |
| **Mail** | Already uses `overlayBelow`; gets stack mode and Back | No gap doc exists; investigate first | unknown |
| **Agent manager** | Lists, sheets, composer docking automatic; headers into `AdaptiveBar` | Conversation header density and the sticky first-prompt banner; minimap and floating chips over text; task detail order (prompt first); task search; wide transcript tables scroll in a wrapper | M |
| **Files** | Rows, ⋯, Back, sort chip, selection automatic | Missing operations (rename, delete, new folder, move) in the ⋯ menu; preview: `usePanZoom`, swipe between files, the PDF viewer on iOS; grid view | M |
| **Keyboard Party** | `phoneChrome: "hold-to-open"`; `SafeArea`; full-bleed | A tap plays a random letter: needs an on-screen key strip; Lock without a fullscreen API; audio unlock; drag trail; frame cost | M |
| **Prototypes** | Gallery, sheets, Back automatic | Viewer frame sizing on a phone; `usePanZoom` on the canvas; floating compare buttons; full-screen chrome and key hints | S–M |

Before the primitives, each of these would have included its own sheet, tap sizes, hover fixes and list form. After, six of the eight are M or smaller and none builds a shared pattern.

## Dropped, merged, added

- **Merged:** safe areas (brief item 9) into keyboard awareness (item 5): one plugin, one bottom inset.
- **Dropped:** a shared bottom tab bar; swipe-to-reveal rows; pull-to-refresh. Each has one prototype or none behind it.
- **Added:** the audit script (P10); 16px inputs on touch; shortcut hints hidden on touch; one context menu for right-click and long-press; `hold-to-open` for the ⋯ button; panes that open as sheets; the real-device pass.
- **Already resolved:** the launcher covering the sidebar toggle (three gap docs' top finding) went away when the ⋯ button replaced the launcher on phones.

## Open decisions

1. **Touch control heights.** Proposed: 32/36/40/44px visual with a 44px hit area. The alternative is 44px visual everywhere, which is simpler and looks heavier in bars. Recommended: as proposed.
2. **Dialogs on a phone.** Proposed: a tall sheet. The alternative is full screen for large dialogs. Recommended: sheet, revisit after B7 with real dialogs.
3. **`touchDefault` on tokens.** It adds a second axis beside `darkDefault`. The alternative is a "Touch" density preset the theme picks by media query. Recommended: `touchDefault`, because a preset would let a saved theme opt out of 44px.

## Verification

- B2's audit, before and after each build task, on the seven apps. Targets: zero controls under 44px outside declared exceptions, zero hidden-without-touch-path, zero horizontal overflow.
- Each primitive gets an exhibit in its phone form (`plugin-meta/exhibits`) and a jsdom test of its mode switch.
- Each build task registers a before/after at 390×844 for the apps it changes.
- B11 on real devices for what emulation cannot show: the on-screen keyboard, iOS input zoom, edge swipes, the notch, haptics.
