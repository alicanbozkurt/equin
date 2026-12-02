import { useMemo } from "react";
import type { Contribution } from "@plugins/framework/plugins/web-sdk/core";
import { renderIsolated } from "@plugins/primitives/plugins/slot-render/web";
import type {
  ItemActionItem,
  ItemActionItemsRead,
  ItemActionsDescriptor,
} from "../../core";
import { DataViewSlots, collectionItemActionKey } from "../slots";
import { itemActionPasses } from "./item-action-rest";

// The list's own `itemActions`, plus every action its COLLECTION declares
// (`DataViewSlots.CollectionItemAction`) — folded into ONE descriptor, so the
// views (and `useItemActionZones`) see a single set and never know there were
// two. A collection's actions live in the revealed cluster (no `useActive`),
// after the list's own.

const NO_ITEMS: ItemActionItemsRead<unknown> = { status: "ready", entries: [] };
const useNoItems = (): ItemActionItemsRead<unknown> => NO_ITEMS;

/**
 * `consumer` with the actions registered for `collectionKey` appended. Always
 * the same hook shape — a wrapper even when there is nothing to append — so a
 * collection action registering after the view mounted (a deferred tier)
 * changes what is drawn, never how many hooks run. Stable across renders
 * while neither input changes.
 */
export function useCollectionItemActions(
  collectionKey: string | undefined,
  consumer: ItemActionsDescriptor<unknown> | undefined,
): ItemActionsDescriptor<unknown> {
  const all = DataViewSlots.CollectionItemAction.useContributions();
  const owned = useMemo(
    () =>
      collectionKey === undefined
        ? []
        : all.filter((c) => collectionItemActionKey(c.owner) === collectionKey),
    [all, collectionKey],
  );
  const ownedItems = useMemo(
    () =>
      owned.map((c): ItemActionItem<unknown> => ({
        kind: "item",
        key: `collection:${(c as unknown as Contribution)._pluginId}:${c.id}`,
        zone: "revealed",
        hasActive: false,
        draw: (props, filter) =>
          itemActionPasses("revealed", undefined, filter)
            ? renderIsolated(
                DataViewSlots.CollectionItemAction,
                c as unknown as Contribution,
                {
                  row: props.row,
                  hasChildren: props.hasChildren,
                  placement: props.placement,
                },
              )
            : null,
      })),
    [owned],
  );
  return useMemo(() => {
    const useConsumerItems = consumer?.useItems ?? useNoItems;
    // One merge per read of the list's own actions, kept with THIS set of
    // collection actions (a new set mints a new hook and a new cache), so the
    // views' arms keep their identity across renders.
    const merged = new WeakMap<
      ItemActionItemsRead<unknown>,
      ItemActionItemsRead<unknown>
    >();
    const useItems = (): ItemActionItemsRead<unknown> => {
      const read = useConsumerItems();
      let out = merged.get(read);
      if (out === undefined) {
        out = mergeItems(read, ownedItems);
        merged.set(read, out);
      }
      return out;
    };
    return { useItems };
  }, [ownedItems, consumer]);
}

/** The list's own read with the collection's actions after them (top level,
 *  after the whole layout: they have no place in it). */
function mergeItems(
  read: ItemActionItemsRead<unknown>,
  owned: readonly ItemActionItem<unknown>[],
): ItemActionItemsRead<unknown> {
  if (owned.length === 0 || read.status !== "ready") return read;
  return { status: "ready", entries: [...read.entries, ...owned] };
}
