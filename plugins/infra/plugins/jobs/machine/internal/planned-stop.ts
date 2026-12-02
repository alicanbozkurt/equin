import { type SQL, sql } from "drizzle-orm";
import { db } from "@plugins/database/server";
import type { EnqueueTx } from "../../server/internal/registry";
import { _jobPlannedStops } from "../../server/internal/tables";

// A planned stop is not a crash, and only the stopping process can say so.
//
// A `minutes` handler runs in the backend, and a restart cuts it off: graphile's
// graceful `runner.stop()` waits on every in-flight handler with no bound (our
// dispatch deliberately does not hear graphile's shutdown abort — `JobCtx.signal`
// says why), so a pass still running when SIGTERM lands holds the shutdown until
// the gateway's SIGKILL, 5 s later. The row stays locked, its advisory lock dies
// with the process, and the next backend's stuck-lock sweeper finds a row "with
// no live advisory lock holder" — the same evidence a real crash leaves.
// 2026-12-01 18:29:48 UTC on main: SIGTERM, "backend killed: still running after
// SIGTERM grace" at 18:29:53, then `worktree.fsmonitor-reconcile` dropped and its
// lane reclaimed at 18:30:18, each filed as a crash (73 of 1,106 restarts of main
// in the gateway's log ran into the grace).
//
// The sweeper cannot tell the two apart after the fact; `locked_by` (the graphile
// worker pool's id, random per process) is all a row keeps of its owner. So the
// owner says it before it goes: `stampPlannedStop` writes its live pools to
// `job_planned_stops` before the runners are stopped, and the sweeper releases a
// row (or a lane) held by a stamped pool without a report. A process that dies
// without stopping — SIGKILL, OOM, a panic — never writes the stamp, and is
// reported exactly as before.

/**
 * Records `poolIds` as stopping on purpose. Called by `stopWorkers` BEFORE the
 * runners stop, so the stamp exists however the stop then ends (drained, or
 * killed at the grace). Idempotent.
 */
export async function stampPlannedStop(
  poolIds: readonly string[],
  database: EnqueueTx = db,
): Promise<void> {
  if (poolIds.length === 0) return;
  await database
    .insert(_jobPlannedStops)
    .values(poolIds.map((poolId) => ({ poolId })))
    .onConflictDoNothing();
}

/** True when `lockedBy` (a `locked_by` column) is a pool whose backend stopped on purpose. */
export function plannedStopExpr(lockedBy: SQL): SQL {
  return sql`EXISTS (SELECT 1 FROM ${_jobPlannedStops} p WHERE p.pool_id = ${lockedBy})`;
}

/**
 * Drops every stamp whose pool no longer locks a job or a queue: nothing is left
 * for it to explain. Exact, never age-based — a stamp is kept for as long as a
 * row it vouches for is still locked, however long the machine stayed off.
 */
export async function prunePlannedStops(
  database: EnqueueTx = db,
): Promise<void> {
  // Typed delete; only the reads of graphile's own tables are raw SQL.
  await database.delete(_jobPlannedStops).where(
    sql`NOT EXISTS (SELECT 1 FROM graphile_worker._private_jobs j
                       WHERE j.locked_by = ${_jobPlannedStops.poolId})
          AND NOT EXISTS (SELECT 1 FROM graphile_worker._private_job_queues q
                           WHERE q.locked_by = ${_jobPlannedStops.poolId})`,
  );
}
