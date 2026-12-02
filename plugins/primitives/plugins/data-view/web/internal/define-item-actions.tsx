import { useMemo, type ComponentType, type ReactNode } from "react";
import type { Hook } from "@plugins/framework/plugins/hook-value/core";
import type { Contribution } from "@plugins/framework/plugins/web-sdk/core";
import { foldResource } from "@plugins/network/plugins/live/plugins/live-state/web";
import {
  defineRenderSlot,
  renderAsContribution,
  useSlotOrder,
  type RenderSlot,
} from "@plugins/primitives/plugins/slot-render/web";
import type {
  ItemActionFilter,
  ItemActionItem,
  ItemActionItemsRead,
  ItemActionProps,
  ItemActionsDescriptor,
  ItemActionZone,
} from "../../core";
import { itemActionPasses } from "./item-action-rest";

export interface ItemActionContribution<TRow> {
  id: string;
  component: ComponentType<ItemActionProps<TRow>>;
  /**
   * Where this action belongs — see {@link ItemActionZone}. Default
   * `"revealed"` (the hover cluster). `"persistent"` rests where the view has an
   * at-rest region; `"primary"` is the row's one main verb (at most one per
   * set). The mapping onto a view lives in `useItemActionZones`.
   */
  zone?: ItemActionZone;
  /**
   * Whether this action is "on" for a row (pinned, done, playing). An active
   * action rests (stays painted without hover) in every zone; a `persistent`
   * action that declares it rests ONLY while active. Called once per drawn
   * action per row, so keep it cheap (a store/selector read).
   */
  useActive?: Hook<(row: TRow) => boolean>;
  /**
   * Whether this action acts on a whole selection. A host that draws the set
   * for several selected rows at once (the file explorer's right-click menu
   * on a selection) draws only the actions that say so — reading the
   * selection is the host's own API — and leaves the rest out, so an action
   * written for one row is never offered where it would act on one of many.
   * Default `false`: a row's own cluster always acts on its one row.
   */
  selection?: boolean;
}

export interface ItemActions<TRow>
  extends
    RenderSlot<ItemActionContribution<TRow>>,
    ItemActionsDescriptor<TRow> {}

/** No `useActive` declared: the action's rest state does not depend on the row. */
const useNoActive = (_row: unknown): boolean | undefined => undefined;

/**
 * One contributed action for one row, with the rest filter applied. A
 * component of its own so `useActive` is an ordinary hook call at a stable
 * position (one cell = one contribution), never a hook inside a loop.
 */
function ItemActionCell<TRow>({
  item,
  props,
  filter,
}: {
  item: ItemActionContribution<TRow>;
  props: ItemActionProps<TRow>;
  filter: ItemActionFilter;
}): ReactNode {
  const useActive: Hook<(row: TRow) => boolean | undefined> =
    item.useActive ?? useNoActive;
  const active = useActive(props.row);
  if (!itemActionPasses(item.zone ?? "revealed", active, filter)) return null;
  const C = item.component;
  return (
    <C
      row={props.row}
      hasChildren={props.hasChildren}
      placement={props.placement}
    />
  );
}

/**
 * Mint a per-consumer item-action slot. The returned value is **callable for
 * contributions** (`PageActions({ id, component })`, like any `defineRenderSlot`
 * result) and carries `useItems`, the `ItemActionsDescriptor` views consume.
 * Each consumer calls this once with a stable id; contributors register an
 * action once; every `<DataView>` view draws them in its own trailing
 * affordance.
 *
 * The slot is never `.Render`ed per row: the views read its contributions in
 * the slot's committed layout order ONCE (`useSlotOrder` — hidden ones left
 * out, `loading` until the layout is known), and each row draws only the
 * actions its arm holds, each through `renderAsContribution` (the slot's item
 * middlewares, as `.Render` would give it). A `.Render` per row and arm
 * mounted the reorder layout middleware and a host-axis measurement each time
 * (four per Sonata library card).
 */
export function defineItemActions<TRow>(): ItemActions<TRow> {
  const slot = defineRenderSlot<ItemActionContribution<TRow>>({
    docLabel: (p) => p.id,
  });
  // A module-level hook handed the slot: a hook defined in this factory and
  // closing over `slot` is compiled by the React Compiler on its own, which
  // takes `slot` for a module global and hoists the callbacks naming it out
  // of the factory, where it is undefined.
  const useItems = (): ItemActionItemsRead<TRow> => useItemsOf(slot);
  // `slot` is a callable function-object (like every defineRenderSlot result);
  // attach `useItems` the same way `.Render`/`.useContributions` are attached.
  return Object.assign(slot, { useItems }) as ItemActions<TRow>;
}

const LOADING = { status: "loading" } as const;

/** The slot's actions in its committed layout order, as views draw them. */
function useItemsOf<TRow>(
  slot: RenderSlot<ItemActionContribution<TRow>>,
): ItemActionItemsRead<TRow> {
  const order = useSlotOrder(slot);
  // The layout's last known answer survives a failed re-read; with none,
  // there is no order to draw — loudly.
  const items = foldResource(order, {
    ready: (list) => list,
    loading: () => null,
    error: (error, stale) => {
      if (stale === undefined) throw error;
      return stale;
    },
  });
  return useMemo((): ItemActionItemsRead<TRow> => {
    if (items === null) return LOADING;
    return {
      status: "ready",
      items: items.map((sealed): ItemActionItem<TRow> => {
        const item = sealed as unknown as ItemActionContribution<TRow>;
        return {
          // Unique in the slot even when two plugins contribute one id (the
          // key `.Render` gives a contribution).
          key: `${(sealed as unknown as Contribution)._pluginId}:${item.id}`,
          zone: item.zone ?? "revealed",
          hasActive: item.useActive !== undefined,
          draw: (props, filter) =>
            renderAsContribution(
              slot,
              sealed,
              <ItemActionCell item={item} props={props} filter={filter} />,
            ),
        };
      }),
    };
  }, [items, slot]);
}
