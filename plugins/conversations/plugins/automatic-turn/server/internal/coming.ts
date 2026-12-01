import { eq } from "drizzle-orm";
import type { DbExecutor } from "@plugins/database/server";
import { _conversations } from "@plugins/tasks/plugins/tasks-core/server";
import { hasTurnInFlight } from "@plugins/conversations/plugins/turn-ledger/server";
import { PendingTurn, type PendingTurnEntry } from "./registry";

/**
 * Whether an agent that reads idle (`waiting`, waiting on nobody) is about to
 * take a turn with nobody doing anything more: a turn is on its way into it
 * (turn-ledger `typing` / `typed`), or a plugin's `PendingTurn` is to be typed
 * as soon as it can take one (a compaction it asked for).
 *
 * The conversation's `status` lags both: it is written by the status
 * reconciler after the turn ends, and only a reconcile after the send moves
 * it back to `working`. So "is this agent at rest?" read from the status
 * alone says yes for the instant between an agent queuing a compaction and
 * the `/compact` reaching it — a watcher was told its subtree went quiet in
 * that instant, 2026-12-01 (conv-1796139974-ffz54n, conv-1796141176-u0nuc4),
 * and messaged an agent that was about to continue on its own.
 *
 * Not coming: busy (the status already says so), stopped (no agent),
 * waiting on the user (`waitingFor`, the stuck-turn mark included — a typed
 * turn the agent never starts is not work), not found.
 */
export async function automaticTurnComing(
  conversationId: string,
  exec: DbExecutor,
): Promise<boolean> {
  return comingOn(exec, conversationId, PendingTurn.getContributions());
}

/** {@link automaticTurnComing} over a given PendingTurn collection. */
export async function comingOn(
  exec: DbExecutor,
  conversationId: string,
  entries: readonly PendingTurnEntry[],
): Promise<boolean> {
  const [row] = await exec
    .select({
      status: _conversations.status,
      waitingFor: _conversations.waitingFor,
    })
    .from(_conversations)
    .where(eq(_conversations.id, conversationId))
    .limit(1);
  if (row === undefined || row.status !== "waiting" || row.waitingFor !== null)
    return false;
  // Pending turns first, then the ledger: a sender types its turns (each
  // committed `typed`) before it clears its pending state, so a pending state
  // read as cleared means the ledger read after it sees those turns. The
  // other order misses both when the send lands between the two reads.
  for (const entry of entries)
    if (await entry.pending(conversationId, exec)) return true;
  return hasTurnInFlight(conversationId, exec);
}
