import type { ConversationStatus } from "@plugins/tasks/plugins/tasks-core/core";

/**
 * The statuses the rail shows, in the order it shows them: the running first,
 * then the starting, then the ones waiting on you. Running ones are few and
 * the waiting can be dozens (51 on main, 2026-12-04): waiting first would
 * push every running agent below the rail's fold. A row whose status is
 * unverified ranks last: its last known status is no claim (`convStatusDot`
 * paints it neutral), so its place must not make one either. A conversation whose process vanished (`gone`) or that ended is the
 * full list's (Lost, Done), not the rail's — the rail is what is live now.
 */
const RAIL_ORDER: Partial<Record<ConversationStatus, number>> = {
  working: 0,
  starting: 1,
  waiting: 2,
};

const UNVERIFIED_RANK = 3;

type RailRow = {
  status: ConversationStatus;
  statusUnverifiedSince: Date | null;
  createdAt: Date;
};

function railRank(c: RailRow): number {
  return c.statusUnverifiedSince === null
    ? RAIL_ORDER[c.status]!
    : UNVERIFIED_RANK;
}

/** The live conversations in rail order (newest first within a rank). */
export function railConversations<C extends RailRow>(rows: readonly C[]): C[] {
  return rows
    .filter((c) => RAIL_ORDER[c.status] !== undefined)
    .sort(
      (a, b) =>
        railRank(a) - railRank(b) ||
        b.createdAt.getTime() - a.createdAt.getTime(),
    );
}
