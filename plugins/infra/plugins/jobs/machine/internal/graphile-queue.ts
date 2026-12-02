import type { PoolClient } from "pg";
import { is, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { PgTransaction } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db } from "@plugins/database/server";
import { connectionString } from "@plugins/database/plugins/admin/server";
import { executeRows, queryOne } from "@plugins/database/plugins/sql-rows/core";
import { settledRunAt } from "../../core";
import type {
  JobQueueImpl,
  JobRowOpts,
  QueuedJob,
} from "../../server/internal/queue";
import {
  installQueueSchema,
  withQueueSchemaAssert,
} from "../../server/internal/queue-schema";
import type {
  EnqueueTx,
  JobTaskPayload,
  PreparedJobRow,
} from "../../server/internal/registry";
import { _jobWaits } from "../../server/internal/tables";
import { graphileSpecFor } from "./graphile-routing";
import { dyingRunIds, unmarkRunDying } from "./dying-runs";
import { announceRunDead } from "../../server/internal/run-death";
import { graphileJobReads } from "./jobs-list";
import {
  ANY_QUEUE_CHANGE,
  emitQueueActivity,
  onQueueActivity,
} from "./slot-ledger";
import {
  startStuckLockSweeper,
  stopStuckLockSweeper,
} from "./stuck-lock-sweeper";
import {
  getWorkerUtils,
  installScheduledCronItems,
  refreshJobSchedules,
  startWorkers,
  stopWorkers,
} from "./worker";

/**
 * Insert one row for `job` — the ONE place a graphile row is inserted. With a
 * `tx`, on the caller's transaction (rollback drops the job with the caller's
 * writes); without, through graphile's own pool, committing independently of
 * any caller transaction.
 *
 * The two transports insert the SAME row, so both derive their graphile
 * COLUMNS from one spec — deriving them twice is how the shared-tx path would
 * quietly lose the queue name. What they do NOT share is their PRECONDITION.
 * The no-`tx` branch reaches `getWorkerUtils()`, whose `makeWorkerUtils`
 * installs the queue schema as a side effect, so it heals a database that has
 * none. The `tx` branch writes on the CALLER's own connection — it never
 * touches a graphile helper and has no business running 25 migrations inside
 * somebody else's open transaction — so it can only assert. It does, below,
 * and loudly: on a database whose backend has never booted, this path used to
 * surface as a bare `3F000` from inside `pg` that named nothing in this repo.
 * Installation belongs to whoever provisions or boots the database: `install()`
 * for a backend, `installQueueSchema()` for a throwaway test database.
 */
async function insertJobRow(
  job: QueuedJob,
  payload: JobTaskPayload,
  opts: JobRowOpts,
): Promise<{ jobId: string }> {
  const insertion = graphileSpecFor(job, {
    ...opts,
    runAt: opts.settle ? await settledRunAtFor(opts) : opts.runAt,
  });
  const addOnce = opts.tx
    ? addJobOnTx(opts.tx, insertion, payload)
    : async (): Promise<string | null> => {
        const utils = await getWorkerUtils();
        const added = await utils.addJob(
          insertion.task,
          payload,
          insertion.spec,
        );
        // Typed `string`, but the same all-NULL record as the tx path below
        // when the race hits: graphile's helper returns `add_job`'s row as is.
        return (added.id as string | null) ?? null;
      };
  for (let attempt = 1; attempt <= ADD_JOB_LOCK_RACE_RETRIES + 1; attempt++) {
    const id = await addOnce();
    if (id !== null) return { jobId: id };
  }
  throw new Error(
    `[jobs] graphile add_job for "${insertion.task}" (job key ${JSON.stringify(insertion.spec.jobKey ?? null)}) returned no row ${ADD_JOB_LOCK_RACE_RETRIES + 1} times in a row — a worker locked the keyed row between add_jobs' key-detach and its upsert on every try`,
  );
}

/**
 * The due time of a settled keyed row (`JobRowOpts.settle`). graphile's
 * `add_job` in its default `replace` mode moves a pending row's `run_at` to the
 * one given and keeps its `created_at`, so the debounce is just the right
 * `run_at` — and its ceiling reads when the row it will collapse onto (unlocked,
 * still within its attempts: what `add_jobs` upserts onto) was created. Read on
 * the caller's transaction when there is one. A row locked between this read
 * and the upsert releases its key, so the upsert inserts a fresh row with a
 * full quiet window — the right answer for a fresh row.
 */
async function settledRunAtFor(opts: JobRowOpts): Promise<Date> {
  const settle = opts.settle;
  const key = opts.jobKey;
  if (!settle || key == null) {
    throw new Error("[jobs] a settled row needs a settle window and a job key");
  }
  const pending = await pendingCreatedAt([key], opts.tx);
  return settledRunAt(settle, new Date(), pending.get(key) ?? null);
}

/**
 * When the pending row each of `keys` would collapse onto was created —
 * unlocked, still within its attempts: what `add_jobs` upserts onto — on `tx`
 * when given. A key with no such row is absent.
 */
async function pendingCreatedAt(
  keys: readonly string[],
  tx: EnqueueTx | undefined,
): Promise<Map<string, Date>> {
  const rows = await executeRows(tx ?? db, {
    label: "jobs.settlePending",
    row: z.object({ key: z.string(), created_at: z.coerce.date() }),
    query: sql`
      SELECT key, created_at
        FROM graphile_worker._private_jobs
       WHERE key IN (${sql.join(
         keys.map((k) => sql`${k}`),
         sql`, `,
       )})
         AND locked_at IS NULL
         AND attempts < max_attempts`,
  });
  return new Map(rows.map((r) => [r.key, r.created_at] as const));
}

/**
 * `JobQueueImpl.enqueueMany` on graphile: every keyed row whose key no other
 * row of the batch carries lands in ONE `add_jobs` call, its settled due
 * times derived from the same transaction's read — so one event's fan-out to
 * N keyed subscribers costs one notification, one queue wake and one fetch
 * nudge per runner, where N `add_job`s cost N of each (each `add_job`
 * notifies `jobs:insert`, which wakes every runner's workers and the queue
 * wake's due read). A key twice in one batch cannot be one `add_jobs` (its
 * `ON CONFLICT` cannot touch one row twice), and an unkeyed row has no key to
 * tell its returned row by, so those go one at a time, as does a keyed row
 * the lock race of {@link ADD_JOB_LOCK_RACE_RETRIES} left out — through
 * {@link insertJobRow}, which retries it.
 *
 * Inside an open transaction an emit's keyed targets go to the events outbox
 * (they never reach here as a batch); what batches is an emit outside one and
 * the outbox's own run.
 */
async function insertJobRows(
  rows: readonly PreparedJobRow[],
  tx: EnqueueTx | undefined,
): Promise<{ jobId: string }[]> {
  const ids: ({ jobId: string } | null)[] = rows.map(() => null);
  const keyUses = new Map<string, number>();
  for (const row of rows) {
    const key = row.opts.jobKey;
    if (key != null) keyUses.set(key, (keyUses.get(key) ?? 0) + 1);
  }
  const batched = rows
    .flatMap((row, index) =>
      row.opts.jobKey != null && keyUses.get(row.opts.jobKey) === 1
        ? [{ row, index, key: row.opts.jobKey }]
        : [],
    )
    // Key order, as the batch's locks are taken (see `addJobsLocked`).
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  if (batched.length >= 2) {
    const landed = await inOneTransaction(tx, (exec) =>
      addJobsLocked(exec, batched),
    );
    for (const { index, key } of batched) {
      const jobId = landed.get(key);
      if (jobId !== undefined) ids[index] = { jobId };
    }
  }
  for (const [index, row] of rows.entries()) {
    if (ids[index] === null) {
      ids[index] = await insertJobRow(row.job, row.payload, {
        ...row.opts,
        tx,
      });
    }
  }
  return ids as { jobId: string }[];
}

/**
 * One `add_jobs` over `batched` (unique keys, in key order; replace mode, as
 * `add_job`'s default): each landed row's id by its key. A key the lock race
 * left out is absent.
 *
 * One statement upserting several keys holds each key's row lock until it
 * ends, where an `add_job` held one — so two batches naming two keys in
 * opposite orders (two events, whose trigger orders differ) could deadlock.
 * Every batch therefore first takes a transaction-scoped advisory lock per
 * key, in key order (`COLLATE "C"`), before touching a row: two batches
 * sharing a key queue on its advisory lock instead of each holding one row
 * the other needs — for keys with a row and for keys whose row the upsert
 * is about to insert alike (an insert's order inside `add_jobs` is its
 * plan's, not the array's). A single-row `add_job` takes no advisory lock,
 * and needs none: it holds one key's row lock at a time, so it closes no
 * cycle. Then one read over the keys' rows (`FOR UPDATE`, so no worker
 * locks one before the upsert) gives each settled key its pending row's
 * creation — unlocked and within its attempts: what the upsert collapses
 * onto.
 */
async function addJobsLocked(
  tx: EnqueueTx,
  batched: readonly { row: PreparedJobRow; key: string }[],
): Promise<Map<string, string>> {
  // The keys as ONE json parameter (an array would be spread into a list).
  const keys = JSON.stringify(batched.map((b) => b.key));
  await withQueueSchemaAssert(() =>
    executeRows(tx, {
      label: "jobs.enqueueMany.lockKeys",
      row: z.object({ locked: z.literal("") }),
      // The two-int form: its keys live apart from the single-bigint keys
      // `withJobLock` holds per running job id (job-lock.ts), so a key's hash
      // can never make a batch wait out somebody's run.
      query: sql`
        SELECT pg_advisory_xact_lock(
                 hashtext('jobs.enqueue-many'), hashtext(k)
               )::text AS locked
          FROM json_array_elements_text(${keys}::json) AS k
         ORDER BY k COLLATE "C"`,
    }),
  );
  const existing = await executeRows(tx, {
    label: "jobs.enqueueMany.settlePending",
    row: z.object({
      key: z.string(),
      created_at: z.coerce.date(),
      pending: z.boolean(),
    }),
    query: sql`
      SELECT key, created_at,
             (locked_at IS NULL AND attempts < max_attempts) AS pending
        FROM graphile_worker._private_jobs
       WHERE key IN (SELECT json_array_elements_text(${keys}::json))
       ORDER BY key COLLATE "C"
         FOR UPDATE`,
  });
  const pending = new Map(
    existing.filter((r) => r.pending).map((r) => [r.key, r.created_at]),
  );
  const now = new Date();
  const specs = batched.map(({ row, key }) => {
    const settle = row.opts.settle;
    const insertion = graphileSpecFor(row.job, {
      ...row.opts,
      runAt: settle
        ? settledRunAt(settle, now, pending.get(key) ?? null)
        : row.opts.runAt,
    });
    // graphile's own `job_spec` composite, by column name.
    return {
      identifier: insertion.task,
      payload: row.payload,
      queue_name: insertion.spec.queueName ?? null,
      run_at: insertion.spec.runAt?.toISOString() ?? null,
      max_attempts: insertion.spec.maxAttempts ?? null,
      job_key: key,
      priority: insertion.spec.priority ?? null,
      flags: null,
    };
  });
  const landed = await executeRows(tx, {
    label: "jobs.enqueueMany.addJobs",
    row: z.object({ id: z.string(), key: z.string() }),
    query: sql`
      SELECT j.id::text AS id, j.key
        FROM graphile_worker.add_jobs(
          ARRAY(
            SELECT ROW(s.identifier, s.payload, s.queue_name, s.run_at,
                       s.max_attempts, s.job_key, s.priority,
                       s.flags)::graphile_worker.job_spec
              FROM json_populate_recordset(
                     NULL::graphile_worker.job_spec,
                     ${JSON.stringify(specs)}::json)
                   WITH ORDINALITY AS s(identifier, payload, queue_name,
                     run_at, max_attempts, job_key, priority, flags, n)
             ORDER BY s.n
          )
        ) j`,
  });
  return new Map(landed.map((r) => [r.key, r.id] as const));
}

/**
 * Run `fn` in one transaction, without taking an app-lane lease:
 *
 * - inside a caller's OPEN transaction, as a savepoint on it (its connection,
 *   its commit);
 * - with no handle, or the app's own `db`, on graphile's enqueue pool — where
 *   a single-row `add_job` without a transaction goes too. Not
 *   `db.transaction`: a background-origin one holds a background-lane lease,
 *   and an emit inside another background transaction of the same call chain
 *   would then be a nested lease (`NestedBackgroundTxLeaseError`, database
 *   CLAUDE.md), where the single-row path took none;
 * - on any other database handle (a test's own database), as its transaction.
 *
 * A transaction's statements are not timed by the runtime profiler (database
 * CLAUDE.md, "Runtime query profiling"), on any of the three.
 */
async function inOneTransaction<T>(
  tx: EnqueueTx | undefined,
  fn: (exec: EnqueueTx) => Promise<T>,
): Promise<T> {
  if (tx !== undefined && (is(tx, PgTransaction) || tx !== db)) {
    return tx.transaction((inner) => fn(inner));
  }
  const utils = await getWorkerUtils();
  return utils.withPgClient(async (pg) => {
    const client = pg as PoolClient;
    await client.query("BEGIN");
    try {
      const result = await fn(drizzle(client));
      await client.query("COMMIT");
      return result;
    } catch (err) {
      // A ROLLBACK that fails too (a dead connection) must not hide why.
      await client.query("ROLLBACK").catch((rollbackErr: unknown) => {
        throw new AggregateError(
          [err, rollbackErr],
          "[jobs] enqueueMany: the batch failed, and so did its ROLLBACK",
        );
      });
      throw err;
    }
  });
}

/**
 * How many times {@link insertJobRow} calls `add_job` again after it returned
 * no row. graphile's `add_jobs` (sql/000020.sql) first detaches the key of an
 * UNAVAILABLE row holding it (`key = null where is_available is not true`), then
 * upserts `ON CONFLICT (key) DO UPDATE … WHERE jobs.locked_at IS NULL`. A worker
 * locking the keyed row BETWEEN those two statements — or holding an
 * uncommitted lock the upsert waits on — leaves a row the detach saw available
 * and the upsert sees locked: the conflict updates nothing, `add_jobs` returns
 * zero rows, and `add_job` an all-NULL record. Nothing was written, so calling
 * again is the whole repair: the row is now visibly locked, the detach clears
 * its key, and the insert lands a fresh row. One more race needs a second
 * worker locking a second fresh row of the same key in the same instant; the
 * bound turns a pathological loop into a loud error naming the cause.
 */
const ADD_JOB_LOCK_RACE_RETRIES = 2;

/** One `add_job` call on the caller's transaction (see {@link insertJobRow}):
 *  the new or upserted row's id, or `null` for the lock race above. */
function addJobOnTx(
  tx: NonNullable<JobRowOpts["tx"]>,
  insertion: ReturnType<typeof graphileSpecFor>,
  payload: JobTaskPayload,
): () => Promise<string | null> {
  // Shared-tx path: write into graphile_worker.jobs on the caller's
  // transaction client by calling Graphile's documented public SQL
  // function. Rollback drops the row alongside the caller's writes.
  // The reach-in to `_.session.client` is the only facade-piercing in
  // the system; isolated here so a future drizzle bump has exactly
  // one line to fix.
  // biome-ignore lint/suspicious/noExplicitAny: drizzle's session.client is private in d.ts but stable at runtime.
  const client = (tx as any)._.session.client as PoolClient;
  return async () => {
    // `add_job` returns exactly one row, always — all-NULL when the lock race
    // of ADD_JOB_LOCK_RACE_RETRIES hits. `queryOne` states the one row, so a
    // zero-row result is a loud failure rather than an `undefined`.
    const row = await withQueueSchemaAssert(() =>
      queryOne(client, {
        // The returned `id` is `bigint`; `::text` is why this is a string.
        row: z.object({ id: z.string().nullable() }),
        sql: `SELECT (graphile_worker.add_job(
           identifier   := $1,
           payload      := $2::json,
           run_at       := $3,
           max_attempts := $4,
           job_key      := $5,
           queue_name   := $6,
           priority     := $7
         )).id::text AS id`,
        params: [
          // The hold class's task, from the same spec the `addJob` path uses —
          // never a constant. A row inserted here on the legacy task would be
          // fetchable only by the wide runner, silently forfeiting the
          // reservation for every job enqueued inside a transaction.
          insertion.task,
          JSON.stringify(payload),
          insertion.spec.runAt ?? null,
          insertion.spec.maxAttempts ?? null,
          insertion.spec.jobKey ?? null,
          // NULL ⇒ unnamed queue, which is what graphile's own default is and
          // what every non-`serial` job gets. `add_job` takes queue_name as a
          // named argument (sql/000016.sql:8), so passing NULL explicitly is
          // identical to omitting it.
          insertion.spec.queueName ?? null,
          // `priority` is likewise a named argument of `add_job`
          // (sql/000018.sql:4, `priority integer DEFAULT NULL`), coalesced to 0
          // when NULL. Always present here, since it is derived from the class.
          insertion.spec.priority ?? null,
        ],
      }),
    );
    return row.id;
  };
}

/** Delete the not-yet-started rows matching `match` (`locked_at IS NULL`, so an
 *  in-flight row is left to finish). graphile_worker is outside the change
 *  feed and a delete sends no notification, so the queue readers are told. */
async function cancelUnstarted(
  match: { key: string } | { keyPrefix: string },
): Promise<void> {
  if ("key" in match) {
    await db.execute(
      // sql-writes:hand-written — graphile's own tables (graphile_worker._private_*)
      sql`DELETE FROM graphile_worker._private_jobs WHERE key = ${match.key} AND locked_at IS NULL`,
    );
  } else {
    await db.execute(
      // sql-writes:hand-written — graphile's own tables (graphile_worker._private_*)
      sql`DELETE FROM graphile_worker._private_jobs WHERE key LIKE ${`${match.keyPrefix}%`} AND locked_at IS NULL`,
    );
  }
  emitQueueActivity(ANY_QUEUE_CHANGE);
}

/** `keysInFlight`: a keyed row still within its attempts, or locked (graphile
 *  counts the attempt at fetch, so a row running its last one is at
 *  `max_attempts`) — unless this process's dispatch has already declared its
 *  run dead and graphile has not yet written the failure (`dying-runs.ts`).
 *  A superseded row has had its key cleared, so never matches; a dead one is
 *  unlocked past its attempts. A locked row whose worker died stays in flight
 *  until the stuck-lock sweeper reclaims it — by its lock, not by a clock. Or
 *  a run suspended on a pending wait (`job_waits`, keyed by its run id = its
 *  queue key) whose waker row still holds ITS key by the same rule (or that
 *  has none: an unbounded wait, which only its event wakes) — a wait whose
 *  waker died will never be resolved, so its run is not coming. All in the
 *  SAME statement, so it is one snapshot: a run between its row and its wait
 *  is never seen with neither (`JobQueueImpl.keysInFlight`). */
function keysInFlight(keys: readonly string[]): Promise<ReadonlySet<string>> {
  return keysInFlightOn(db, keys, dyingRunIds());
}

/** {@link keysInFlight} on a given database (a test's throwaway one). */
export async function keysInFlightOn(
  exec: EnqueueTx,
  keys: readonly string[],
  /** Job ids of locked rows whose dispatch already declared the run dead. */
  dying: readonly string[] = [],
): Promise<ReadonlySet<string>> {
  if (keys.length === 0) return new Set();
  const wanted = sql.join(
    keys.map((k) => sql`${k}`),
    sql`, `,
  );
  const dyingIds = JSON.stringify(dying);
  // One spelling of "this row still holds its key", for the run's own row and
  // for a wait's waker row alike.
  const holdsKey = (alias: "j" | "r") => {
    const row = sql.raw(alias);
    return sql`(
         (${row}.locked_at IS NULL AND ${row}.attempts < ${row}.max_attempts)
      OR (${row}.locked_at IS NOT NULL
          AND ${row}.id::text NOT IN (SELECT jsonb_array_elements_text(${dyingIds}::jsonb)))
    )`;
  };
  const rows = await executeRows(exec, {
    label: "jobs.keysInFlight",
    row: z.object({ key: z.string() }),
    query: sql`
      SELECT j.key
        FROM graphile_worker._private_jobs j
       WHERE j.key IN (${wanted})
         AND ${holdsKey("j")}
      UNION
      SELECT w.workflow_run_id AS key
        FROM ${_jobWaits} w
       WHERE w.workflow_run_id IN (${wanted})
         AND w.status = 'pending'
         AND (
               w.waker_key IS NULL
            OR EXISTS (
                 SELECT 1
                   FROM graphile_worker._private_jobs r
                  WHERE r.key = w.waker_key
                    AND ${holdsKey("r")}
               )
             )
    `,
  });
  return new Set(rows.map((r) => r.key));
}

/**
 * The desktop's job queue: graphile-worker in this backend's own database —
 * the three-runner hold-class ladder, the advisory job lock, cron schedules,
 * the stuck-lock sweeper and the dead-job GC. See jobs/CLAUDE.md.
 */
export const graphileQueue: JobQueueImpl = {
  enqueue: insertJobRow,
  enqueueMany: insertJobRows,
  cancelUnstarted,
  keysInFlight,
  ...graphileJobReads(db),
  async retry(jobId) {
    // A run its dispatch declared dead is coming again.
    unmarkRunDying(jobId);
    const utils = await getWorkerUtils();
    await utils.rescheduleJobs([jobId], { attempts: 0, runAt: new Date() });
    // graphile_worker is outside the public-schema change-feed, and a
    // reschedule sends no `jobs:insert` → announce it (the `jobs` collection
    // and every other queue reader listen on this one signal).
    emitQueueActivity(ANY_QUEUE_CHANGE);
  },
  async cancel(jobId) {
    const utils = await getWorkerUtils();
    // graphile's `complete_jobs` deletes only an unlocked row, and returns
    // what it deleted: those runs are over.
    const removed = await utils.completeJobs([jobId]);
    // graphile_worker is outside the public-schema change-feed, and a delete
    // sends no notification → announce it.
    emitQueueActivity(ANY_QUEUE_CHANGE);
    for (const row of removed) {
      await announceRunDead(
        row.payload as JobTaskPayload,
        {
          cause: "cancelled",
          error: "its queue row was removed (Debug → Queue)",
        },
        String(row.id),
      );
    }
  },
  onActivity: onQueueActivity,
  // The queue schema is a property of the DATABASE, and this is where a
  // database that does not yet have one acquires it. Since the fork exclusion
  // keeps the migration watermark (jobs#machine), a worktree database arrives
  // already installed and this is one connect and one `SELECT`; what it still
  // covers is a database that never had the schema at all (main's very first
  // boot, a `createTestDb` throwaway) and a graphile version bump that adds
  // migrations.
  install: async (_owner) => installQueueSchema(await connectionString()),
  async start() {
    await startWorkers();
    startStuckLockSweeper();
    // The boot purge of the dead backlog is a warm-up
    // (`reconcileDeadJobsWarmup`): it runs once the restart replay settled.
  },
  schedule: installScheduledCronItems,
  refreshSchedules: refreshJobSchedules,
  async stop() {
    // Its sweep in flight reads the queue the workers' stop tears down.
    await stopStuckLockSweeper();
    await stopWorkers();
  },
};
