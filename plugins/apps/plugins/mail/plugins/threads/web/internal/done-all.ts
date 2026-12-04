import type {
  DataViewRowEntry,
  DataViewSection,
} from "@plugins/primitives/plugins/data-view/core";
import {
  primaryMailAction,
  type MailThreadRow,
} from "@plugins/apps/plugins/mail/plugins/cache/core";

/**
 * The threads drawn as rows of their own by entries: each row and the rows
 * attached beneath it — never a bundle (fold) row nor anything in it: a
 * bundle is cleared by its own Done all, which stands for the whole bundle
 * (the user's rule: a day's Done all never touches mail inside a bundle).
 */
export function drawnThreads(
  entries: readonly DataViewRowEntry<unknown>[],
): MailThreadRow[] {
  return entries.flatMap((e) =>
    e.foldGroup !== undefined
      ? []
      : [e.row as MailThreadRow, ...drawnThreads(e.children ?? [])],
  );
}

/** What a Done all marks, and the locked threads it leaves (its toast says how many). */
export interface DoneAllTarget {
  ids: string[];
  lockedKept: number;
}

/**
 * What a day's Done all marks: the threads drawn as rows of their own under
 * it (`drawnThreads`) whose action is Done, locked ones left out
 * (`lockedKept`): a lock turns Done off. Never a thread the list has not
 * loaded, and never mail inside a bundle row. `null` when it has nothing to
 * mark (no Done all is offered).
 */
export function doneAllTarget(
  threads: readonly MailThreadRow[],
): DoneAllTarget | null {
  const inbox = threads.filter(
    (t) => primaryMailAction(t.mailboxes).op === "archive",
  );
  const ids = inbox.filter((t) => t.locked !== true).map((t) => t.id);
  if (ids.length === 0) return null;
  return { ids, lockedKept: inbox.length - ids.length };
}

/**
 * What a day section's Done all marks: every conversation drawn in the
 * section as a row of its own — not the bundle rows in it — but the locked
 * ones. `null` offers none (plain, so `headerActions` answers `null`).
 */
export function sectionDoneAll(
  section: DataViewSection<unknown>,
): DoneAllTarget | null {
  return doneAllTarget(drawnThreads(section.entries));
}
