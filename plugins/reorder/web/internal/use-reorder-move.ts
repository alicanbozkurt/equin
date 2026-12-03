import type { Contribution } from "@plugins/framework/plugins/web-sdk/core";
import { useSetConfig } from "@plugins/config_v2/web";
import { useEventCallback } from "@plugins/primitives/plugins/latest-ref/web";
import { reorderDescriptors } from "./descriptors";
import { useReorderTree } from "./use-reorder-config";
import { applyTree } from "./sorting";
import { moveItemInTree } from "./move-item";

/**
 * Move one item of a reorderable slot `zone` of another, by `entryKey` — the
 * write a consumer drawing the slot's items as its own draggable rows makes
 * (the app lists, whose order IS the `Apps.App` layout). Rewrites the slot's
 * `items` tree in the user layer (`setConfig("items", …)`, as the Config pane's
 * reorder-tree field does), predicted: every read of the layout shows the move
 * at once. Items the layout never placed are placed first, in their drawn
 * order ({@link moveItemInTree}).
 *
 * Stable identity; it reads the latest layout when it fires. Throws when the
 * layout is not known yet — a drag only starts from rows drawn from a known
 * one — or for a non-reorderable `slotId`.
 */
export function useReorderMove(
  slotId: string,
  contributions: readonly Contribution[],
): (key: string, target: string, zone: "before" | "after") => void {
  const descriptor = reorderDescriptors.get(slotId);
  if (!descriptor) {
    throw new Error(`useReorderMove: "${slotId}" is not a reorderable slot`);
  }
  const tree = useReorderTree(descriptor);
  const setConfig = useSetConfig(descriptor);
  const known =
    tree.status === "ready"
      ? tree.data
      : tree.status === "error"
        ? tree.stale
        : undefined;
  return useEventCallback(
    (key: string, target: string, zone: "before" | "after") => {
      if (known === undefined) {
        throw new Error(
          `useReorderMove: the layout of "${slotId}" is not known yet`,
        );
      }
      setConfig(
        "items",
        moveItemInTree(
          known,
          applyTree(contributions, known),
          key,
          target,
          zone,
        ),
      );
    },
  );
}
