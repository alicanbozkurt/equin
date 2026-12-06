import { db } from "@plugins/database/server";
import { createCoalescer } from "@plugins/packages/plugins/coalesce/core";
import { runInBackgroundLane } from "@plugins/infra/plugins/runtime-profiler/core";
import {
  getProfilingData,
  whenReplaySettled,
} from "@plugins/framework/plugins/server-core/core";
import {
  asPerfMs,
  perfToEpoch,
} from "@plugins/primitives/plugins/perfs/plugins/page-clock/core";
import { serverPinCommit } from "@plugins/build/plugins/server-build-id/server";
import {
  onHeldFinding,
  type HeldFinding,
} from "@plugins/debug/plugins/slow-ops/server";
import { isRestartCost } from "./fold";
import { writeHeld } from "./store";
import { _restartCostRestarts } from "./tables";

// This backend's half: every server finding held as evidence of its restart's
// replay (slow-ops' `onHeldFinding`) is summed per op into its restart's
// rows, so the daily ranking (./daily-job.ts) sees what restarts cost after
// they stopped filing reports of their own (D26 step 3 → D29).

/** This backend process: one restart. */
const BOOT = crypto.randomUUID();

/**
 * Held findings come in bursts (a congested gate held 2,030 waits across one
 * day's restarts, 2026-12-03): folded into one upsert per pass, however many
 * land while a pass runs. The pass is a `bg` op, so a slow one of its own is
 * never held (background work always files) and cannot feed this table.
 */
const writer = createCoalescer<HeldFinding>({
  name: "restart-cost:held",
  run: (held) => runInBackgroundLane(() => writeHeld(db, BOOT, held)),
});

/**
 * Hold on to this restart's findings from now on. Before ready, so no finding
 * of the replay is missed: an `onReady` hook can run seconds into it, behind
 * the others. Returns the unsubscribe.
 */
export function recordHeldFindings(): () => void {
  return onHeldFinding((h) => {
    if (isRestartCost(h)) writer.trigger([h]);
  });
}

/**
 * Record this restart once its replay settled, replayed or not: the day's
 * count of restarts each op's share is read against. Ready by now (an onReady
 * hook runs after it); not awaited — the replay settles up to ~33 s later.
 */
export function recordRestart(): void {
  // `timeToReadyMs` is on the process-start axis.
  const toReady = getProfilingData().timeToReadyMs;
  if (toReady === null)
    throw new Error("restart-cost: recordRestart ran before ready");
  const readyAt = new Date(perfToEpoch(asPerfMs(toReady)));
  void runInBackgroundLane(async () => {
    const settled = await whenReplaySettled();
    await db
      .insert(_restartCostRestarts)
      .values({
        boot: BOOT,
        readyAt,
        commit: serverPinCommit(),
        replayed: settled.kind !== "no-replay",
      })
      .onConflictDoNothing();
  });
}
