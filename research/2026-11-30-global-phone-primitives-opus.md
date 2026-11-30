# Phone and touch: the shared primitives

Task: task-1796052493-z6t8kx. A design doc: no code changed.

## Context

The seven gap docs (`research/2026-11-14-{pages,places,sonata,agent-manager,files,keyboard-party,prototypes}-ux-gaps.md`) and the seven phone prototypes found the same handful of failures in every app:
- hover-only controls
- 24–32 px targets
- fixed-width popovers and panels
- desktop Miller columns
- nothing that knows about the on-screen keyboard or the notch

Each app has to work around these on its own today, because the only phone signal is `useIsMobile()`. It is a width check with about 5 call sites (`ui-kit/web/hooks/use-mobile.ts`).

This doc designs the shared layer, so that the per-app phone designs (decisions D2–D9 on the session task) become mostly composition. It reuses what exists wherever it can, and the survey found more than expected:

| Need | Already exists |
|---|---|
| Media-query reads | `useMediaQuery` in `primitives/dom/render-mode` (the sanctioned render-time `matchMedia`) |
| Control heights | `--control-height-{xs,sm,md,lg}` vars + `ControlSizeProvider` (`ui-kit/web/theme/control-size.tsx`); `control-size/no-adhoc-density` lint bans per-instance sizes |
| Density tokens | `ui/tokens/density` token group, painted by the theme engine |
| Hover reveal | `primitives/hover-reveal` (single affordance) and `primitives/row-actions` (trailing clusters); `hover-reveal-safety` lint (only couples opacity with pointer-events) |
| Overlays | `primitives/overlay/*` (popover, cursor-menu, floating-surface, hover-popover, floating-action — already touch-aware, …) over Base UI ui-kit; popover widths capped at `--available-width` |
| Bottom sheet | ui-kit `Sheet side="bottom"`, and phone-actions' own sheet (grabber, scrim, slide) |
| Pane stack + Back | `primitives/pane` route store; `pane-chrome.tsx` already draws Back when `ancestorsHidden`; `layouts/full-pane` is the screen-stack renderer; `layouts/host` mixes |
| Toolbar overflow | `primitives/adaptive-bar` (moves overflowing items into a `⋯` panel) |
| Drag | `useChromePointerSensor` (`sortable-list`), "the one pointer sensor every drag primitive mounts" (4 `useSensors` sites) |
| Pinch / pan | `overlay/image-viewer/web/internal/stage-gestures.ts` |
| Phone chrome | `apps-core/phone-actions` (the ⋯ button, `PhoneActions.Action` slot, its sheet) |
| Narrow DataView | `COMPACT_BREAKPOINT = 360` band in `data-view-toolbar.tsx` (rows and toolbar only) |

These are missing entirely:
- `pointer: coarse` / `hover: none` signal (only the media player has one)
- `visualViewport` use
- `viewport-fit=cover` (the viewport meta is plain, in `framework/web-core/web/index.html`)
- `env(safe-area-inset-*)` (media player only)
- long-press, swipe, touch drag activation
- close-on-navigate for the sidebar drawer
- adaptive overlay
- column dropping in tables
- overflow in view tabs

## Principles

1. **Two axes, never one.** *Room* (compact width: the frame and layout) and *input* (coarse pointer, no hover: targets and affordances) are separate. A tablet is roomy and coarse. A narrow desktop window is compact and fine. A touch laptop is roomy and fine, with touch occasionally.
2. **The primitive decides; apps don't branch.** A popover, a row's ⋯, a pane's Back, a button's height adapt inside the primitive. Feature code should almost never read the input mode. When it does (for example, Keyboard Party choosing on-screen keys), it reads one hook.
3. **Enforce at the primitive (rung 1), guard the raw escape hatches (rung 3).** Every guard names the flaw it compensates for, as CLAUDE.md requires.

## The primitives

### P1. Input mode and room — `primitives/dom/input-mode` (new, small)

- `useInputMode(): { pointer: "fine" | "coarse"; hover: boolean; room: "compact" | "regular" }`.
  - Built on `useMediaQuery`: `(pointer: coarse)`, `(hover: hover)`, and the viewport width under 768 px.
- Written as attributes on `<html>`: `data-pointer="coarse"`, `data-hover="none"`, `data-room="compact"`. They are updated on `change` events, never polled.
  - New Tailwind variants in `ui-kit/web/theme/app.css` beside `dark` / `rail`: `coarse:`, `no-hover:`, `compact:`. CSS-only adaptation needs no React.
- **Override** for testing and for people who prefer it: a *Touch mode* view option (Auto / On / Off) in the action bar's view-options popover, beside phone-window's *Open phone window*.
  - It forces the attributes, so a laptop can show the phone frame with fine pointer, or touch sizing.
  - This answers the root task's "how do I test it on my laptop".
- `useIsMobile()` becomes `useInputMode().room === "compact"`; its ~5 call sites migrate, and the hook is deleted.
- A component deciding layout from its own box still uses container queries / `Grid minCellWidth` (the css skill's rule). `room` is for frame-level choices only: stack navigation, sheets, phone chrome.
- **Enforcement:** extend `dom-access-safety` so `matchMedia` with `pointer`/`hover`/`max-width` is reachable only through this plugin. Guard comment: *Compensates for: raw media queries let each app pick its own breakpoint.*

### P2. Safe areas and the viewport meta — part of P1's task

- Viewport meta: `width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content`.
- Tokens `--safe-top/right/bottom/left` = `env(safe-area-inset-*)`, in a `ui/tokens` group.
- The edge-touching primitives consume them, so apps never do:
  - app-shell root
  - `ViewportOverlay`
  - the bottom sheet (P5)
  - the keyboard dock (P6)
  - the phone-action button's clamp
  - the toast stack
- Enforcement is rung 1: these are the only things that should sit at a screen edge. A `fixed` + `bottom-0`/`left-0` outside `overlay/*` and app-shell would be a lint (rung 3).

### P3. Touch-sized controls — the density token group gains a coarse layer

- The theme engine learns **conditional token values**: a token group may declare `coarse: { … }` overrides, painted under `:root[data-pointer=coarse]`.
  - The `density` group uses it to raise `--control-height-*` (xs 24→32, sm 28→36, md 32→40, lg 36→44), `padRow*` and `panelRowH`.
  - The `data-view` group raises its row height to ≥ 44.
  - One place, no per-app restyling, and a user's density preset still applies on top.
- **44 px hit, not 44 px look:** `Button` / icon buttons / checkbox / switch / row chrome get a `coarse:` hit-area extension (an `::after` inset to `--hit-min: 44px`). An 18 px checkbox stays 18 px, but takes a 44 px tap.
- Enforcement is rung 1:
  - `DensityControlled` already bans per-instance `size`.
  - `--control-height-*` overrides in feature code are flagged by `control-size/no-adhoc-density`, extended to CSS-var overrides like tree-row-chrome's `[--control-height-xs:…]`.
- Verified by P11's audit.

### P4. No hover-only affordance — make the reveal primitives touch-complete, then fence them

- **`hoverRevealTarget` / `row-actions`:** under `no-hover:` the target is visible and live at rest. The `⋯` of a row is always drawn on touch, and a long-press on the row opens the same menu (P8). Every current user is fixed by construction.
- **`hover-popover` / `hover-card` / `tooltip`:** on `no-hover`, a long-press on the trigger opens them, and tooltips also become the button's accessible label. The trigger's click keeps doing what it did.
- **Keyboard hints:** the `shortcuts` primitive's key badge (`⌘⏎`, `/`, `Esc`, menu-item hints like `R`, `F`) renders nothing on `no-hover`. A phone has no such keys.
- **Pointer-idle chrome** (`use-pointer-idle`, prototypes present): on touch, a tap toggles the chrome instead of waiting for a pointer to idle.
- **Enforcement:** widen `hover-reveal-safety`.
  - Outside `hover-reveal`, `row-actions` and `overlay/*`, it bans any class that hides on rest and shows on hover: `group-hover…:opacity|visible|block|flex|pointer-events`, `hover:opacity-100` on an `opacity-0` element, `invisible group-hover:visible`.
  - Guard comment: *Compensates for: Tailwind lets any element be hover-gated; the reveal primitives are the touch-complete path.*
  - The migration list is the lint's first run: ~31 `group-hover:opacity` files and ~64 `opacity-0` files. Examples: `page/editor/block-rail.tsx`, `sonata/progress/scrubber/progress-bar.tsx`, `data-view/gallery/data-card.tsx`, `places-sidebar.tsx`, `window-tab-strip.tsx`.
- Canvas-drawn hover (Places pins) can't be linted. It gets the same rule in the map primitive: a tap on a pin shows its name chip before anything opens (`pin-layer` gains a *preview* state).

### P5. One adaptive overlay — `overlay/sheet` (new) and a presentation switch inside the overlay primitives

**`<BottomSheet>`** is promoted from phone-actions' sheet:
- grabber, scrim, drag-to-dismiss
- `detents` (`peek | half | full`)
- `modal` true/false
- padded by `--safe-bottom` and lifted by `--keyboard-inset` (P6)
- phone-actions then renders through it.

Two uses:
1. **Automatic, for transient overlays.** `popover` (`InlinePopover`), `DropdownMenu`, `select`, `cursor-menu` and `Dialog` read `room`: on compact they render their content in a modal `BottomSheet` (full width, max 90 dvh); on regular, unchanged. Consumers pass nothing. A menu's items become 44 px list rows. A dialog becomes a sheet or full-screen (`size="full"` dialogs).
2. **Explicit, for persistent panels.** `<AdaptivePanel side="end" sheet={{ detents }}>`: a side panel on regular, a non-modal detented sheet on compact.
   - It is the replacement for app-specific fixed-width panels (Places' 372 px list and 340 px card, Sonata's Song pane, Agent manager's task panel).
   - DataView's `asideEnd` renders through it.

Never converted:
- `floating-surface` (caret and selection menus: they go to the keyboard dock, P6)
- `tooltip` (P4)
- `surface-overlay` (already fills the tab)

**Enforcement:** rung 1, since the switch is inside the primitive. Direct imports of Base UI `Popover`/`Menu`/`Dialog` outside ui-kit and `overlay/*` are already rare. A boundary/lint rule keeps it so: *Compensates for: Base UI positioners have no phone form.*

### P6. On-screen keyboard — `primitives/dom/keyboard-inset` (new) + `<KeyboardDock>`

- **One `visualViewport` listener** (`resize`/`scroll` events) writes `--keyboard-inset` and `--visual-viewport-height` on `<html>`. `useKeyboardInset()` is for the rare JS reader.
  - With `interactive-widget=resizes-content` (P2), Chrome Android already shrinks the layout. iOS Safari doesn't, which is why the listener is needed.
- **`<KeyboardDock>`** is a bar that sits on the keyboard's top edge while an editable inside its scope has focus, and otherwise rests at the bottom (or hides).
  - It is used by the agent composer, Pages' editing toolbar, the Wish sheet, Places search results and Files' rename.
- **Consumers that adapt automatically:**
  - `BottomSheet`'s max height and offset
  - `floating-surface`'s collision box (it clamps to the visual viewport, so slash menus are never under the keyboard)
  - the toast stack
  - the phone-action button, which hides while the keyboard is up
- Enforcement: rung 1. Nothing should read `window.innerHeight` for layout. `use-floating-bar-safe-area` and the global bar already do, and they migrate.

### P7. Stack navigation on compact — inside `layouts` and app-shell

- **Miller on compact paints only the active pane.** `MillerColumns` (and so `PaneLayoutHost`) renders like `FullPane` when `room=compact`: `route.at(-1)` only, with `ancestorsHidden = true`.
  - `pane-chrome.tsx` already draws Back from `pane.useBack()` in that state.
  - The route store is unchanged, so the URL, deep links and desktop layout don't move.
  - One rule: the Back label names the parent pane's title (`‹ Documents`).
- **Edge swipe back:**
  - `full-pane` gets an interactive left-edge swipe (P8 `useSwipe`) that slides the pane out and calls `pane.useBack()`.
  - It is disabled inside iOS Safari's own edge zone, where Safari's history-back already pops the pane, since panes are in history. It is enabled in a standalone PWA and on Android.
- **Sidebar drawer closes on navigate:** app-shell's `SidebarProvider` subscribes to the pane route store and calls `setOpenMobile(false)` on any route change.
- **Pane header on compact:** one row.
  - Back, the title (wrapping to 2 lines), then AdaptiveBar's `⋯` for everything else.
  - The second header row (Agent manager's 8–9 icons) collapses into the `⋯`. That is AdaptiveBar's existing job, given less width.
- Enforcement: rung 1, since apps don't opt in. An app that wants a different phone root (Agent manager's tab bar, D3) contributes a `PhoneNav` (P10) rather than branching the layout.

### P8. Touch gestures — `primitives/dom/gestures` (new)

- **`useLongPress(onLongPress, { ms = 450, slop = 8 })`:**
  - pointer events, `pointerType === "touch"` (or pen)
  - cancels on move or scroll
  - `navigator.vibrate(10)` where supported
  - suppresses the following click and the native callout (`-webkit-touch-callout: none` on the target only)
- **`cursor-menu` binds it:** every right-click menu also opens by long-press, at the press point. Files rows, Pages blocks, gallery cards, task rows and pins get a context menu on touch for free.
- **Touch drag:** `useChromePointerSensor` gets a touch activation constraint (`delay 250 ms, tolerance 8`).
  - Drag handles get `touch-action: none`, rows keep `pan-y`.
  - Every sortable list, rank-reorder and the Pages editor (which still uses raw `PointerSensor`, and migrates) drag by touch.
- **`useSwipe({ axis, threshold, velocity })`:** used by edge-swipe back (P7), sheet dismiss (P5), preview prev/next (Files, Prototypes versions) and row swipe actions if an app picks them.
- **`usePinchZoom(ref, { min, max, doubleTap })`:** extracted from `image-viewer/stage-gestures.ts`, so the image viewer, the Files preview, the Prototypes canvas and the Sonata roll share one implementation.
- **Selection mode:** a long-press on a DataView row (where the view has bulk actions) enters selection.
  - Checkboxes appear and a bottom action bar shows the bulk actions (Mail's triage already has bulk selection).
  - It lives in DataView (P9), not the gesture library.
- Enforcement: the drag primitives already own the sensor, so the existing "one pointer sensor" rule becomes a lint (raw `PointerSensor`/`TouchSensor` outside `sortable-list`). New gestures are rung 1 through `cursor-menu` / `row-actions`.

### P9. DataView phone form

- **Table → stacked rows under a compact container** (a container query on the view, not the viewport):
  - The first visible column is the title, wrapping to 2 lines.
  - The next 2 visible columns form a meta line, and empty ones are skipped (the empty Supervisor column disappears).
  - The row ⋯ shows at rest (P4).
  - The view's own column order is the priority, so there is no new config. A field may set `phone: "hidden" | "meta"` if the default is wrong.
- **Tree indentation** on compact: 12 px a level, capped at 3 levels, deeper levels drawn flat with an ancestor breadcrumb line. Titles stop collapsing to "How t…".
- **View tabs:** `view-switcher` renders through `adaptive-bar` (`AdaptiveBar.Collapsed overflow="panel"`), so tabs that don't fit collapse into one chip showing the current view name and a ▾, which opens a sheet (P5). This fixes Prototypes' "Galle" and Sonata's single icon.
- **Selection mode** (P8) with a bottom bulk-action bar.
- Row height comes from the `data-view` token group's coarse layer (P3).
- Enforcement: rung 1. Domain lists are already DataViews by rule.

### P10. The shared phone frame

The ⋯ button is the one phone entry point. What remains:

- **Global action bar on phone (D6, task-1794628059-ok9gsm, owned there):**
  - On `room=compact`, `ActionBar.Item` contributions render as a list inside a *More* phone action (a `PhoneActions.Action` whose sheet lists them through `action-presentation`).
  - The floating capsule and the health dot don't draw at all.
  - This doc only fixes the contract: no top-right chrome on a phone, and the health status becomes a dot on the ⋯ button.
- **App-scoped phone actions:** `PhoneActions.Action` gains an optional `app` scope, so the focused app can add its own entries (Keyboard Party's *Party settings*, Prototypes' *Request change*, Pages' *Page actions*).
- **Phone nav slot:** `PhoneNav` lets an app contribute a bottom tab bar (Agent manager D3-A: Home / Needs you / Tasks).
  - The frame places it above `--safe-bottom`, and the ⋯ button docks into its end instead of floating.
  - Apps without one keep the floating ⋯.
- **Immersive surfaces:** `usePhoneChrome({ fab: "shown" | "hidden" | "held" })`.
  - `held` means a 2 s press-and-hold to open; it backs D7's grown-up gate.
  - It also exposes honest capability flags: `canFullscreen` (false on iPhone), `canLockKeys`.
  - Users: Keyboard Party, the Prototypes viewer (D9 *handle*), Sonata landscape.
- **Hints per input mode:**
  - A hint with `actOn: "hover"` must also declare `touch: { anchor?, body }`. This is a type error otherwise (rung 2).
  - The *Switch apps* tip gets `touch: { anchor: phoneActionButtonAnchor, body: "Tap ⋯ to switch apps" }`.
  - The engine already waits for an anchor that is not on the page, so nothing else changes.
- **Toasts** sit above the ⋯ and the keyboard (P6), full width on compact, and developer-audience toasts collapse into the ⋯ dot instead of covering the thumb zone (AM-11, Files-9).

### P11. Phone audit — `e2e/phone-audit.ts` (new, the verification for everything above)

- Drives an app at 390×844 with `--touch` (coarse, no hover).
- It reports:
  - interactive elements under 44 px of hit area
  - interactive elements with `opacity: 0` or outside the viewport
  - horizontal overflow
  - overlays wider than the viewport
  - hint anchors missing
- Every gap doc measured these by hand. As a script, each per-app task ends with "audit shows 0", and the primitives' tasks prove themselves on all seven apps at once.
- Not a push gate at first: a report. It can become a check per app once each app reaches zero.

### Dropped or merged from the brief

- Brief item 9 (safe areas) merges into P1/P2's task: the same viewport-meta change, too small alone.
- Brief item 3 (targets) stays separate from P1, because it is a theme-engine change.
- Items 2 and 7 split differently: long-press is a gesture (P8), and the hover lint and reveal fix are P4. P4 depends on P8.
- Added:
  - Touch mode override (P1)
  - key-hint suppression and pointer-idle (P4)
  - `AdaptivePanel` for persistent side panels (P5)
  - app-scoped phone actions, `PhoneNav` and immersive chrome (P10)
  - the phone audit (P11)

## Build tasks, in order

Sizes: **S** one agent session, **M** one or two, **L** three or more.

| # | Task | Depends on | Size |
|---|---|---|---|
| T1 | Phone audit e2e script (P11) + baseline numbers for the 7 apps | — | S |
| T2 | Input mode + room + Touch-mode override + Tailwind variants + viewport meta + safe-area tokens; migrate `useIsMobile` (P1, P2) | — | M |
| T3 | Coarse token layer in the theme engine; density/data-view coarse values; 44 px hit-area extension (P3) | T2 | M |
| T4 | Gestures: `useLongPress`, `useSwipe`, `usePinchZoom` (extracted), touch drag sensor; cursor-menu long-press (P8) | T2 | M |
| T5 | Touch-complete reveal: hover-reveal / row-actions at rest on touch, long-press for hover-popover/card/tooltip, key hints off, pointer-idle; widened `hover-reveal-safety` + migrate the flagged files (P4) | T2, T4 | L (the migration) |
| T6 | Keyboard inset + `KeyboardDock`; floating-surface clamps to the visual viewport (P6) | T2 | M |
| T7 | `BottomSheet` + overlay presentation switch + `AdaptivePanel`; phone-actions moves onto it (P5) | T2, T6 | L |
| T8 | Stack navigation: Miller on compact, Back label, edge swipe, sidebar close-on-navigate, one-row pane header (P7) | T2, T4 | M |
| T9 | DataView phone form: stacked rows, tree indent, view-tab chip, selection mode (P9) | T3, T5, T7 | L |
| T10 | Phone frame: app-scoped actions, `PhoneNav`, `usePhoneChrome`, hints `touch` variant, toasts (P10); the action-bar half is D6's task-1794628059-ok9gsm, sequenced with it | T7 (+ ok9gsm) | M |

These can run in parallel after T2: T3, T4, T6, T8, and T7 once T6 lands. The critical path is T2 → T6 → T7 → T9.

## Before / after, per primitive and per app

| | Agent manager | Pages | Places | Sonata | Files | Keyboard Party | Prototypes |
|---|---|---|---|---|---|---|---|
| **P1/P2 input + safe areas** | Touch mode testable from a laptop; composer clears the home bar | Content stays clear of the notch in landscape | Map full-bleed under the notch; search pill below it | Landscape roll uses the sides past the notch | Bottom bars clear the home bar | Bead trail no longer under the iPhone home bar | Edge-to-edge frame respects the notch |
| **P3 44 px targets** | 26 px header/composer icons → 40 px, 44 px hit | 14 px to-do box keeps its look, 44 px tap; header 28→40 | 24 px fit / 28 px filter buttons → 44 hit; tag rows 32→44 | toolbar, rail, loop buttons ≥ 44 | rows 30 → 44+ (token) | grown-up buttons (until D7 hides them) | version arrows 20 px, swatches, card actions 30 px → 44 hit |
| **P4 no hover-only** | sidebar row pin and ⋯ visible on touch; tooltips by long-press | block rail `+` / grip reachable (shown on the focused block); toggle chevrons visible | tap a pin shows its name chip; `⌘⏎` and `/` hints gone | scrubber section labels and loop buttons visible on touch | row ⋯ always visible on touch | — | gallery card actions show a ⋯ at rest; `Esc` / `R` / `F` hints gone; full screen chrome toggles by tap |
| **P5 adaptive overlay** | Wish is a full-width sheet (send reachable); model / preprompt pickers are sheets | slash menu and block menu are sheets (or the dock); page ⋯ a sheet | list and card become one detented sheet (`AdaptivePanel`); tag picker a full-height sheet | Song pane a closed-by-default sheet; view options a sheet | row ⋯ menu a sheet; rename / new folder a sheet | settings popover a sheet | options picker, versions and size popover are sheets |
| **P6 keyboard** | composer docks on the keyboard; transcript keeps its height | editing toolbar docked above the keyboard; slash menu never covered | search results fit above the keyboard | — | rename field above the keyboard | — | Wish composer above the keyboard |
| **P7 stack nav** | Tasks → Task → Conversation one screen each, Back + edge swipe; drawer closes on pick | page list → page with Back (or drawer that closes on pick) | — (single surface) | Library → Song with Back | folder → folder, Back named after the parent, edge swipe | — | gallery → prototype with Back |
| **P8 gestures** | long-press a task row: its menu | long-press a block: select + menu; drag the grip by touch | long-press the map: add a place (app uses `useLongPress`) | pinch the roll (optional); drag loop handles | long-press: select mode; swipe between previews; pinch an image | (app uses multi-pointer itself) | pinch / double-tap zoom the canvas; swipe versions |
| **P9 DataView phone form** | task list: wrapped 2-line titles, empty Supervisor column gone, shallow indent | page list rows | in-view list rows | library view tabs → one chip | rows with a Kind / date meta line; select mode with Move / Rename / Trash bar | — | gallery tabs → one chip ("Gallery ▾") |
| **P10 phone frame** | `PhoneNav` tab bar (Home / Needs you / Tasks) with ⋯ docked; no top-right chrome over pane headers | *Page actions* in ⋯; no action bar over the header | no health dot over the search | no dot over the toolbar | no launcher over the sidebar toggle | ⋯ hidden or `held`; *Party settings* in ⋯; honest Lock | *Request change* in ⋯ (Wish about this prototype); viewer immersive (`fab: hidden` + handle) |

## What D2–D9 become once these exist

These assume each decision's recommended option (all eight are still open). D6 is the frame task itself, so it is listed in P10, not here.

- **D2 Places (sheet + chips + zoom + quick):**
  - The list and card move into one `AdaptivePanel` with detents.
  - The tag tree and filter become sheets.
  - Pin names show by zoom level in `pin-layer`, plus the tap-preview from P4.
  - The search pill collapses its Filter/Sort/View into the chip row.
  - The initial fit accounts for the sheet's peek.
  - Long-press the map to add a place, and add a locate-me button (geolocation).
  - Remaining app work: **M** (the map fit and chip row are app-specific).
- **D3 Agent manager (tab-bar + grouped + drill):**
  - Stack nav, the sheets, the keyboard dock and the task list's phone form come free.
  - The app contributes `PhoneNav` (Home / Needs you / Tasks).
  - It folds consecutive tool calls into one line ("grouped": a transcript change that helps desktop too).
  - It puts the Prompt first in task detail on compact.
  - It drills into subtasks.
  - It drops the pinned prompt banner on compact.
  - Remaining: **M**.
- **D4 Pages (drawer + chips + bar):**
  - Touch drag, block long-press menus, sheets, the dock and 44 px targets come free.
  - App work:
    - the editing toolbar's content inside `KeyboardDock` (insert / turn into / indent / move / undo, switching to marks on selection)
    - the slash menu as chips in that dock
    - multi-block select by tap and the block action bar
    - 20 px compact margins
    - reserving the auto-icon row (fixes the 84 px jump on desktop too)
    - the empty-line placeholder
  - Remaining: **L**. The editor is the largest app-specific job.
- **D5 Sonata (follow + comfy + below-keys):**
  - The Song pane sheet, toolbar overflow, scrubber reveal and targets come free.
  - App work:
    - a touch keyboard of ≥ 40 px keys that pans to follow the song (multi-touch, glissando on `useLivePlay`)
    - the transport under the keys
    - the landscape layout with side columns
    - the practice mode, which is new
  - Remaining: **L**. The keyboard is a new instrument surface.
- **D7 Keyboard Party (board + abc + hold-corner + card):**
  - The frame gives `usePhoneChrome({ fab: "hidden" })`, the hold gesture, honest `canFullscreen`, and safe areas.
  - App work:
    - the on-screen key board with letters and pictures and a 123 key
    - multi-pointer play, drag trail, three-finger fireworks
    - the Play card that unlocks audio and warns about the silent switch
    - a lower node cap on phones
  - Remaining: **M**.
- **D8 Files (root + rows + menu, and file actions for desktop too):**
  - Stack nav with named Back, row ⋯, long-press select with a bulk bar, 44 px rows, sheets and pinch/swipe previews all come free.
  - App work:
    - the Browse root screen
    - thumbnails in rows
    - extension-preserving truncation
    - and, independent of phone: rename / move (folder picker) / new folder / upload / download / trash with Undo, server side included
  - Remaining: **M** phone, **L** actions.
- **D9 Prototypes (handle + wish + grid):**
  - The sheets, the view-tab chip, card ⋯, key-hint removal, pinch zoom and immersive chrome come free.
  - App work:
    - the edge-to-edge viewer with a top handle
    - a scoped *Request change* phone action that attaches the prototype, version, options and an optional picked element
    - the 2-column grid
    - version previews with a before/after slider and Restore (helps desktop too)
  - Remaining: **M**.

Without the primitives, each of the seven would re-implement sheets, long-press, the keyboard inset and the stack header. Roughly half of each per-app job above is that shared work.

## Verification

- Each primitive task:
  - unit tests where logic lives (gesture thresholds, the coarse token layer emission, the overlay presentation switch)
  - its `exhibits/` entry shot at 390×844 `--touch` and 1280×800 (desktop unchanged)
  - T1's audit run on all seven apps, with the delta reported
- Per-app tasks end with the audit at zero for that app, `register_before_after` at both sizes, and a real-device pass for what headless can't show:
  - iOS Safari keyboard and edge swipe
  - audio unlock
  - PDF iframe
