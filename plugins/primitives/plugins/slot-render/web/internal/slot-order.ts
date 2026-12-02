import type {
  Contribution,
  SealContributions,
  Slot,
} from "@plugins/framework/plugins/web-sdk/core";
import type { SlotHandle } from "@plugins/framework/plugins/slot-declaration/core";
import { useMemo } from "react";
import {
  mapResource,
  readyResource,
  type ResourceResult,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import { SlotRender } from "./slots";
import type { ItemsOnlySlot, SlotLayoutEntry } from "./types";

/** No layout engine: the registration order IS the layout, known at once, items only. */
function useRegistrationOrder(
  _slot: SlotHandle,
  contributions: readonly Contribution[],
): ResourceResult<readonly SlotLayoutEntry<Contribution>[]> {
  return useMemo(
    () =>
      readyResource(
        contributions.map((contribution): SlotLayoutEntry<Contribution> => ({
          kind: "item",
          contribution,
        })),
      ),
    [contributions],
  );
}

/**
 * A slot's layout — what `.Render` would draw, in its order — as a TREE, for a
 * host that draws the slot itself (a report, a row's actions, a menu): its
 * contributions (hidden ones left out) and the nodes the layout places between
 * them (spacers, dividers, header and overflow groups), a container's members
 * inside it. A host draws a node through its `render`, or acts on its generic
 * `container` / `overflow` roles; it never names a node type. Draw each item
 * through `renderAsContribution` so its row still gets the item middlewares
 * (isolation, lineage).
 *
 * This is how such a host is ordered: never by a number on the contribution
 * (`defineSlot` rejects one). The layout is the slot's reorder config
 * (`config/<plugin>/<slotId>.jsonc`, seeded by `./equin build`), applied by
 * the `SlotRender.Order` contribution — reorder's, a companion of this plugin,
 * so it ships wherever slots render. Without one (a test fixture that leaves
 * it out) the contributions keep registration order, items only, as `.Render`
 * does without its list middleware.
 *
 * The answer is a read (`ResourceResult`): `loading` until the slot's layout is
 * known — render a loading state (or nothing), never the contributions in raw
 * order, which would show hidden items and then jump. On error, `stale` is the
 * last-known layout when there was one.
 */
export function useSlotLayout<P>(
  slot: Slot<P>,
): ResourceResult<readonly SlotLayoutEntry<SealContributions<P>>[]> {
  const contributions = slot.useContributions();
  const orders = SlotRender.Order.useContributions();
  if (orders.length > 1) {
    throw new Error(
      `slot-render: ${orders.length} SlotRender.Order contributions — a slot has one layout`,
    );
  }
  // Fixed for the page's lifetime: the one order is a companion of
  // slot-render, loaded with it, so this never switches between renders.
  const useOrder = orders[0]?.useOrder ?? useRegistrationOrder;
  // The sealed contributions carry `_pluginId` + `id`, all an order needs;
  // they lack `_slot`, so widen through `unknown` — and back.
  return useOrder(
    slot,
    contributions as unknown as readonly Contribution[],
  ) as unknown as ResourceResult<
    readonly SlotLayoutEntry<SealContributions<P>>[]
  >;
}

/**
 * Every contribution of a layout tree, in order — a container's members in its
 * place — and the nodes left out. For a host that needs the slot's contributions
 * as a SET (merging their statuses), not for drawing the layout: drawing it
 * flat drops its nodes.
 */
export function slotLayoutItems<C>(
  entries: readonly SlotLayoutEntry<C>[],
): C[] {
  const out: C[] = [];
  const walk = (list: readonly SlotLayoutEntry<C>[]) => {
    for (const entry of list) {
      if (entry.kind === "item") out.push(entry.contribution);
      else walk(entry.members);
    }
  };
  walk(entries);
  return out;
}

/**
 * {@link useSlotLayout}, flat: the contributions of an ITEMS-ONLY slot in
 * layout order — for a host that draws its contributions only (a segmented
 * control, a list of views, a stack of layers).
 *
 * Only an items-only slot is accepted — one declared
 * `defineRenderSlot({ layout: "items" })`, or a slot with no layout of nodes
 * (`defineSlot`, `defineOrderedSlot`). Any other render slot's layout may
 * place nodes, which a flat list would silently drop: passing one is a type
 * error — read it with `useSlotLayout` and draw its nodes. Should a node reach
 * an items-only slot anyway (a hand-edited layout `reorder:layout-nodes` has
 * not seen), this throws naming the slot rather than drop it.
 */
export function useSlotOrder<P>(
  slot: ItemsOnlySlot<P>,
): ResourceResult<readonly SealContributions<P>[]> {
  const layout = useSlotLayout(slot);
  return useMemo(
    () =>
      mapResource(layout, (entries) =>
        entries.map((entry) => {
          if (entry.kind === "node") {
            throw new Error(
              `slot-render: the layout of "${slot.id}" places a node ("${entry.key}") in a slot whose host draws items only — remove it from config/**/${slot.id}.jsonc's layout`,
            );
          }
          return entry.contribution;
        }),
      ),
    [layout, slot],
  );
}
