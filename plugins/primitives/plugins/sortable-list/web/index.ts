import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export { SortableList } from "./internal/sortable-list";
export type { SortableListProps } from "./internal/sortable-list";
export { SortableItem } from "./internal/sortable-item";
export type {
  SortableItemProps,
  SortableItemState,
} from "./internal/sortable-item";
export {
  DeferredSortableHost,
  DeferredSortableList,
} from "./internal/deferred-sortable";
export type {
  DeferredSortableHostProps,
  DeferredSortableListProps,
} from "./internal/deferred-sortable";
export { useDragSensors } from "./internal/drag-sensors";
export { arrayMove, rectSortingStrategy } from "./internal/strategies";
export type { SortingStrategy } from "./internal/strategies";

export default {
  description:
    "Generic sortable list primitive with smooth displacement animations. Wraps @dnd-kit/sortable into SortableList + SortableItem components, useDragSensors — the one drag-sensor set every dnd-kit context mounts (mouse and pen after 4px, a finger after a 250ms hold so a moving finger still scrolls, keyboard on request; each activating only on a press that is the handle's own — not one bubbled from a portaled popover, not one in text entry), plus DeferredSortableList / DeferredSortableHost for a list draggable only in a mode (no drag machinery mounted while disabled, items never remounted by the toggle; its items are deferred-item's DeferredSortableItem, which imports no dnd-kit).",
  contributions: [],
} satisfies PluginDefinition;
