import { databaseForkedAt } from "@plugins/database/plugins/fork-point/server";
import { INTERRUPTED_ERROR } from "../../core";
import { workingUnstoppedSdkConversationIds } from "../../server/internal/rows";
import { leaseAgentRow } from "./agent-row-lease";
import { runningAgentIds } from "./agent-processes";
import { catchUpNow } from "./consumer";

/**
 * A turn lost with its process: an agent whose projection says a turn runs,
 * while no process runs for it — it died without writing `exited` (the
 * computer crashed or restarted, the process was killed). Its turn never
 * finished, and with no process nothing will: the conversation is recorded
 * stopped (`interrupted`), so it is listed with the API-error stops — the
 * Claude Code health row's Resume all — and resumed by the same resume turn.
 *
 * Before (2026-12-01, a crash with five agents mid-turn): the reconciler
 * settled each such row to `waiting` and hibernated it, opening one resumed
 * its session at rest, and nothing anywhere said those turns were cut off or
 * offered to restart them.
 *
 * Run on every reconciler pass over this runtime (`list()`, at boot and each
 * minute): `running` is what that pass found alive. The reducer records the
 * same stop when a new process starts over a turn no pass saw lost (a resume
 * on open racing the first pass); whichever comes first, the other keeps it.
 */
export async function recordLostTurns(
  running: readonly string[],
): Promise<void> {
  const alive = new Set(running);
  const candidates = (
    await workingUnstoppedSdkConversationIds(await databaseForkedAt())
  ).filter((id) => !alive.has(id));
  await Promise.all(candidates.map(recordLostTurn));
}

async function recordLostTurn(id: string): Promise<void> {
  // A dead agent's events file is complete: apply it first, so a turn that
  // ended (or an `exited`) the consumer had not applied yet is not read as
  // cut off.
  await catchUpNow(id);
  await leaseAgentRow(id, async (lease) => {
    const row = lease.row;
    if (!row?.working || row.stoppedAt !== null) return;
    // A start since the pass looked (its pid file is written before it runs
    // anything) is the reducer's to judge at its `started`.
    if ((await runningAgentIds([id])).length > 0) return;
    await lease.update({ stoppedAt: new Date(), stopError: INTERRUPTED_ERROR });
  });
}
