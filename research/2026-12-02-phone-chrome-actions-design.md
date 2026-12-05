# Phone: chrome actions declared once, placed by each frame

Attempt att-1796228842-qwpj04, under task-1794374217-96rzdn (mobile support).
Status: **design only.** Nothing gets implemented until the user validates it.

## The problem

Say you open Files from Isle. On desktop, the app launcher's popover then offers **Back to Isle**. On a phone, nothing offers it.

The cause is not specific to that action. The launcher's popover lines are JSX written by hand inside `AppLauncher` (`apps-core/app-launcher/web/components/app-launcher.tsx`):

- `Back to <app>` comes through the popover's `HeaderContext`.
- `All apps` comes through its `FooterContext`.

They are not contributions. So the phone's Apps sheet (`apps-sheet.tsx`) cannot draw them unless someone writes them a second time for the phone. P10 already solved this problem once, for the action bar:

- `ActionBar.Item` is declared once.
- The desktop strip draws each item as a button.
- The phone's More sheet draws the same item as a row. `RowsOnlyItem` throws if an item offers no row form.
- A `phone` field on the item says where it goes on a phone: `"own-action"` (Wish), or `{ promoted }` (music while it plays).

The launcher never got the same treatment. The question is how to make that structural, so the next chrome action can't be forgotten the same way.

## Inventory: what desktop chrome offers, and where a phone has it

This comes from reading the code (file:line in the right column). I did not drive a phone for every row.

| Desktop chrome | Actions | Phone today | Where |
|---|---|---|---|
| **App launcher popover** (`AppShell.Brand`; floating launcher in `Apps.Overlay`) | Click: go to the home app. Hover or ↓: grid of the other apps. **Back to \<app\>** (the return stack: `Tab.openedFrom` of launcher apps, then `previousMode`). **All apps**. Search. | The ⋯ → **Apps** sheet has the grid only (`useListedApps`, home app included). **No Back to \<app\>. No All apps line.** No search. | `app-launcher.tsx:175-284`, `apps-sheet.tsx`, `internal/return-target.ts` |
| Brand `form="header"` (sidebar head: app name → the app's own home) | Go to the app's home | Drawn inside the sidebar drawer | `app-brand.tsx:25` |
| Brand `form="icon"` (sidebar-less app) | The launcher | `null` on a phone. The Apps sheet stands in for it. | `app-brand.tsx` |
| **Action bar** `ActionBar.Item` (Improve, Build, Screenshot, Help ?, gear, music, notifications…) | Each item | ⋯ → **More**: one row per item. Wish is its own ⋯ action. Music is a promoted entry while it plays. | `global-action-bar/web/components/phone-bar.tsx` |
| `ActionBar.Lead` (health dot) | Opens the health report | Badge on the ⋯, plus the first row of More | `phone-bar.tsx` |
| **`ActionBar.Glance`** (chips beside the collapsed bar, e.g. Build's **Reload**) | Act now (reload onto the new build) | **Not drawn on a phone.** `phone-bar.tsx` never renders it. | `build/web/index.ts:41` |
| Gear (`ActionBar.ViewOption`: Layout, Full screen, Developer mode, Touch, Mobile view, keyboard simulation, Open in window, …) | View settings | Reached as the gear's row in More | `global-action-bar/web/components/view-options-button.tsx` |
| Help menu (`HelpMenu.Entry`: Replay the tour, Show tips again, Read the guide, Ask equin) | Help | Reached as the Help row in More | `hints/help-menu` |
| **Pane header** (`PaneHeaderSlot`) | Back, Close, **Open in \<App\>** (`PromoteControl`) | Corrected 2026-12-05: mostly reachable already. Drawn alone (`ancestorsHidden`), × becomes the leading Back (`useBack` runs `useClose` while something stands to the left), named in a stack ("‹ Tasks"); a cross-app **Open in \<App\>** is still drawn. Left out on purpose: the same-app re-root ("Expand pane": alone, nothing to detach from) and the "back to the navigator" swap of a pane that stands where its app's navigator column stood (the swap does not know the pane came from the navigator, so alone it would turn a chip's one-tap Back into a detour; the browser's Back and Open in \<App\> remain). One real loss, fixed: Sonata's song peek drew its header band's end (× and Open in Sonata) but no lead, so alone it had no way back. It now draws `PaneLeadControls`, and a `PaneHeaderBand` holding `PaneEndControls` without `PaneLeadControls` throws. | `pane/web/components/pane-chrome.tsx` (`usePaneLead`, `EndControls`), `promote-control.tsx`, `pane-header-band.tsx` |
| Pane / app headers folded by `AdaptiveBar` | Each header's own actions, folded into its own ⋯ | Same as desktop, just narrower. Nothing is lost. | `primitives/adaptive-bar` |
| **Tab bar** (`Apps.TabBar`) | New tab / New window `+`, focus, close, drag to reorder | **No phone path in the code** (no `useIsPhone` in `tab-bar`, `layout` or `surface`). I did not check what a phone actually shows. | `apps-core/tab-bar/web/components/app-tab-bar.tsx` |
| **App rail** (`AppRail` under `Apps.RailFraming`) | Switch app | No phone path either. The Apps sheet duplicates it. | `apps-core/app-rail/web/components/app-rail.tsx` |
| App-scoped phone actions | Keyboard Party's *Party settings* | `PhoneActions.Action` `app` | `config/apps-core/phone-actions/action.jsonc` |
| Embedded tab sets (the demo) | Its own Apps | **Demo Apps** (`perTabSet`) | `phone-actions/internal/owner.ts` |

What is actually lost on a phone:

- **Back to \<app\>** and **All apps / home**, from the launcher.
- **Glance chips**, such as Reload.
- **Tab-bar actions**. Whether a phone should have tabs at all is still open (see the open questions).

Everything else already reaches the ⋯, because it is an `ActionBar.Item`.

## What makes the action bar work, and the launcher not

The action bar is a **slot of actions that can draw themselves as a row** (`action-form`'s `row` rung). Its owner (`global-action-bar`) draws the slot in two places:

- its desktop hosts;
- its phone home: the More sheet, plus `PhoneActions.Entries` for the promoted items.

No action contains any phone code. Each one only declares a `phone` placement, as data.

The launcher breaks that pattern twice:

1. Its actions are not a slot, so nothing can enumerate them.
2. Its phone home (the Apps sheet) draws only the grid.

The fix is to make "a region of chrome actions" a primitive, so that every piece of chrome is built the action bar's way by construction.

## Option A (recommended): chrome regions, each with a desktop host and a phone home

### The primitive

The shared shape is generalised out of `ActionBarContribution`. It goes into `primitives/action-presentation`, because it is web data with no app knowledge:

```ts
/** One action of a chrome region: drawn by the region's desktop host in
 *  whatever form it uses, and by its phone home as a labelled row. */
export interface ChromeAction {
  id: string;
  /** Renders the action, or null while it is not offered (Back to <app>
   *  with nowhere to go back to). The same rule on both frames. */
  component: ComponentType;
  audience?: Audience;            // as ActionBar.Item today
  /** Where a phone puts it. Omitted: a row of the region's phone home. */
  phone?: PhonePlacement;
}

export type PhonePlacement =
  | "own-action"                   // it already IS a ⋯ action (Wish)
  | "fan"                          // always its own entry in the ⋯ fan, while it renders
  | { promoted: Promotion };       // in the fan while under way, else a row (music)

/** Was ActionBarPromotion: an external store, read through one fixed
 *  useSyncExternalStore by the host. */
export interface Promotion {
  subscribe(listener: () => void): () => void;
  isPromoted(): boolean;
}

/** A render slot of ChromeActions (ordered by its jsonc, like any
 *  defineRenderSlot) — the region's one collection. */
export function defineChromeRegion(meta?: RenderSlotMeta): RenderSlot<ChromeAction>;
```

The phone renderers move out of `global-action-bar/phone-bar.tsx` into `apps-core/phone-actions`, written once and generic:

```ts
/** A region's phone home body: every action that renders, as rows
 *  (RowsOnlyItem: an action without a row form throws, naming it),
 *  audience-gated, minus own-action / fan / promoted-at-open ones. */
export function PhoneRegionRows(props: { region: RenderSlot<ChromeAction> }): ReactNode;

/** The region's fan entries — `"fan"` ones, and `{ promoted }` ones while
 *  promoted — each a PhoneMenuEntry. A region owner contributes it once:
 *  PhoneActions.Entries({ id, component: phoneFanEntries(region) }). */
export function phoneFanEntries(region: RenderSlot<ChromeAction>): ComponentType;
```

The rule for a region **owner** is one line: draw your region on desktop however you like, and contribute its phone home. For a launcher that means a `PhoneActions.Action` whose sheet renders `<PhoneRegionRows>`, plus `phoneFanEntries`. An action **contributor** never touches the phone. It writes a `ChromeAction` and, at most, a `phone` field.

`phone-actions` names no region. Each region owner imports `phone-actions`, which is today's dependency direction: `global-action-bar` and `app-launcher` already do.

### The regions, and where each existing action moves

| Region (slot) | Owner | Desktop host | Phone home | Actions |
|---|---|---|---|---|
| `ActionBar.Item` (unchanged name, now `defineChromeRegion`) | `shell/action-bar` | Docked strip / floating bar | ⋯ → **More** (`PhoneRegionRows`) + fan | as today. `phone` keeps its meaning. `ActionBarPromotion` → `Promotion`. |
| **`AppLauncherSlots.Entry`** (new) | `apps-core/app-launcher` | The popover's top line, replacing the hand-written `HeaderContext` and `FooterContext` | ⋯ → **Apps** sheet head (`PhoneRegionRows` above the grid) + fan | **`back`**: "Back to \<app\>" (`useReturnTarget`, null when there is none), `phone: "fan"`. **`home`**: "All apps", or the home app's name (`useHomeApp`). |
| **`ActionBar.Glance`** (becomes a region) | `shell/action-bar` | Chips beside the collapsed bar | The fan (Glance's whole point is "act on this even while the bar is closed", and a closed ⋯ is that state) | Build's **Reload** |
| `ActionBar.ViewOption`, `HelpMenu.Entry` | as today | Gear popover, ? menu | Reached through their More row. **No change.** They are sub-menus of one action-bar item, not regions of the frame. | — |
| `PaneHeaderSlot` | `primitives/pane` | Pane header (AdaptiveBar) | Same header, so **no frame involvement**. A pane's own actions belong to the pane, not to the ⋯. | Fixed in the pane primitive (see the pane-header row above, corrected 2026-12-05). |

Two kinds of thing are **not regions**:

- **The app grid.** It is the Apps sheet's body: a DataView, not actions.
- **Tab-bar tabs.** Those are records, not actions.

### Ordering

- **Within a region**, order comes from the region's own `defineRenderSlot` jsonc. Example: `config/apps-core/app-launcher/entry.jsonc` lists `back`, a spacer, then `home`, so the desktop popover's top line reads "← Back to Isle ··· All apps →". The spacer is the existing reorder node, so nothing new is needed.
- **In the ⋯ fan**, the fan entries currently always follow the actions, and that is the one change in `phone-actions`. `PhoneActions.Action` and `PhoneActions.Entries` become **one ordered fan** (one render slot whose items are either an action or an entries contribution), ordered by `config/apps-core/phone-actions/action.jsonc`. Without this, Back to Isle would land after More, the farthest bubble, which is wrong for the step you take most often.

### Contextual visibility

**An action renders `null` while it is not offered.** That is the existing rule for `PhoneActions.Badge` and `Entries`, and the only one that works across tab sets:

- "Came from Isle" is per tab set. `useReturnTarget` reads `useTabs()`.
- So a predicate declared on the contribution could not know which tab set it is asked about.

Each frame evaluates the action where it draws it, so:

| Situation | Desktop popover | Phone fan |
|---|---|---|
| Opened Files from Isle (`openedFrom: [isle]`) | ← Back to Isle | ← Back to Isle |
| Isle → Desktop window → full screen | Back to Isle, then from Isle "Back to Desktop" | same |
| Opened Files from the rail or a link | (no Back line) | (no entry) |
| Inside the demo embed | The embed's own launcher | The **Demo Apps** sheet head shows the embed's Back (drawn in the embed's tree, as `perTabSet` already does). The page's fan shows only the page's own. |

**"When Isle is the home app"**: then `home` and `back` both go to Isle. `home` renders null while the return target *is* the home app, so you never see two lines going to the same place.

### What the ⋯ looks like

Files, opened from Isle, music playing, a new build waiting:

```
                         ┌────────────────────┐
                         │ ← Back to Isle     │  ← launcher region, phone:"fan"
                         ├────────────────────┤
                         │ ▦  Apps            │  ← PhoneActions.Action (sheet: head rows + grid)
                         │ ✦  Wish            │
                         │ ⋯  More            │  ← action-bar region, rows
                         │ ↻  Reload          │  ← Glance region (fan)
                         │ ♪  Lo-fi · ❚❚      │  ← promoted ActionBar.Item
                         └────────────────────┘
                                          (×)  ← the ⋯, health dot at its corner
```

Apps sheet:

```
 ━━━━
 Apps
 ┌──────────────────────────────┐
 │ ⌂  Isle (home)               │   ← launcher region rows ("back" is in the fan)
 └──────────────────────────────┘
 [Files] [Pages] [Mail] [Places]
 [Sonata] [Chord] …
```

### What stops the next action from being forgotten

This is rung 1 for every action contributed to a region: a region draws on both frames by construction, and a contribution has no way to be desktop-only short of `phone: "hidden"`, which deliberately does not exist.

The remaining hole is a chrome host that **hand-writes** an action instead of rendering its region, which is exactly what the launcher did. No type can reject that. Two guards are proposed, each labelled with what it compensates for:

- **P11's phone audit** (`e2e/phone-audit.ts`) gains a parity pass, at rung 4. It collects every control reachable from the desktop chrome (the launcher popover, the action bar, Glance) and every control reachable from the ⋯ and its sheets, and fails on a desktop label with no phone counterpart. Its message: `Compensates for: chrome host may hand-write an action outside its region (task-…)`.
- `defineChromeRegion`'s doc and the `phone-actions` CLAUDE.md state the owner's one-line rule.

## Option B: one cross-frame `Chrome.Action` slot with an intent

A single slot replaces the regions. Each action declares where it belongs: `place: "navigation" | "global" | "glance" | "app"`.

- The desktop frame dispatches by `place` to its hosts (launcher line, action bar, chips).
- The phone dispatches the same values to fan / Apps head / More.

Pros:

- One collection, and one place to read "every chrome action".
- Parity can be checked statically, since the set is enumerable in one slot.

Cons:

- **Placement order becomes data in two consumers.** Moving an action from the launcher to the bar changes `place`, which is fine. But the desktop hosts still need their own order within a place, so you end up with one slot holding four sub-orders, which `defineRenderSlot` does not model.
- It duplicates `ActionBar.Item`, a slot with 10 contributors and an existing jsonc. Either all of them migrate, or two ways coexist.
- A `place` enum is a closed list named in every frame. A new kind of chrome means editing both dispatchers, which is weaker than "a new region brings its own phone home".

## Option C: just add Back to Isle to the ⋯

`app-launcher` contributes a `PhoneActions.Entries` entry rendering "Back to \<app\>" when `useReturnTarget()` answers. That is about 30 lines and solves the reported case today.

It is not structural: the next hand-written launcher line, or Glance's Reload (already missing), needs the same manual step. It also fans out after More, so the most likely next step sits farthest from the thumb.

## Recommendation

Choose **Option A**. It is how the action bar already works, extracted and applied to the launcher and Glance:

- No contributor writes phone code.
- Each frame decides where a region lives.
- `phone-actions` still names no contributor.

Cost, roughly:

1. Extract `ChromeAction`, `Promotion` and `defineChromeRegion` into `action-presentation`. Move `PhoneRegionRows` and `phoneFanEntries` into `phone-actions`, taken from `phone-bar.tsx`. `ActionBar.Item` keeps its name and contributors (S).
2. Unify the ⋯ fan into one ordered slot (actions + entries) (S–M).
3. Add `AppLauncherSlots.Entry` with `back` and `home`. The desktop popover renders it, and so do the Apps sheet head and the fan (S).
4. Turn `ActionBar.Glance` into a region, so Reload appears in the fan (S).
5. Add the phone audit's parity pass (M).

## Open questions for the user

1. **Back to \<app\> placement on a phone.** Should it be its own bubble nearest the ⋯ (recommended), or a row at the top of the Apps sheet (one tap more, fan unchanged)?
2. **Home / All apps on a phone.** The phone grid already lists the home app as a tile. Should the Apps sheet also show a "⌂ Home" row above the grid (shown above, which matches desktop's click-the-launcher), or rely on the tile?
3. **Tabs on a phone.** I found no phone path for the tab bar or the rail. Should a phone be single-tab (recommended: nothing to move), or should tabs become a ⋯ → Tabs sheet?
4. **Open in \<App\> and Close on a pane drawn alone.** Answered (2026-12-05): both were reachable already (Close as the leading Back). One other loss, Sonata's song peek with no Back, was fixed in the pane primitive (see the pane-header row above).
5. **Glance chips** (Reload) in the fan. Should they always be there while offered (recommended), or only as a dot on the ⋯?
