import { Fragment, useMemo, type ReactNode } from "react";
import { RowActionsMenu } from "@plugins/primitives/plugins/row-actions/web";
import { useIsTouch } from "@plugins/primitives/plugins/dom/plugins/input-mode/web";
import type {
  FieldDef,
  ItemActionFilter,
  ItemActionItem,
  ItemActionItemsRead,
  ItemActionLayoutEntry,
  ItemActionPlacement,
  ItemActionProps,
  ItemActionsDescriptor,
  ItemActionTarget,
  ItemActionZone,
} from "../../core";
import { itemActionCanRest } from "./item-action-rest";
import {
  FieldEditEntries,
  hasFieldEditor,
} from "../components/field-edit-entries";
import { useResolveCellEditor } from "../cell-editor-slot";

/** Renders one arm's actions for one row (`null` arm = nothing can land there). */
export type ItemActionRender<TRow> = (p: ItemActionTarget<TRow>) => ReactNode;

/** One placement's two arms: the actions painted at rest for the row, and the
 *  ones revealed on hover. Each `null` when no contribution can land in it. */
export interface ItemActionArms<TRow> {
  atRest: ItemActionRender<TRow> | null;
  revealed: ItemActionRender<TRow> | null;
}

export interface ItemActionZones<TRow> {
  /** The row's action cluster. */
  cluster: ItemActionArms<TRow>;
  /** The view's primary slot — `null` when the view has none (the primary
   *  action is then in `cluster`, always resting) or nothing is primary. */
  primary: ItemActionArms<TRow> | null;
}

/** No-op entries hook so `useItemActionZones` always calls a hook
 *  unconditionally (rules-of-hooks), whether or not the consumer supplied
 *  `itemActions`. Frozen module constant so it never churns the memo below. */
const NO_ENTRIES: readonly ItemActionLayoutEntry<never>[] = [];
const READY_NONE: ItemActionItemsRead<never> = {
  status: "ready",
  entries: NO_ENTRIES,
};
const useNoItems = (): ItemActionItemsRead<never> => READY_NONE;

const CLUSTER_ZONES: readonly ItemActionZone[] = ["persistent", "revealed"];
const CLUSTER_ZONES_WITH_PRIMARY: readonly ItemActionZone[] = [
  "persistent",
  "revealed",
  "primary",
];
const PRIMARY_ZONES: readonly ItemActionZone[] = ["primary"];

const NO_FIELDS: readonly FieldDef<unknown>[] = [];

/**
 * The ONE mapping from an action's declared {@link ItemActionZone} onto a view.
 * It lives here, not in each view child, so the views cannot drift — a view
 * only says which slots it HAS and where each returned arm goes.
 *
 * - **`hasPrimarySlot: false`** ⇒ `primary` is `null` and a `"primary"` action
 *   joins the cluster and always rests (a table keeps Play painted).
 * - **`hasPersistentSlot: false`** ⇒ `cluster.atRest` is `null` and
 *   `cluster.revealed` draws every cluster action, whatever its rest state —
 *   demoted to hover, **never dropped** (the list stays hover-only).
 * - **`hasPersistentSlot: true`** ⇒ each row's actions split by the rest rule
 *   (`itemActionRests`): `atRest` draws those resting for THIS row, `revealed`
 *   the rest. Each arm is `null` when no contribution could ever land in it.
 * - More than one `"primary"` contribution throws: a row has one main verb.
 * - **`editFields`** — the fields the view draws. On touch, where no pencil
 *   hovers beside a value (`EditableCell`), the revealed arm also lists an
 *   "Edit <field>" entry per editable one in the row's folded `⋯`
 *   (`FieldEditEntries` in a `RowActionsMenu`), so the arm exists for an
 *   editable row even with no actions. Without touch it is not read.
 *
 * The set is read as its layout TREE (`ItemActionsDescriptor.useItems`), and
 * each cluster arm draws it pruned to what can land there (`pruneLayout`): an
 * action where its zone / rest filter lets it, a container (the overflow
 * group's `⋯`) only while it still holds one, a leaf (a divider) only where it
 * separates something — each node drawn by its own `render`, as `.Render`
 * drew it. On touch the cluster is itself a long-press menu, which has no
 * `⋯`: an overflow group's members stand in its place, dividers kept. The
 * primary arm is flat (a primary action is never in an overflow).
 *
 * All three are **required**: a new view type has to answer them.
 *
 * A hook (it reads the live contribution set): call it ONCE per view render —
 * before any early return — and apply the returned render functions per row.
 * The arms are memoized, so a view may put them in a dependency list.
 */
export function useItemActionZones<TRow>(
  itemActions: ItemActionsDescriptor<TRow> | undefined,
  opts: {
    hasPersistentSlot: boolean;
    hasPrimarySlot: boolean;
    editFields: readonly FieldDef<unknown>[];
  },
): ItemActionZones<TRow> {
  const { hasPersistentSlot, hasPrimarySlot } = opts;
  const touch = useIsTouch();
  const resolveEditor = useResolveCellEditor();
  const allEditFields = opts.editFields;
  // Off touch the constant, so the arms below never re-mint for it. On touch
  // a field is offered only when an entry could open for it (it writes back,
  // its values are known, its type has an editor), so a view no row can edit
  // grows no `⋯` that opens onto nothing.
  const editFields = useMemo(
    () =>
      touch
        ? allEditFields.filter((f) => hasFieldEditor(f, resolveEditor))
        : NO_FIELDS,
    [touch, allEditFields, resolveEditor],
  );
  const hasEdits = editFields.length > 0;
  const useItems = itemActions?.useItems ?? useNoItems;
  const read = useItems();
  // A producer that answers a failure with nothing to show: loudly.
  if (read.status === "error") throw read.error;
  // Not known yet (the slot's layout is loading): no arm draws anything — a
  // row never paints its actions in an order that then changes.
  const entries = (
    read.status === "ready" ? read.entries : NO_ENTRIES
  ) as readonly ItemActionLayoutEntry<TRow>[];
  // On touch the cluster is a menu: an overflow group's `⋯` has no place in
  // it, so its members stand in its place (dividers kept).
  const layout = useMemo(
    () => (touch ? flattenOverflow(entries) : entries),
    [touch, entries],
  );
  const flat = useMemo(() => layoutItems(layout), [layout]);

  const primaries = flat.filter((e) => e.zone === "primary");
  if (primaries.length > 1) {
    throw new Error(
      `data-view: an item-action set may declare at most one \`zone: "primary"\` action, got ${primaries.length}`,
    );
  }
  const demote = !hasPrimarySlot;
  const primary = hasPrimarySlot ? primaries[0] : undefined;

  return useMemo((): ItemActionZones<TRow> => {
    // The touch-only "Edit <field>" entries, drawn after the row's own
    // revealed actions — inside the `⋯` they fold into.
    const withEdits = (
      actions: ItemActionRender<TRow> | null,
    ): ItemActionRender<TRow> | null => {
      if (!hasEdits) return actions;
      return (p) => (
        <>
          {actions?.(p)}
          <RowActionsMenu>
            {(close) => (
              <FieldEditEntries row={p.row} fields={editFields} close={close} />
            )}
          </RowActionsMenu>
        </>
      );
    };
    // One arm: the layout pruned to the actions of `zones` that can land in
    // it for SOME row (the zone rule, decided here once for every row), each
    // drawn per row under the row-dependent rest filter. `null` when none can.
    // On touch the cluster is a menu (a column of rows); otherwise a strip.
    const orientation = touch ? "vertical" : "horizontal";
    const arm = (
      tree: readonly ItemActionLayoutEntry<TRow>[],
      zones: readonly ItemActionZone[],
      placement: ItemActionPlacement,
      filter: ItemActionFilter,
    ): ItemActionRender<TRow> | null => {
      const drawn = pruneLayout(
        tree,
        (item) =>
          zones.includes(item.zone) &&
          (filter.rest === undefined ||
            itemActionCanRest(
              item,
              filter.rest,
              filter.demotePrimary ?? false,
            )),
      );
      if (drawn.length === 0) return null;
      return (p) => (
        <ItemActionsRow
          entries={drawn}
          props={{ row: p.row, hasChildren: p.hasChildren, placement }}
          filter={filter}
          orientation={orientation}
        />
      );
    };
    const zones = demote ? CLUSTER_ZONES_WITH_PRIMARY : CLUSTER_ZONES;
    const cluster: ItemActionArms<TRow> = !hasPersistentSlot
      ? {
          atRest: null,
          revealed: withEdits(arm(layout, zones, "cluster", {})),
        }
      : {
          atRest: arm(layout, zones, "cluster", {
            rest: true,
            demotePrimary: demote,
          }),
          revealed: withEdits(
            arm(layout, zones, "cluster", {
              rest: false,
              demotePrimary: demote,
            }),
          ),
        };
    return {
      cluster,
      primary:
        primary !== undefined
          ? {
              atRest: arm(flat, PRIMARY_ZONES, "primary", { rest: true }),
              revealed: arm(flat, PRIMARY_ZONES, "primary", { rest: false }),
            }
          : null,
    };
  }, [
    layout,
    flat,
    touch,
    hasPersistentSlot,
    demote,
    primary,
    hasEdits,
    editFields,
  ]);
}

/** Every action of a layout, in order — a container's members in its place. */
function layoutItems<TRow>(
  entries: readonly ItemActionLayoutEntry<TRow>[],
): ItemActionItem<TRow>[] {
  return entries.flatMap((e) =>
    e.kind === "item" ? [e] : layoutItems(e.members),
  );
}

/** The layout with every overflow group replaced by its own members, at any
 *  depth — for a cluster that is itself a menu (touch). */
function flattenOverflow<TRow>(
  entries: readonly ItemActionLayoutEntry<TRow>[],
): readonly ItemActionLayoutEntry<TRow>[] {
  return entries.flatMap((e): ItemActionLayoutEntry<TRow>[] => {
    if (e.kind === "item") return [e];
    const members = flattenOverflow(e.members);
    return e.overflow ? [...members] : [{ ...e, members }];
  });
}

/**
 * The layout an arm draws: the actions `lands` keeps, a container only while
 * it still holds one (an overflow group whose members all live in the other
 * arm draws no `⋯`), and a leaf node (a divider, a spacer) only where it
 * separates something — never at either end of its list. Empty iff no action
 * lands. Per arm, once per view: what a row's own state decides (an action
 * declining the row, a group coming to nothing on it) is the drawn nodes' own
 * answer (the overflow box hides an empty bucket, a divider its orphan rule).
 */
function pruneLayout<TRow>(
  entries: readonly ItemActionLayoutEntry<TRow>[],
  lands: (item: ItemActionItem<TRow>) => boolean,
): ItemActionLayoutEntry<TRow>[] {
  const kept: ItemActionLayoutEntry<TRow>[] = [];
  for (const e of entries) {
    if (e.kind === "item") {
      if (lands(e)) kept.push(e);
    } else if (e.container) {
      const members = pruneLayout(e.members, lands);
      if (members.length > 0) kept.push({ ...e, members });
    } else {
      kept.push(e);
    }
  }
  const isContent = (e: ItemActionLayoutEntry<TRow>) =>
    e.kind === "item" || e.container;
  const first = kept.findIndex(isContent);
  if (first === -1) return [];
  const last = kept.findLastIndex(isContent);
  return kept.slice(first, last + 1);
}

/**
 * One row's actions of one arm: each action in its own isolated box, each
 * node drawn by its own `render` with its drawn members as `children` — a
 * member node in a `contents` span that only carries its key, so it is no
 * layout box between its container and its rows (as `.Render` draws it).
 */
function ItemActionsRow<TRow>({
  entries,
  props,
  filter,
  orientation,
}: {
  entries: readonly ItemActionLayoutEntry<TRow>[];
  props: ItemActionProps<TRow>;
  filter: ItemActionFilter;
  /** The cluster's flow: a strip off touch, a menu's column on touch. */
  orientation: "horizontal" | "vertical";
}): ReactNode {
  const draw = (
    list: readonly ItemActionLayoutEntry<TRow>[],
    nested: boolean,
  ): ReactNode[] =>
    list.map((e) => {
      if (e.kind === "item") {
        return <Fragment key={e.key}>{e.draw(props, filter)}</Fragment>;
      }
      const node = e.render({
        children: e.container ? draw(e.members, true) : undefined,
        orientation,
      });
      return nested ? (
        <span key={e.key} className="contents">
          {node}
        </span>
      ) : (
        <Fragment key={e.key}>{node}</Fragment>
      );
    });
  return draw(entries, false);
}
