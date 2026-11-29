import type { ConversationStatus } from "./conversation-status";

/**
 * The columns a close writes on a conversation, beside its status move
 * (`statusSince` restarts only when the status changes): the one spelling of
 * a close, written by `markConversationClosed` on the server and drawn by
 * every close button's prediction (`closedConversationRow`).
 */
export function closedConversationColumns(endedAt: Date) {
  return {
    status: "done" satisfies ConversationStatus,
    endedAt,
    workingOn: null,
    statusUnverifiedSince: null,
  } as const;
}

/** What a close reads and writes of a conversation row (any list of them). */
interface ClosableRow {
  status: ConversationStatus;
  statusSince: Date | null;
}

/**
 * A conversation row as closing it at `endedAt` leaves it: the server's own
 * write (`closedConversationColumns`), `statusSince` moved as its status
 * write moves it (only when the status changes), and the derived `active`
 * (`status <> 'done'`, the lists' expression) false where the row carries it.
 */
export function closedConversationRow<R extends ClosableRow>(
  row: R,
  endedAt: Date,
): R {
  return {
    ...row,
    ...closedConversationColumns(endedAt),
    statusSince: row.status === "done" ? row.statusSince : endedAt,
    ...("active" in row ? { active: false } : {}),
  };
}
