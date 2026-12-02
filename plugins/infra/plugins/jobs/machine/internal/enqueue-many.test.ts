/**
 * Real-DB suite for `enqueueMany` on graphile (`insertJobRows`): **one
 * event's fan-out is one queue write** — every keyed row of the batch lands
 * in ONE `add_jobs` call (one `jobs:insert` notification, so one queue wake
 * and one nudge per runner), each row exactly what its own `enqueue` would
 * have written: a settled key's due time is `settledRunAt` over the pending
 * row it collapses onto, a plain key keeps its `runAt`, and a key the batch
 * names twice or an unkeyed row still lands (one at a time).
 *
 * Run: `./equin test plugins/infra/plugins/jobs`
 * (requires the running embedded cluster — `./equin build` first).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client, type Notification } from "pg";
import { z } from "zod";
import {
  createTestDb,
  type TestDb,
} from "@plugins/database/plugins/db-test-fixture/server/testing";
import { installQueueSchema } from "../../server/internal/queue-schema";
import {
  defineJob,
  enqueueMany,
  UNSAFE_getRegisteredJob,
} from "../../server/internal/registry";

let t: TestDb;
let listener: Client;
const notifications: Notification[] = [];

beforeAll(async () => {
  t = await createTestDb({ prefix: "enqueue_many_test" });
  await installQueueSchema(t.connectionString);
  listener = new Client({ connectionString: t.connectionString });
  await listener.connect();
  listener.on("notification", (n) => notifications.push(n));
  await listener.query('LISTEN "jobs:insert"');
});

afterAll(async () => {
  await listener.end();
  await t.drop();
});

const run = () => {
  throw new Error(
    "[jobs] enqueue-many-test job was dispatched; this suite starts no worker",
  );
};

const QUIET_MS = 5_000;
const MAX_WAIT_MS = 60_000;

const settled = defineJob({
  name: "jobs.enqueue-many-test.settled",
  description: "Test job.",
  hold: "instant",
  input: z.object({ key: z.string() }),
  event: z.never(),
  dedup: {
    key: (input) => input.key,
    settle: { quietMs: QUIET_MS, maxWaitMs: MAX_WAIT_MS },
  },
  run,
});
const keyed = defineJob({
  name: "jobs.enqueue-many-test.keyed",
  description: "Test job.",
  hold: "seconds",
  input: z.object({ key: z.string() }),
  event: z.never(),
  dedup: { key: (input) => input.key },
  run,
});
const unkeyed = defineJob({
  name: "jobs.enqueue-many-test.unkeyed",
  description: "Test job.",
  hold: "instant",
  input: z.object({ n: z.number() }),
  event: z.never(),
  dedup: "none",
  run,
});
// Registered as a plugin would: `enqueue` refuses a job no plugin registered.
await settled.register();
await keyed.register();
await unkeyed.register();

const registered = (name: string) => {
  const job = UNSAFE_getRegisteredJob(name);
  if (!job) throw new Error(`${name} is not registered`);
  return job;
};

interface Row {
  id: string;
  key: string | null;
  run_at: Date;
  created_at: Date;
  payload: {
    jobName: string;
    workflowRunId?: string;
    input: unknown;
    event?: unknown;
  };
  identifier: string;
}

async function rowOf(jobId: string): Promise<Row> {
  const { rows } = await listener.query<Row>(
    `SELECT j.id::text AS id, j.key, j.run_at, j.created_at, j.payload,
            t.identifier
       FROM graphile_worker._private_jobs j
       JOIN graphile_worker._private_tasks t ON t.id = j.task_id
      WHERE j.id = $1::bigint`,
    [jobId],
  );
  const row = rows[0];
  if (!row) throw new Error(`no job row ${jobId}`);
  return row;
}

/** Notifications land asynchronously: wait until the count stops moving. */
async function settledNotificationCount(): Promise<number> {
  let last = -1;
  while (last !== notifications.length) {
    last = notifications.length;
    await new Promise((r) => setTimeout(r, 100));
  }
  return last;
}

describe("enqueueMany", () => {
  test("lands every keyed row in one add_jobs, each as its own enqueue would", async () => {
    // A pending settled row, queued 58 s ago: the batch collapses onto it and
    // its due time is capped at its creation + maxWait (2 s from now, before
    // the quiet window's 5 s).
    const { jobId: pendingId } = await settled.enqueue(
      { key: "old" },
      { tx: t.db },
    );
    await listener.query(
      `UPDATE graphile_worker._private_jobs
          SET created_at = now() - interval '58 seconds'
        WHERE id = $1::bigint`,
      [pendingId],
    );
    const pending = await rowOf(pendingId);

    const runAt = new Date(Date.now() + 3_600_000);
    const before = await settledNotificationCount();
    const startedAt = Date.now();
    const ids = await enqueueMany(
      [
        { job: registered(settled.name), input: { key: "old" } },
        { job: registered(settled.name), input: { key: "fresh" } },
        {
          job: registered(keyed.name),
          input: { key: "k" },
          opts: { runAt, _event: { pageId: "p" } },
        },
      ],
      { tx: t.db },
    );
    const endedAt = Date.now();
    // ONE add_jobs: one notification for the three rows.
    expect((await settledNotificationCount()) - before).toBe(1);

    expect(ids).toHaveLength(3);
    const [old, fresh, plain] = await Promise.all(
      ids.map(({ jobId }) => rowOf(jobId)),
    );

    // Collapsed onto the pending row, due at its creation + maxWait (the
    // quiet window from now would be later).
    expect(old!.id).toBe(pendingId);
    expect(old!.run_at.getTime()).toBe(
      pending.created_at.getTime() + MAX_WAIT_MS,
    );

    // A fresh settled key starts a fresh window: now + quietMs.
    expect(fresh!.key).toBe(`${settled.name}:fresh`);
    expect(fresh!.run_at.getTime()).toBeGreaterThanOrEqual(
      startedAt + QUIET_MS - 5,
    );
    expect(fresh!.run_at.getTime()).toBeLessThanOrEqual(endedAt + QUIET_MS);

    // A plain key keeps its runAt, its hold class's task and its event.
    expect(plain!.key).toBe(`${keyed.name}:k`);
    expect(plain!.run_at.getTime()).toBe(runAt.getTime());
    expect(plain!.identifier).toBe(
      (await rowOf((await keyed.enqueue({ key: "probe" }, { tx: t.db })).jobId))
        .identifier,
    );
    expect(plain!.payload).toEqual({
      jobName: keyed.name,
      workflowRunId: `${keyed.name}:k`,
      input: { key: "k" },
      event: { pageId: "p" },
    });
  });

  test("a key named twice and an unkeyed row still land, one at a time", async () => {
    const ids = await enqueueMany(
      [
        { job: registered(keyed.name), input: { key: "twice" } },
        { job: registered(unkeyed.name), input: { n: 1 } },
        { job: registered(keyed.name), input: { key: "twice" } },
        { job: registered(keyed.name), input: { key: "once" } },
      ],
      { tx: t.db },
    );
    const rows = await Promise.all(ids.map(({ jobId }) => rowOf(jobId)));
    // The second enqueue of a pending key replaces the first's row.
    expect(rows[0]!.id).toBe(rows[2]!.id);
    expect(rows[0]!.key).toBe(`${keyed.name}:twice`);
    expect(rows[1]!.key).toBeNull();
    expect(rows[1]!.payload.input).toEqual({ n: 1 });
    expect(rows[3]!.key).toBe(`${keyed.name}:once`);
  });

  test("an empty batch writes nothing", async () => {
    const before = await settledNotificationCount();
    expect(await enqueueMany([], { tx: t.db })).toEqual([]);
    expect(await settledNotificationCount()).toBe(before);
  });
});
