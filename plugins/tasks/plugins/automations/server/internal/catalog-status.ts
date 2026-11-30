import type { TaskStatus } from "@plugins/tasks/plugins/tasks-core/core";

// The one reading of a task's status the catalog shows, written once: the
// open-task query in `origin.ts` filters on it, and `catalogStatusMoved` tells
// the status-change job which transitions can move the catalog — so the two
// cannot disagree.

/**
 * The statuses that CLOSE a task an automation filed: until then it is open
 * (`openTaskId`), and the automation files nothing beside it. Held and
 * attempted-without-a-push stay open — they are a person's to look at.
 */
export const FILED_CLOSED_STATUSES = ["done", "dropped"] as const;

const FILED_CLOSED: ReadonlySet<string> = new Set(FILED_CLOSED_STATUSES);

/**
 * Whether a task moving from `previous` to `next` can change what the catalog
 * shows for it: it opens or closes a filing. A running agent's turn
 * (`in_progress` ↔ `need_action`) does not.
 */
export function catalogStatusMoved(
  previous: TaskStatus,
  next: TaskStatus,
): boolean {
  return FILED_CLOSED.has(previous) !== FILED_CLOSED.has(next);
}
