import { serveValue } from "@plugins/network/plugins/live/server";
import { prototypeThumbnails, type ThumbnailState } from "../../core";
import { reconcileOnce } from "./sync";

/**
 * Thumbnail state per prototype slug, held in memory.
 *
 * In memory rather than in a table on purpose: every arm of it is derivable
 * from the filesystem (a fingerprint, and whether that fingerprint's PNG
 * exists), so persisting it would be a second copy of a truth the disk already
 * holds — free to rebuild at boot, and impossible to leave stale.
 */
const states = new Map<string, ThumbnailState>();

/**
 * Server side of `prototypes.thumbnails`. Push: the render job notifies on
 * completion, so a card updates itself.
 *
 * The map is not known until this boot's first full reconcile has decided
 * every prototype, so the loader answers only after it (`reconcileOnce`, run
 * by this read if the warm-up has not got to it yet). Serving the empty map of
 * a backend that just restarted would be a loaded answer saying "no picture"
 * for every card: each drew its colored stand-in until the warm-up ran, 1–2 s
 * later, then swapped in the picture the cache held all along.
 */
export const prototypeThumbnailsServed = serveValue(prototypeThumbnails, {
  source: "external",
  changes: "notified",
  loader: async () => {
    await reconcileOnce();
    return Object.fromEntries(states);
  },
});

/** What we last recorded for one prototype, if anything. */
export function readThumbnailState(name: string): ThumbnailState | undefined {
  return states.get(name);
}

/** Record one prototype's state and push it. */
export function setThumbnailState(name: string, state: ThumbnailState): void {
  states.set(name, state);
  prototypeThumbnailsServed.notify();
}

/**
 * Replace the whole map and push ONCE. The reconcile pass touches every
 * prototype, and N pushes for one edit is churn every open gallery would have
 * to re-render through.
 */
export function replaceThumbnailStates(
  next: Map<string, ThumbnailState>,
): void {
  states.clear();
  for (const [name, state] of next) states.set(name, state);
  prototypeThumbnailsServed.notify();
}

/**
 * Set some prototypes' states and drop others', and push ONCE — the
 * incremental twin of {@link replaceThumbnailStates}, for a change that named
 * the prototypes it moved.
 */
export function patchThumbnailStates(
  set: Map<string, ThumbnailState>,
  remove: readonly string[],
): void {
  for (const name of remove) states.delete(name);
  for (const [name, state] of set) states.set(name, state);
  prototypeThumbnailsServed.notify();
}
