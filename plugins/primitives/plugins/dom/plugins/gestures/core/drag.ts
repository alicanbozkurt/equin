import { PRESS_SLOP } from "./long-press";

/**
 * When a press becomes a drag, by what pointed. Written once, read by the one
 * drag-sensor set (`primitives/sortable-list`'s `useDragSensors`).
 *
 * - A mouse or a pen drags after 4px of travel, so a click still clicks.
 * - A finger drags after holding still for 250ms (drifting at most
 *   {@link PRESS_SLOP}): a finger that moves at once is scrolling the list,
 *   and the list must scroll. Shorter than `LONG_PRESS_MS`, so a hold
 *   on something draggable picks it up rather than opening its menu.
 */
export const DRAG_ACTIVATION = {
  pointer: { distance: 4 },
  touch: { delay: 250, tolerance: PRESS_SLOP },
} as const;
