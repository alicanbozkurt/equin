import type { ConversationStatus } from "@plugins/tasks/plugins/tasks-core/core";

/**
 * Whether a run handed back and then just sat: the conversation is still
 * open, at rest, waiting on nothing, and nobody (a turn the user sent, an
 * answer to its question) has spoken to it since its latest hand-back. Such
 * a worker reported but never exited (task-1796182026-lhks9h sat two days
 * so): the digest marks it idle, and only then may its supervisor close it
 * (push-and-exit's `close_task`). A word from the user after the hand-back
 * puts them back in the run — it is theirs, not the supervisor's to close.
 *
 * A run whose close is already requested (`closeRequested`, the flag
 * push-and-exit's `requestCleanExit` writes for `exit_clean`, `handoff` and
 * `close_task`) is closing, not idle: its hand-back event arrives before the
 * finalize job marks it `done`, and read as idle it asked the supervisor to
 * close a worker that already exited (five in a row on 2026-12-04, each
 * `close_task` answering "Nothing to close").
 */
export function idleAfterHandBack(c: {
  /** "waiting" / "gone" at rest; a busy or closed status is never idle. */
  status: ConversationStatus;
  waitingFor: string | null;
  handedBackAt: Date | null;
  userSpokeAt: Date | null;
  /** The conversation row's `closeRequested`: an exit is under way. */
  closeRequested: boolean;
}): boolean {
  if (c.handedBackAt === null) return false;
  if (c.closeRequested) return false;
  if (c.status !== "waiting" && c.status !== "gone") return false;
  if (c.waitingFor !== null) return false;
  return c.userSpokeAt === null || c.userSpokeAt <= c.handedBackAt;
}
