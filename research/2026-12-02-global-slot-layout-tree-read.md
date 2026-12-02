# A slot's layout, read as a tree — no host silently drops its nodes

## Context

`80127e3609` (Dec 2, perf of data-view item actions) moved item actions off
`slot.Render` onto `useSlotOrder()`. `.Render` runs reorder's list middleware,
which draws a layout's nodes (overflow `⋯`, dividers, headers, spacers);
`useSlotOrder` returns the contributions flat and drops every node. So every
item-action layout with nodes broke, silently:

| Row actions | Layout | Now |
|---|---|---|
| Conversations Queue | Pin + overflow (7) | all inline → row folds into a bare-icon ⋮ |
| Conversations History | Close + overflow (Rename) | Rename inline |
| Pages tree | Star + overflow (2) | all inline |
| File explorer rows | Extract + overflow (12, 4 dividers) | all inline, dividers gone |

The gap: a layout is a tree, but the data-level read (`useSlotOrder`,
`useSlotPlacement` → `SlotRender.Order.useOrder` → reorder's `useLayoutOrder`)
is a flat list. Moving a slot from `.Render` to the flat read compiles, passes
tests and loses the layout. Nothing declares which slots may carry nodes, and
nothing validates a config layout's nodes.

## Design

### 1. slot-render: the layout read is a tree (rung 1)

`SlotRender.Order.useOrder` returns a tree instead of `SlotPlaced[]`:

```ts
type SlotLayoutEntry<C> =
  | { kind: "item"; contribution: C }
  | {
      kind: "node";
      key: string;           // the node's id (stable React key)
      container: boolean;    // holds members (overflow, header) or a leaf (divider, spacer)
      overflow: boolean;     // the node type's generic `overflow` role
      members: readonly SlotLayoutEntry<C>[]; // [] for a leaf
      /** Draws the node itself (its node type's render, editMode off, writes bound). */
      render: (args: { children?: ReactNode; orientation: "horizontal" | "vertical" }) => ReactNode;
    };
```

- `useSlotLayout(slot)` → `ResourceResult<readonly SlotLayoutEntry<…>[]>` is the
  read for a slot that may carry nodes. No node type is named in slot-render
  (collection–consumer separation): a host draws a node through its `render`, or
  acts on the generic `overflow` / `container` roles.
- Without an `Order` contribution: registration order, all items.
- `useSlotPlacement` is deleted (its one user, the health report, moves to
  `useSlotLayout` and reads `overflow` nodes' members as its "more" rows).

### 2. Items-only slots, as a type (rung 2) + data (rung 3)

- A render slot declares `layout: "items"` when its host draws contributions only
  (`defineRenderSlot({ layout: "items" })`); recorded in `SlotMeta` (e.g.
  `layoutNodes: false`) and as a type brand on the handle. Non-reorderable slots
  (`defineSlot`, mount slots) have no layout, so they are items-only by nature.
- `useSlotOrder(slot)` (flat) accepts only items-only slots — a type error
  otherwise. Every other host must use `useSlotLayout`.
- reorder: the layout editor offers no inserts (spacer/divider) for an items-only
  slot, and a new check (`reorder:layout-nodes`) fails a checked-in
  `config/**.jsonc` layout that puts a node in an items-only slot, or uses a node
  type the registry doesn't know. Its message carries
  `No flaw: a layout is user-authored data, the type system cannot see it`.

### 3. reorder: `useLayoutOrder` builds the tree

`plugins/reorder/web/internal/use-layout-order.ts` maps `applyTree`'s entries to
`SlotLayoutEntry`s (hidden still left out), binding each node's `render` to its
node type's `render` with the payload parsed by its schema, `editMode: false`,
and `onPatch`/`onRemove` through the area writes (as `list-middleware.tsx`'s
`renderNode` does — share that code rather than duplicate it). Unknown node
type: fail loudly (the check keeps configs clean).

### 4. data-view item actions draw the tree

- `ItemActionsDescriptor.useItems()` returns the tree: items are
  `ItemActionItem`s (unchanged `draw`), nodes keep `render`.
- `useItemActionZones` prunes the tree per arm (an item stays where its zone /
  rest filter lets it land; an empty container is dropped; a leaf kept only
  inside a container that still has members, or between items), and a row draws
  items via `item.draw` and nodes via `node.render({ children: drawnMembers, orientation: "horizontal" })`.
  That is what `.Render` drew before: Pin inline, then the overflow node's
  `⋯` (AdaptiveBar.Collapsed — labelled rows, dividers between groups).
- Touch (the cluster is itself a long-press menu / sheet): overflow containers
  are flattened into it (a menu has no `⋯`), dividers kept — the file-explorer
  context menu's rule (`entry-menu.tsx:113-197`).
- Primary arm: flat (a primary action is never in an overflow).

### 5. Every flat reader classified

Items-only (declare `layout: "items"`, keep `useSlotOrder`): data-view
`Control`, `Setting`, `View`, sources (`defineDataViewSources`), `RowOrder`;
tabbed-view `View`; `ZStack.Layer`; `Surface.Placement`; `PhoneActions.Action`;
`BrowserExtension.PageAction`; deploy `SiteCheck`, `SiteBanner`,
`SiteStrip.Cell`; Sonata `SonataProgress.Label` / `Describe`. None of their
checked-in layouts has a node today.

Tree readers (`useSlotLayout`): every `defineItemActions` slot; `HealthReport.Row`.

## Files

- `plugins/primitives/plugins/slot-render/web/internal/{slot-order.ts,types.ts,slots.ts,render-slot.tsx}`, `web/index.ts`
- `plugins/framework/plugins/slot-declaration/core/declaration.ts` (SlotMeta field)
- `plugins/reorder/web/internal/{use-layout-order.ts,list-middleware.tsx,descriptors.ts}`, `plugins/reorder/check/`, the reorder-tree renderer's inserts
- `plugins/primitives/plugins/data-view/{core/internal/types.ts,web/internal/define-item-actions.tsx,web/internal/use-item-action-zones.tsx}`
- `plugins/shell/plugins/health-report/web/components/health-report-panel.tsx`
- each items-only slot's declaration (list in §5)
- `plugins/network/plugins/live/plugins/live-state/lint/no-pending-data-collapse.ts` (add `useSlotLayout`)
- docs: slot-render, reorder, data-view CLAUDE.md

## Verification

- Tests: slot-order (tree read: items, overflow, divider, header, hidden; no
  Order → registration), reorder `use-layout-order` (tree), item-action zones
  (overflow + divider layout → inline item + overflow node per arm; touch
  flattens; empty container dropped), health report (overflow rows behind the
  chevron), check (node in items-only slot fails; clean config passes).
- `./equin check` (type-check, the new check, boundaries), `./equin test` on the
  touched plugins.
- Build; on this build: Queue row hover shows Pin + `⋯` (labelled rows), no fold;
  History shows Close + `⋯`; file explorer row shows Extract + `⋯` with dividers.
  `register_before_after` for the Queue row.
