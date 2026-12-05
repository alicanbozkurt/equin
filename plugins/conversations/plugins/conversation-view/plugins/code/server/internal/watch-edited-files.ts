import { WorktreeGoneError } from "@plugins/primitives/plugins/commit-list/server";
import type { LeaseRecord } from "@plugins/packages/plugins/watched-memo/core";
import { editedFilesMemo } from "./edited-files-cache";

/**
 * Hear the worktree's edited-files list change until the returned stop runs.
 * Watchers of one worktree — however many conversations show it — share one
 * checkout watch and one pass per change (`editedFilesMemo`, its passes
 * profiled as `watch-edited-files:pass`); while watched, a read is the held
 * list. Resolves once the watch is live. A worktree that is gone has nothing
 * to watch (the loader answers it `unresolved`), so it resolves to a no-op
 * stop.
 */
export async function watchEditedFiles(
  worktreePath: string,
  onChange: () => void,
): Promise<() => void> {
  try {
    return await editedFilesMemo.watch(worktreePath, onChange);
  } catch (err) {
    if (!(err instanceof WorktreeGoneError)) throw err;
    return () => {};
  }
}

/**
 * Someone is likely to open this worktree's edited files soon (its agent's
 * turn just ended): keep it watched for a while (`editedFilesMemo`'s
 * linger), its first pass run now rather than while they wait — or, leased
 * already, the pass the changes heard since are owed (a leased checkout
 * nobody views runs none on a change). A worktree that is gone has nothing
 * to warm. Resolves once the watch is live.
 */
export async function warmEditedFiles(worktreePath: string): Promise<void> {
  try {
    await editedFilesMemo.warm(worktreePath);
  } catch (err) {
    if (!(err instanceof WorktreeGoneError)) throw err;
  }
}

/**
 * Hear the edited-files leases held after each change to them, to keep them
 * across a restart (the machine half's leases file). Returns the unsubscribe.
 */
export function onEditedFilesLeasesChange(
  listener: (records: readonly LeaseRecord[]) => void,
): () => void {
  return editedFilesMemo.onLeasesChange(listener);
}

/**
 * Take back the leases the previous backend of this namespace held: each
 * checkout still within its 10 min is watched again, its first pass run now.
 * A checkout gone since has nothing to watch; any other failure to open a
 * watch is thrown, after the others were restored.
 */
export async function restoreEditedFilesLeases(
  records: readonly LeaseRecord[],
): Promise<number> {
  const { restored, failed } = await editedFilesMemo.restoreLeases(records);
  const unexpected = failed.filter(
    (f) => !(f.error instanceof WorktreeGoneError),
  );
  if (unexpected.length > 0) {
    throw new AggregateError(
      unexpected.map((f) => f.error),
      `[edited-files] could not watch ${unexpected.map((f) => f.key).join(", ")} again`,
    );
  }
  return restored;
}
