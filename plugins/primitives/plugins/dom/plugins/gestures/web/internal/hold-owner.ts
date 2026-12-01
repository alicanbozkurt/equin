/**
 * Who a finger's hold belongs to, when two gestures want it: a touch drag
 * (sortable-list's sensor, after 250ms) and a long-press that does something
 * else with the item (multi-select's selection, after 450ms). The drag would
 * always win on time, so the item that owns its hold says so, and the drag
 * sensor stands down for a press on it.
 *
 * An element wears {@link holdOwnerProps}`(true)` while its hold is its own.
 * {@link isHoldOwned} answers, for a press and the draggable it reached,
 * whether an owner sits at or inside that draggable on the press's path — the
 * innermost gesture wins: a draggable chip inside a selectable row still
 * drags, a selectable row inside (or as) a draggable wrapper selects.
 */

const HOLD_OWNER_ATTR = "data-hold-owner";

/** The props an element spreads to own (or not) a finger's hold on it. */
export type HoldOwnerProps = { "data-hold-owner"?: "" };

/** Spread on the element whose hold is its own while `owned`. */
export function holdOwnerProps(owned: boolean): HoldOwnerProps {
  return owned ? { [HOLD_OWNER_ATTR]: "" } : {};
}

/**
 * Whether a press on `target` that reached the draggable `draggable` belongs
 * to a hold owner rather than to the drag: the nearest owner above `target`
 * is `draggable` itself or inside it.
 */
export function isHoldOwned(
  target: EventTarget | null,
  draggable: EventTarget | null,
): boolean {
  if (!(target instanceof Element) || !(draggable instanceof Node))
    return false;
  const owner = target.closest(`[${HOLD_OWNER_ATTR}]`);
  return owner !== null && draggable.contains(owner);
}
