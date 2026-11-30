import { TaskLaunchServer } from "./contribution";

/**
 * Copy every carried launch option from a task onto the task that takes its
 * work over (a hand-off). THE read of the carry verb: the hand-off names no
 * option, so one added later carries with no edit at the call site.
 * Sequential, and errors propagate. An option with no `carry` is skipped —
 * that absence is its declaration that it does not carry.
 */
export async function carryLaunchOptions(
  fromTaskId: string,
  toTaskId: string,
): Promise<void> {
  for (const entry of TaskLaunchServer.getContributions()) {
    await entry.carry?.(fromTaskId, toTaskId);
  }
}
