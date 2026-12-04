# app-shell

## Sidebar nav entries: `opens` (data) xor `onClick`

A nav entry (`AppShellSidebarNav`) says what a click does in one of two arms:

- **`opens: opensPane(pane, params)`** — a pane, as data. The shell opens it as
  the route root AND marks the row active (`SidebarMenuButton isActive`) while
  the route's root pane is that pane, so the current section is highlighted
  with nothing to keep in sync. Prefer it whenever the entry opens a pane.
  An entry opening the app's index pane (`appIndex`) is active at the bare
  root, and only while nothing but companion panes follows the index — it
  heads the chain of every pane parented on it, which would otherwise keep
  the landing entry lit beside the one actually open.
- **`onClick`** — anything else. Never highlighted: a callback cannot say where
  it goes.

The row's geometry (height, padding, icon size, icon gap, label weight) and the
panel width are the `ui/tokens/sidebar-metrics` theme tokens; the icon wears
`--sidebar-icon` at rest and the row's text colour on hover / when active.

## The icon rail: every sidebar has a narrow form

On a desktop surface narrower than 800px (`SIDEBAR_RAIL_BELOW_PX`, ui-kit
`components/sidebar-rail.ts`) the sidebar is an **icon rail**: one glyph wide
(`--sidebar-width-icon`, 48px), and the full sidebar **peeks open over the
content** — the gap stays a rail wide, so the content never moves. A phone
keeps its drawer.

- **Chosen by the sidebar's own surface width**, never the viewport: a
  desktop-mode window or a split view is narrow on a wide screen. The resting
  geometry is CSS — a container query on `SidebarProvider`'s box
  (`@max-[800px]/sidebar-surface:`), so a narrow surface paints the rail from
  its first frame; the provider's measured width (`sidebarFormFor`) only drives
  the behaviour (the peek, the toggle). The two spellings of 800 are pinned
  together by `sidebar-rail.test.ts`. Before this, a hand-narrowed desktop window got neither the
  panel (hidden below `md` by viewport) nor the drawer (phones only): no sidebar.
- **What opens the peek** (`useRailPeek`): hover (after 120ms; released 280ms
  after leaving), keyboard focus inside, the toggle (and mod+b) — pinned until
  toggled again, Escape, a press outside or a link followed in it. It **stays
  open while a popup opened from inside is open or focused**: React's pointer
  and focus events bubble through portals, so moving onto a row's menu is no
  leave, and `PopupOpenScope` holds it too. A click's leftover focus does not
  hold it (pointer modality).
- **One tree, restyled, never remounted.** The sidebar's inner box is the
  `nav-rail` container (`data-nav-rail`) the `rail:` variant queries
  (`app.css`): narrower than 5rem — the rail at rest — it draws its rail
  cells (below); peeking, the box is the full width and everything
  draws in full. The sidebar root carries `data-rail="rest" | "peek"`; the
  peek widens the container (`group-data-[rail=peek]:`), never the gap.
- **The rail owns its geometry: rail cells** (ui-kit
  `components/sidebar-rail-cell.tsx`, rules in `app.css` "THE ICON RAIL'S
  GEOMETRY"). At rest, every glyph is a rail cell (`data-rail-cell`): one
  square of `--sidebar-rail-cell` (sidebar-metrics, default the row height)
  centred in its line (auto margins), its content centred in it (a grid),
  its corners and so its pill (the hover / active fill) that square. No box
  in the rail has an inline padding, margin or border (one rule over the
  whole rail, `!important` in `base`), so no class, wrapper or region padding
  can move a cell off the axis or change a pill's size. What CSS cannot
  forbid — a visible box beside a cell, a wrapper shrunk to it at the start
  of its line, a glyph drawn outside any cell — `useRailAxisGuard` measures
  on every layout and content change of a resting rail and files as a
  `rail-cell-fault` report (`reports/rail-cell-fault`).
  - Cells come from the primitives: `SidebarMenuButton`, `Row size="nav"`,
    `TreeRowChrome` (tree, list and tag-picker rows), data-table outline rows,
    the app launcher. Each takes `rail="none"` (Row, TreeRowChrome) for a
    full-sidebar action that is not a place to go ("More", "+ New view",
    "New tag"), which also hides it there. Inside a cell, the primitive says
    how its own content reads (`rail:sr-only` names, `rail:hidden` chevrons
    and actions); `SidebarMenuButton` takes every child after its first glyph
    out of the layout.
  - What is not a glyph (a heading's words, an empty state, an address next
    to an avatar) is `rail:hidden`.
  - A custom glyph: spread `railCellProps` on the element that is its pill (a
    button: Mail's Compose), or wrap a pill-less glyph (an avatar, a meter, a
    loading or error mark) in `SidebarRailCell`.
  - A heading or group break: `SidebarRailRule`, a cell-wide hairline in the
    rail, nothing in the full sidebar.
  - Never write `rail:` padding, width, justify or radius on a region or a
    row: the rail overrides them, by design.
  - Why not "only cells draw" in CSS: it needs an unanchored `:has()` (every
    box on the way to a cell), which `css:no-unanchored-has` refuses for its
    restyle cost; the report is that half.
- **Every framing** (`ui/sidebar-framing` flush / floating / inset) gets it:
  it lives in ui-kit's `Sidebar`.
- **The brand** is its `header` form throughout; in the rail the launcher
  alone (a rail cell; the name is `rail:hidden`). The `"icon"` rail glyph is out of the tab
  order: keyboard focus peeks the rail, which would hide a focused glyph.

### Every custom region declares its rail form (`rail`, required)

Nav entries (`AppShellSidebarNav`) collapse to their icon by themselves. A
custom region (`AppShellSidebarComponent`) cannot be shrunk by the shell, so
its `rail: SidebarRailForm` is **required** — a contribution without one does
not type-check:

| `rail` | Drawn in the rail |
|---|---|
| `"self"` | the `component` itself — its glyphs are rail cells (its `Row size="nav"`, tree rows, the tag picker's rows, anything with `railCellProps` / `SidebarRailCell`), its headings `SidebarRailRule`, the rest `rail:hidden`. Claim it only after looking at the region in the rail (a `rail-cell-fault` report names what is off). Mail's sidebar. |
| a component | that component INSTEAD (the full one stays mounted, hidden, so the peek swaps them without a remount) |
| `"icon"` | **the starting point**: the contribution's `icon` as a rail row whose click peeks the sidebar open. Honest, but a placeholder — replace it with a real design. |

Helpers for a region's rail form:

- `SidebarPaneSection` draws its heading as a `SidebarRailRule` in the rail
  (its words and "+" are the peek's); its rows are the region's.
- `SidebarStatusMark({ name, tone, label })` is the lead of a row for a record
  with a status (a Deploy site or server): its status dot in the full sidebar,
  its monogram wearing that dot in the rail — a bare dot would not say which
  record it is.

Examples: Deploy's Sites and Servers are `"self"` (the two helpers above);
File explorer's Places draws a glyph column by group (`PlacesRail`) and its
Storage meter a ring (meter's `RingMeter`). The agent manager's Conversations
draws every live conversation as its status-dot avatar, running first
(`ConversationsRail`), and its Claude account foot is `"self"`: the avatar
alone, its week as a ring above it.

A component rail form keeps its rows out of the tab order (`tabIndex={-1}`,
as the `"icon"` glyph): keyboard focus in the rail peeks it, which hides the
rail form and would drop the focus; Tab reaches the full form once peeking.

Pages is `"self"` throughout: its Search field and its New page / Trash rows
are `Row size="nav"` (a click still acts: the search dialog opens, a page is
created), and its page tree is a DataView in sections. A DataView whose rows
lead with a glyph (a `lead` field: the page icon) is its own rail form: a
section head is a hairline and a folded section still lists its glyphs at
rest (`ViewSection`), a list row is its glyph (list-view, over
`TreeRowChrome`), an outline table one column of its first cell's glyph
(data-table; its header not drawn), the fold line not drawn. Rows with no
leading glyph would be empty pills: give them one before claiming `"self"`.

No region is left on `"icon"` (2026-12-04); find any new one with
`rg 'rail: "icon"'`.

## The brand: one `AppShell.Brand`, never a `header` prop

`AppShellLayout` takes no header. The top-left brand is the single
`AppShell.Brand` contribution (`{ component: ComponentType<{ form }> }`,
today `apps-core/app-launcher`), so every app shows the same one by
construction and the shell stays ignorant of what it is. The shell decides
where it goes:

- **with a sidebar** — `form="header"` heads the sidebar (the framing's
  `header`);
- **without a sidebar** — `form="icon"` is the leading edge of the top chrome:
  `SurfaceChromeContext.leadingControl` (the first pane header, where the
  sidebar toggle would sit), or the chrome toolbar's first item when one
  renders.

No contribution → nothing is drawn and no empty header is reserved. An app
whose chrome bar is its own rather than `AppShellLayout`'s renders
`<AppShellBrand form="icon"/>` at that bar's leading edge.

Every mounted `AppShellBrand` is recorded against its surface (the tab id from
`surface-id`); `useBrandDrawnOn(surfaceId)` answers whether a surface shows the
brand, so global chrome that stands in for it (the solo-mode floating launcher)
reads what is on screen rather than a per-app flag.

<!-- AUTOGENERATED:BEGIN — do not edit; regenerated by `./equin build` -->

## Plugin reference

- Description: Universal app shell: opt-in sidebar + opt-in toolbar chrome wrapping an app-supplied main-area layout renderer (children). With neither slot it collapses to a transparent full-surface host.
- Web:
  - Slots:
    - `AppShell.Framing`
    - `AppShell.Brand`
  - Slot contributors:
    - `AppShell.Framing` ← `ui.sidebar-framing`
    - `AppShell.Brand` ← `apps-core.app-launcher`
  - Uses: 45 symbols — full list in [REFERENCE.md](./REFERENCE.md)
    - `primitives/css/ui-kit` ×18
    - `primitives/pane` ×5
    - `primitives/collapsible` ×3
    - `primitives/css/spacing` ×2
    - `primitives/css/status-dot` ×2
    - `primitives/slot-render` ×2
    - `ui/icons` ×2
    - `primitives/avatar.Avatar`
    - `primitives/bar.Bar`
    - `primitives/css/clip.Clip`
    - `primitives/css/fill.fillClasses`
    - `primitives/css/inline.Inline`
    - `primitives/css/pin.Pin`
    - `primitives/css/rigid.rigidClass`
    - `primitives/css/scroll.Scroll`
    - `primitives/css/yield.yieldClass`
    - `primitives/dom/auto-scroll.KeepScrollScope`
    - `primitives/scope/surface-id.useSurfaceTabId`
  - Exports (types):
    - `AppShellBrandForm`
    - `AppShellSidebarComponent`
    - `AppShellSidebarItem`
    - `AppShellSidebarNav`
    - `AppShellToolbarAction`
    - `AppShellToolbarComponent`
    - `AppShellToolbarItem`
    - `BrandContribution`
    - `FramingContribution`
    - `SidebarFramingProps`
    - `SidebarNavTarget`
    - `SidebarRailForm`
  - Exports (values):
    - `AppShell`
    - `AppShellBrand`
    - `AppShellLayout`
    - `opensPane`
    - `SIDEBAR_NAV_ICON_CLASS`
    - `SidebarItem`
    - `SidebarPaneSection`
    - `SidebarStatusMark`
    - `useBrandDrawnOn`
    - `useRecordBrandDrawn`
    - `useSidebarDrawnOn`
- Cross-plugin:
  - Uses tokens:
    - `ui/tokens/density --space-sm`
    - `ui/tokens/shape --spacing`
    - `ui/tokens/sidebar-metrics --sidebar-brand-height`
    - `ui/tokens/sidebar-metrics --sidebar-brand-pad`
    - `ui/tokens/sidebar-metrics --sidebar-end-pad`
    - `ui/tokens/sidebar-metrics --sidebar-icon-size`
    - `ui/tokens/sidebar-metrics --sidebar-rail`
    - `ui/tokens/sidebar-palette --sidebar`
    - `ui/tokens/sidebar-palette --sidebar-accent`
    - `ui/tokens/sidebar-palette --sidebar-foreground`
    - `ui/tokens/sidebar-palette --sidebar-icon`
  - Imported by: 35 plugins — full list in [REFERENCE.md](./REFERENCE.md)
    - `apps` ×25
    - `tasks` ×4
    - `apps-core` ×2
    - `conversations` ×2
    - `stats`
    - `ui/sidebar-framing`
- Core:
  - Exports (types): `SidebarFramingProps`

<!-- AUTOGENERATED:END -->
