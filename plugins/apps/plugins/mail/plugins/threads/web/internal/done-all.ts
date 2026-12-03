import type {
  DataViewRowEntry,
  DataViewSection,
} from "@plugins/primitives/plugins/data-view/core";
import {
  primaryMailAction,
  type MailThreadRow,
} from "@plugins/apps/plugins/mail/plugins/cache/core";

/**
 * The threads drawn by entries: each row, attached rows beneath it, and
 * every member a bundle (fold) row counts — the rows the list has LOADED,
 * nothing more.
 */
export function drawnThreads(
  entries: readonly DataViewRowEntry<unknown>[],
): MailThreadRow[] {
  return entries.flatMap((e) => [
    ...(e.foldGroup === undefined ? [e.row as MailThreadRow] : []),
    ...drawnThreads(e.children ?? []),
  ]);
}

/** What a Done all marks, and the locked threads it leaves (its toast says how many). */
export interface DoneAllTarget {
  ids: string[];
  lockedKept: number;
}

/**
 * What a Done all marks — THE rule for a day's and a bundle's alike: the
 * threads drawn under it (`drawnThreads` of a day section's entries, or a
 * bundle row's members, exactly what its count counts) whose action is
 * Done, locked ones left out (`lockedKept`): a lock turns Done off. Never a thread the list has not
 * loaded: no older or unseen mail, nothing past what is on screen. `null`
 * when it has nothing to mark (no Done all is offered).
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
 * section — its rows and the bundle rows in it, whole — but the locked ones.
 * `null` offers none (plain, so `headerActions` answers `null`).
 */
export function sectionDoneAll(
  section: DataViewSection<unknown>,
): DoneAllTarget | null {
  return doneAllTarget(drawnThreads(section.entries));
}
