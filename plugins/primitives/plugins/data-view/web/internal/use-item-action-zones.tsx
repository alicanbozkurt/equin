import { Fragment, useMemo, type ReactNode } from "react";
import { RowActionsMenu } from "@plugins/primitives/plugins/row-actions/web";
import { useIsTouch } from "@plugins/primitives/plugins/dom/plugins/input-mode/web";
import type {
  FieldDef,
  ItemActionFilter,
  ItemActionItem,
  ItemActionItemsRead,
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
const NO_ITEMS: readonly ItemActionItem<never>[] = [];
const READY_NONE: ItemActionItemsRead<never> = {
  status: "ready",
  items: NO_ITEMS,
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
  const entries = read.status === "ready" ? read.items : NO_ITEMS;

  const primaries = entries.filter((e) => e.zone === "primary");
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
    const items = entries as readonly ItemActionItem<TRow>[];
    // One arm: the actions of `zones` that can land in it for SOME row (the
    // zone rule, decided here once for every row), each drawn per row under
    // the row-dependent rest filter. `null` when none can.
    const arm = (
      zones: readonly ItemActionZone[],
      placement: ItemActionPlacement,
      filter: ItemActionFilter,
    ): ItemActionRender<TRow> | null => {
      const drawn = items.filter(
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
          items={drawn}
          props={{ row: p.row, hasChildren: p.hasChildren, placement }}
          filter={filter}
        />
      );
    };
    const zones = demote ? CLUSTER_ZONES_WITH_PRIMARY : CLUSTER_ZONES;
    const cluster: ItemActionArms<TRow> = !hasPersistentSlot
      ? {
          atRest: null,
          revealed: withEdits(arm(zones, "cluster", {})),
        }
      : {
          atRest: arm(zones, "cluster", { rest: true, demotePrimary: demote }),
          revealed: withEdits(
            arm(zones, "cluster", { rest: false, demotePrimary: demote }),
          ),
        };
    return {
      cluster,
      primary:
        primary !== undefined
          ? {
              atRest: arm(PRIMARY_ZONES, "primary", { rest: true }),
              revealed: arm(PRIMARY_ZONES, "primary", { rest: false }),
            }
          : null,
    };
  }, [entries, hasPersistentSlot, demote, primary, hasEdits, editFields]);
}

/** One row's actions of one arm, each in its own isolated box. */
function ItemActionsRow<TRow>({
  items,
  props,
  filter,
}: {
  items: readonly ItemActionItem<TRow>[];
  props: ItemActionProps<TRow>;
  filter: ItemActionFilter;
}): ReactNode {
  return items.map((item) => (
    <Fragment key={item.key}>{item.draw(props, filter)}</Fragment>
  ));
}
