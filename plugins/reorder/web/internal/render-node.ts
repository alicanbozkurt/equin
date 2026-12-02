import type { ReactNode } from "react";
import type { ReorderNodeType } from "@plugins/reorder/plugins/node-types/core";
import type { ReorderNodeData } from "./sorting";
import { fallbackNodeId, type ReorderAreaWrites } from "./area-writes";

/**
 * One layout node drawn at rest — its node type's `render`, the payload parsed
 * by the type's schema, its writes (a header's collapse toggle, a removal)
 * bound to the slot's layout. A collapsed container is handed no children.
 *
 * The ONE spelling of a node at rest, shared by the two readers of a slot's
 * layout that draw nodes: the list middleware (`.Render`) and the tree read
 * (`useLayoutOrder`, what `useSlotLayout` returns), so a node drawn by a host
 * that draws the slot itself is the node `.Render` would have drawn.
 */
export function renderNodeAtRest(
  nodeType: ReorderNodeType,
  data: ReorderNodeData,
  writes: ReorderAreaWrites,
  args: { children?: ReactNode; orientation: "horizontal" | "vertical" },
): ReactNode {
  const parsed = nodeType.schema.safeParse(data.payload);
  const payload = parsed.success ? parsed.data : {};
  const renderId = data.id ?? fallbackNodeId(data);
  const collapsed =
    nodeType.container &&
    (payload as { collapsed?: boolean }).collapsed === true;
  return nodeType.render({
    payload,
    id: nodeType.container ? data.id : renderId,
    editMode: false,
    orientation: args.orientation,
    children: nodeType.container && !collapsed ? args.children : undefined,
    onPatch: (next) =>
      writes.patchNode(renderId, next as Record<string, unknown>),
    onRemove: () => writes.removeNode(data.id ?? renderId),
  });
}
