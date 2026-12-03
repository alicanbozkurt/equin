# One app order for every app list

## Context

Every app list reads `useListedApps()` (`plugins/apps-core/web/internal/use-listed-apps.ts`), which orders apps by the
`Apps.App` slot's reorder layout (`config/apps-core/app.jsonc`). Four of those lists draw a **DataView**, though, and each
DataView has its own per-view-instance manual order (`data-view/view-order`, table `data_view_row_order`). A drag there
writes ranks scoped to that one DataView. On main, that has produced three different orders:

- rail: `app.jsonc` order
- Home grid (`home.apps`): Agent Manager, Pages, Mail first (3 ranked rows), then the `app.jsonc` order
- launcher popover (`apps-core.launcher`): 12 ranked rows (Agent Manager, Pages, Prototypes, Files, Places, Sonata,
  Chord, Events, Website, `demo` (a deleted app), Deploy, Studio), then the `app.jsonc` order

Goal: app order is a **domain order**. There is one order (the `Apps.App` layout), and a drag in any app DataView
rewrites that layout. Then the rail, Home, launcher, phone sheet, menu bar and Desktop can never disagree.

## Design

DataView already has the seam for this: `DataViewProps.manualOrder` (a domain order the consumer owns). It **outranks**
the view-order contribution (`cfg = props.manualOrder ?? contributedRowOrder`). The work is to supply one.

### 1. reorder: a "move one item" write (`plugins/reorder/web`)

- Pure `moveItem(tree, state, key, targetKey, zone)` in `web/internal/area-writes.ts` (or a sibling module), with a
  unit test.
  1. **Materialize first.** Append every live, visible entry the tree doesn't name, in the order `applyTree` already
     emits them. Otherwise an appended (unplaced) app has no node to move around.
  2. **Move.** Remove `key`'s node: either the bare string or `{ item, … }` form, at the top level or one level inside
     a container, like `mapNodeById`. Re-insert it before or after `targetKey`'s node.
  3. Leave spacers, hidden items and containers untouched.
- `useReorderMove(slot)` hook. It reads the latest tree and state (`useReorderTree` + `applyTree`) and writes
  `setConfig("items", next)` through `useSetConfig(descriptor)`. This is the same user-layer write the Config pane's
  reorder-tree field makes. The hook returns the write's promise, so the DataView holds the drop until the new layout
  arrives (`usePendingMoveOverlay`).
- Export it from `reorder/web/index.ts` and document it in reorder's CLAUDE.md. The CLAUDE.md line "there is no in-app
  drag mode" becomes: slots still have none, but a consumer can move one item.

### 2. app-launcher: `useAppManualOrder()` (`plugins/apps-core/plugins/app-launcher/web`)

- Takes the ready listed apps and returns a `ManualOrderConfig<AppRow>`.
  - `getRank`: the app's position in `useListedApps()`, as `Rank.nBetween(null, null, n)[i]`, keyed by app id.
  - `onMove(id, { targetId, zone })`: `useReorderMove(Apps.App)` with `entryKey`s (`<pluginId>:<id>`) of the dragged
    and target apps. It uses neighbour-based ids, not `dest.rank`.
- Lives beside `appRow` / `appRowOverrides`, the other shared app-DataView props.

### 3. Pass it in every app DataView

- `plugins/apps/plugins/home/plugins/app-cards/web/components/app-grid.tsx` (`home.apps`)
- `plugins/apps-core/plugins/app-launcher/web/components/app-launcher.tsx` (`apps-core.launcher`)
- `plugins/apps-core/plugins/app-launcher/web/components/apps-sheet.tsx` (`apps-core.phone-apps`)
- `plugins/companions/plugins/menu-bar/plugins/app-grid/web/components/app-grid.tsx` (`menu-bar.apps`)

Views with no sort (Apps, By category) render and drag in the shared order. The Home Stats table keeps its
`focusedMs7d` sort, which overrides the manual order as designed. By category has no `onReseat`, so a drag stays
within one category; that is fine, because category is changed through the Change category action.

### 4. Stale per-view rows

Once `manualOrder` is passed, the 15 `data_view_row_order` rows for `home.apps` / `apps-core.launcher` are ignored
(consumer wins). They are inert, so no migration: they don't render or reach a write.

## Verification

- `./equin test` for the new `moveItem` test (cases: an unplaced item, a target inside a container, a hidden item kept,
  a spacer kept, an item moved before or after) and the existing reorder and data-view suites.
- `./equin build`, then in the agent browser on this build:
  - Home shows the `app.jsonc` order.
  - Dragging Mail after Pages in Home also reorders the launcher popover and the rail.
  - The user-layer `apps-core/app.jsonc` override holds the new tree.
- `./equin check` (reorder layout-nodes, boundaries).
