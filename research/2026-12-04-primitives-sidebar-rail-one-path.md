# Sidebar icon rail: one path, no second copies

Task: task-1796407961-erhmcr (asked by the user). Follows
[`2026-12-04-primitives-sidebar-icon-rail.md`](./2026-12-04-primitives-sidebar-icon-rail.md).

## Context

A custom sidebar region (`AppShellSidebarComponent`) must declare
`rail: "self" | "icon" | <Component>`. The `<Component>` arm let two regions draw
a **second copy** of their list for the rail:

- File explorer `PlacesRail` re-reads the place sources and hand-draws
  `SidebarMenuButton`s. It loses the user's drag order of Favorites and the
  config-authored sections, which live only in the DataView
  `file-explorer.places`. The user saw Favorites out of order in the rail.
- Agent manager `ConversationsRail` does its own `useLive(conversationsActive)`
  and its own "running first" sort, beside the full list (a `DataViewSwitcher`
  over the Queue and History sources).
- File explorer `StorageRing` is a second component for the storage meter.

The copies were written before the DataView had a rail form (it landed with
Pages). The API allowed the copy, so the fix is to take that spelling away
(rung 1).

## Design

### 1. One rail path: a region is drawn as itself, always

- Delete `SidebarRailForm` and the `rail` field of `AppShellSidebarComponent`.
  With `<Component>` and the unused `"icon"` placeholder gone, `"self"` would be
  the only value. A required field with one value says nothing.
- `SidebarItem` draws a region's `component` and nothing else, in both forms.
  `SidebarRailIcon` and the hidden/visible pair go away.

**How "every region has a real collapsed form" is still enforced.** The old
required field only made a contributor *declare* a form. It could not check that
the form was real (`"self"` could be claimed without looking). What matters is a
fact about the rendered layout: at rest in the rail, nothing of the region draws
outside the rail's cells.

- A first version of this change added its own shell guard (text reaching past
  the rail threw an uncaught error). While it was in review, main landed
  d8424edf064: the rail owns its glyph geometry through rail cells, and
  ui-kit's `useRailAxisGuard` files a `rail-cell-fault` report for any visible
  box beside a cell or glyph outside one, across the whole rail. That covers
  the same fact for every region with no opt-in, so this change keeps it as
  the check and drops its own guard.
- `sidebar-rail-verify.ts` step G fails on any `rail-cell-fault` report filed
  during the run, and checks that the rail draws the same row keys, in the same
  order, as the 1400px sidebar.

### 2. Lists go through the DataView rail path

**A `Row` in a sidebar panel is its glyph in the rail.** Today only `size="nav"`
rows carry the rail form (body `sr-only`, glyph centred, actions hidden). A
DataView list row is `sm` / `md`. It gets the same rail form when it sits in a
sidebar panel (`useInSidebarPanel()`), and only there, so no other `Row` in the
app changes its DOM. One rule then covers every list in every sidebar.

- **Places** drops `PlacesRail`. Its DataView rows already lead with the place's
  icon. Drag order and sections then match by construction. A failed place
  (`path === null`) has no activation, so it is already inert. Its glyph becomes
  muted and keeps the reason as its tooltip. The active place is the list's
  `selectedRowId`, drawn as the selected row's pill.
- **Conversations** drops `ConversationsRail` and `rail-order.ts`. The Queue
  already leads with `SidebarConversationDot`. That lead becomes
  status-mark-shaped, like `SidebarStatusMark`: the dot in the full list, and in
  the rail the conversation's avatar wearing the dot. A bare dot would not say
  which conversation it is. The category avatar does a per-conversation live
  read, so `Item.Avatar.Dispatch` mounts only while the rail is at rest
  (`useSidebarRailAtRest`). Otherwise the lead draws a plain avatar that reads
  nothing. The History source takes the same lead (`renderLeading` +
  `dot={false}`, as the Queue). Without it, its rows would be empty pills in the
  rail.
- The sidebar's hosted DataView header (view switcher + options, `SidebarFrame`)
  is `rail:hidden`. It belongs to the peek.

**Tab order.** The deleted rails took their rows out of the tab order because
the rail form was a separate tree that the peek hid, which dropped the focus.
With one tree, focusing a row peeks the rail and the same row stays focused as
it widens. No `tabIndex={-1}` is needed.

### 3. Non-list content: one component, rail variant

`StorageMeter` draws both readings from one read: the bar under `rail:hidden`,
and the `RingMeter` under `hidden rail:block`. `StorageRing` is deleted. This is
the account foot's pattern (`claude-account-foot.tsx`).

### 4. Running conversations stay reachable: the rail keeps the list's folds

On main the Queue view has 5 Pinned rows and 34 rows in the user's own sections
above the 8 running conversations, which sit in Queue at their rank. The old rail
reached them by sorting "running first", which was a second order. The rail now
follows the list's order and arrangement. It also **keeps the list's folds**: a
section folded in the full list is only its hairline in the rail, in the DataView
(`ViewSection`) and in `SidebarPaneSection` alike. So whatever the user does to
bring running agents up in the full list (fold a section, file a row elsewhere,
pick the Models view, a filter) does the same in the rail. The rail's row pitch
is about the full list's, so it reaches as far as the full list does.

This reverses Pages' choice ("a folded section still lists its glyphs at rest").
That choice made the rail *longer* than the full list, which is exactly what
pushed running conversations off the bottom.

### 5. Audit of the other `"self"` regions

- Mail, Deploy, the account foot and Pages already draw through the shared
  primitives. Their only rail-only pieces are the same component under `rail:`
  (the foot's ring, `SidebarStatusMark`'s monogram).
- The hand-written section-head hairlines became ui-kit's `SidebarRailRule`
  on main (d8424edf064) before this landed.

- DataView's empty states and its "Showing the first N" paging notice are
  `rail:hidden` (the peek's). Its error states have no rail form yet: during a
  real load failure the guard raises a second error naming them (follow-up).

## Files

- `primitives/app-shell`: `app-shell-layout.tsx` (type), `sidebar-nav-item.tsx`
  (one path), `sidebar-pane-section.tsx` (fold kept), CLAUDE.md "The icon
  rail".
- `primitives/css/row`: `row.tsx` (any size in a sidebar panel is a rail cell).
- `primitives/css/ui-kit`: `useSidebarRailForm`.
- `primitives/data-view`: `view-section.tsx` (fold kept, hairline helper).
- `apps/file-explorer/places`: delete `PlacesRail` and `StorageRing`, muted
  failed glyph, meter's rail variant.
- `conversations/conversations-view`: delete `ConversationsRail` and its rail
  order. `data-view`: rail-aware lead, History lead, `SidebarFrame` `rail:hidden`.
- Every contribution: drop `rail:` (Pages ×4, Mail, Deploy ×2, runtime-sdk).

## Verify

- Type-check and the affected tests (app-shell, row, data-view, places,
  conversations-view).
- On the build, `sidebar-rail-verify.ts` on /files, /agents, /mail, /pages and
  /deploy: no rail at 1400px, rail at rest at 700px, peek on hover with the
  content unmoved, and no rail-guard error.
- /files: reorder Favorites in the full list, then check that the rail's order
  matches.
- Before/afters for /files and /agents at 700px.
