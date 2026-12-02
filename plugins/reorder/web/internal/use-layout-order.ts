import { useMemo } from "react";
import type { Contribution } from "@plugins/framework/plugins/web-sdk/core";
import type { SlotHandle } from "@plugins/framework/plugins/slot-declaration/core";
import { useSetConfig } from "@plugins/config_v2/web";
import type { ReorderTree } from "@plugins/fields/plugins/reorder-tree/core";
import {
  mapResource,
  type ResourceResult,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import type { SlotLayoutEntry } from "@plugins/primitives/plugins/slot-render/web";
import { useReorderNodeTypes } from "@plugins/reorder/plugins/node-types/web";
import type { ReorderNodeType } from "@plugins/reorder/plugins/node-types/core";
import { reorderDescriptors } from "./descriptors";
import { useReorderTree } from "./use-reorder-config";
import {
  applyTree,
  isNodeData,
  type ReorderState,
  type TopLevelEntry,
} from "./sorting";
import {
  fallbackNodeId,
  useAreaWrites,
  type ReorderAreaWrites,
} from "./area-writes";
import { renderNodeAtRest } from "./render-node";

const NO_TREE: ReorderTree = [];
const NO_STATE: ReorderState = { entries: [], hidden: [] };

/**
 * `entries` as a slot-render layout tree: each contribution an item, each node
 * its generic roles and a `render` bound to its node type.
 *
 * A node of a type the registry does not know throws, naming the slot and the
 * type: a host drawing the slot itself would otherwise drop it with nothing
 * said (`reorder:layout-nodes` keeps committed layouts free of one).
 */
export function layoutTreeOf(
  slotId: string,
  entries: readonly TopLevelEntry[],
  nodeTypes: ReadonlyMap<string, ReorderNodeType>,
  writes: ReorderAreaWrites,
): SlotLayoutEntry<Contribution>[] {
  return entries.map((entry): SlotLayoutEntry<Contribution> => {
    if (!isNodeData(entry)) return { kind: "item", contribution: entry };
    const nodeType = nodeTypes.get(entry.type);
    if (!nodeType) {
      throw new Error(
        `reorder: the layout of "${slotId}" places a node of type "${entry.type}", which no registered node type (reorder/node-types) draws — fix config/**/${slotId}.jsonc`,
      );
    }
    return {
      kind: "node",
      key: entry.id ?? fallbackNodeId(entry),
      container: nodeType.container,
      overflow: nodeType.overflow === true,
      members: layoutTreeOf(slotId, entry.members ?? [], nodeTypes, writes),
      render: (args) => renderNodeAtRest(nodeType, entry, writes, args),
    };
  });
}

/**
 * The layout slot-render's `useSlotLayout` / `useSlotOrder` read
 * (`SlotRender.Order`, contributed by `reorder/slot-middleware`): the slot's
 * config tree applied over its contributions — the same `useReorderTree` +
 * `applyTree` the list middleware draws — as a tree, hidden contributions left
 * out. Each node draws through its node type at rest (`renderNodeAtRest`, the
 * list middleware's own), its writes bound to the slot's layout. Throws for a
 * slot that is not reorderable. A read: `loading` until the layout is known; on
 * error, `stale` is the last-known layout when there was one.
 */
export function useLayoutOrder(
  slot: SlotHandle,
  contributions: readonly Contribution[],
): ResourceResult<readonly SlotLayoutEntry<Contribution>[]> {
  const descriptor = reorderDescriptors.get(slot.id);
  if (!descriptor) {
    throw new Error(`useLayoutOrder: "${slot.id}" is not a reorderable slot`);
  }
  const tree = useReorderTree(descriptor);
  const setConfig = useSetConfig(descriptor);
  const nodeTypes = useReorderNodeTypes();
  const state = useMemo(
    () => mapResource(tree, (t) => applyTree(contributions, t)),
    [contributions, tree],
  );
  // The writes read the latest known tree when they fire — only a drawn node
  // fires one, and a node is drawn only from a known layout.
  const knownTree =
    tree.status === "ready"
      ? tree.data
      : tree.status === "error"
        ? tree.stale
        : undefined;
  const knownState =
    state.status === "ready"
      ? state.data
      : state.status === "error"
        ? state.stale
        : undefined;
  const writes = useAreaWrites(
    knownTree ?? NO_TREE,
    knownState ?? NO_STATE,
    setConfig,
  );
  return useMemo(
    () =>
      mapResource(state, (s) =>
        layoutTreeOf(slot.id, s.entries, nodeTypes, writes),
      ),
    [state, nodeTypes, writes, slot.id],
  );
}
