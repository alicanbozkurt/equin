/**
 * A planned stop is not a crash (`planned-stop.ts`): a row or serial lane left
 * locked by a pool that stamped its planned stop is released WITHOUT a report,
 * while the same row left by an unstamped pool — a worker that really died — is
 * still reported. The stamp goes once nothing its pool locked is still locked.
 *
 * Against a throwaway database with the queue schema and the app's migrations;
 * graphile's fetch is reproduced as the UPDATE it issues (no worker runs here),
 * as in `run-identity.test.ts`. No advisory lock is taken, so every locked row
 * reads as abandoned once past the acquisition grace (backdated below).
 *
 * Run: `./equin test plugins/infra/plugins/jobs`
 * (requires the running embedded cluster — `./equin build` first).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { type TestDb } from "@plugins/database/plugins/db-test-fixture/server/testing";
import { executeRows } from "@plugins/database/plugins/sql-rows/core";
import { createMigratedTestDb } from "@plugins/database/plugins/db-test-fixture/plugins/migrated/server/testing";
import { installQueueSchema } from "../../server/internal/queue-schema";
import { defineJob } from "../../server/internal/registry";
import { _jobPlannedStops } from "../../server/internal/tables";
import { stampPlannedStop } from "./planned-stop";
import { sweepOnce } from "./stuck-lock-sweeper";

const PLANNED_POOL = "pool-planned-stop-test-planned";
const CRASHED_POOL = "pool-planned-stop-test-crashed";

function neverRun(): never {
  throw new Error(
    "[jobs] planned-stop-test job was dispatched; this suite starts no worker",
  );
}

describe("planned stop vs a worker that died", () => {
  let t: TestDb;

  const PLANNED = "jobs.planned-stop-test.planned";
  const CRASHED = "jobs.planned-stop-test.crashed";
  const jobFor = (name: string) =>
    defineJob({
      name,
      description: "Test job.",
      hold: "instant",
      input: z.object({}),
      event: z.never(),
      dedup: "none",
      run: neverRun,
    });
  const plannedJob = jobFor(PLANNED);
  const crashedJob = jobFor(CRASHED);

  beforeAll(async () => {
    t = await createMigratedTestDb({ prefix: "planned_stop_test" });
    await installQueueSchema(t.connectionString);
    for (const job of [plannedJob, crashedJob]) await job.register();
  });

  afterAll(async () => {
    await t.drop();
  });

  /** graphile's fetch by `pool`, five minutes ago: well past the acquisition grace. */
  async function fetchRowAsOf(id: string, pool: string): Promise<void> {
    await t.db.execute(sql`
      UPDATE graphile_worker._private_jobs
         SET locked_at = now() - interval '5 minutes',
             locked_by = ${pool},
             attempts = attempts + 1
       WHERE id = ${id}::bigint
    `);
  }

  /** A serial lane graphile locked for `pool`, five minutes ago. */
  async function lockLane(name: string, pool: string): Promise<void> {
    await t.db.execute(sql`
      INSERT INTO graphile_worker._private_job_queues (queue_name, locked_at, locked_by)
      VALUES (${name}, now() - interval '5 minutes', ${pool})
    `);
  }

  async function lockedIds(): Promise<string[]> {
    const rows = await executeRows(t.db, {
      label: "planned-stop-test: locked",
      row: z.object({ id: z.string() }),
      query: sql`
        SELECT id::text AS id FROM graphile_worker._private_jobs
         WHERE locked_at IS NOT NULL
        UNION ALL
        SELECT queue_name AS id FROM graphile_worker._private_job_queues
         WHERE locked_at IS NOT NULL
      `,
    });
    return rows.map((r) => r.id);
  }

  test("a stamped pool's rows and lane are released quietly; an unstamped one's are reported", async () => {
    const { jobId: plannedRow } = await t.db.transaction((tx) =>
      plannedJob.enqueue({}, { tx }),
    );
    const { jobId: crashedRow } = await t.db.transaction((tx) =>
      crashedJob.enqueue({}, { tx }),
    );
    await fetchRowAsOf(plannedRow, PLANNED_POOL);
    await fetchRowAsOf(crashedRow, CRASHED_POOL);
    await lockLane("planned-stop-test:planned-lane", PLANNED_POOL);
    await lockLane("planned-stop-test:crashed-lane", CRASHED_POOL);

    await stampPlannedStop([PLANNED_POOL], t.db);
    const outcome = await sweepOnce(t.db);

    expect(outcome.planned.sort()).toEqual(
      [PLANNED, "queue:planned-stop-test:planned-lane"].sort(),
    );
    expect(outcome.reported.sort()).toEqual(
      [CRASHED, "queue:planned-stop-test:crashed-lane"].sort(),
    );
    // Both arms release: only the report differs.
    expect(await lockedIds()).toEqual([]);
    // Nothing is locked by the stamped pool any more: its stamp is gone.
    expect(await t.db.select().from(_jobPlannedStops)).toEqual([]);
  });

  test("a stamp stays while its pool still locks a row", async () => {
    const { jobId } = await t.db.transaction((tx) =>
      plannedJob.enqueue({}, { tx }),
    );
    // Locked just now: inside the acquisition grace, so not swept yet.
    await t.db.execute(sql`
      UPDATE graphile_worker._private_jobs
         SET locked_at = now(), locked_by = ${PLANNED_POOL},
             attempts = attempts + 1
       WHERE id = ${jobId}::bigint
    `);
    await stampPlannedStop([PLANNED_POOL], t.db);
    const outcome = await sweepOnce(t.db);

    expect(outcome).toEqual({ reported: [], planned: [] });
    const stamps = await t.db.select().from(_jobPlannedStops);
    expect(stamps.map((s) => s.poolId)).toEqual([PLANNED_POOL]);
  });
});
