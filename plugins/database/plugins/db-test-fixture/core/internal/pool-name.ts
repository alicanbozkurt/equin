import { z } from "zod";

/**
 * The test-database pool's names and the record each member carries, as ONE
 * module that both writes and reads them (the fixture, the sweep, the backup's
 * classifier).
 *
 * WHY A POOL. A suite used to `CREATE DATABASE` a throwaway and `DROP DATABASE`
 * it in `afterAll`. Postgres forces an immediate checkpoint on every DROP
 * DATABASE (it must flush the dropped database's pending fsync requests), so
 * while tests ran the cluster checkpointed every ~3 s: 194 requested
 * checkpoints in 11 min on Nov 30, ~314 MB/min of WAL, mostly full-page
 * images. And each throwaway is ~1,500 files created and deleted under
 * `data-pg18/base/<oid>` (207 copied from template1, ~1,330 more for the
 * migrated schema), which was 87 % of all file events on the machine while
 * fseventsd was saturated. A pooled member is never dropped: the next lease
 * resets it in place, and when the suite left the baseline's schema alone the
 * reset only deletes rows — no file created, none removed.
 */

/** What makes a database a test-pool member: every name minted here ends with it. */
export const TEST_POOL_SUFFIX = "__testpool";

/** `test_<n>__testpool` — `n` is the member's index, the smallest free one when the pool grows. */
export function testPoolDbName(index: number): string {
  if (!Number.isInteger(index) || index < 0) {
    throw new Error(`Invalid test-pool index ${index}`);
  }
  return `test_${index}${TEST_POOL_SUFFIX}`;
}

/**
 * The member's index, or `null` for a database that is not a pool member (every
 * real namespace). A name carrying the suffix that does not parse is a torn mint
 * or a lookalike: thrown, never skipped.
 */
export function parseTestPoolDbName(name: string): number | null {
  if (!name.endsWith(TEST_POOL_SUFFIX)) return null;
  const m = /^test_(\d+)$/.exec(name.slice(0, -TEST_POOL_SUFFIX.length));
  if (!m) {
    throw new Error(
      `Database "${name}" carries the ${TEST_POOL_SUFFIX} suffix but does not ` +
        `match test_<n>${TEST_POOL_SUFFIX}; nothing else mints that suffix.`,
    );
  }
  return parseInt(m[1]!, 10);
}

/**
 * How long a member may sit unleased before the sweep drops it. Generous: an
 * idle member costs ~20 MB of disk, and dropping one costs a forced checkpoint,
 * which is what the pool exists to avoid. Past it, the member was built for a
 * migration set nobody runs any more, or the pool grew for a burst that ended.
 */
export const TEST_POOL_IDLE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * What a member is, stored as its database comment (`COMMENT ON DATABASE`,
 * shared catalog `pg_shdescription`): outside the member's own catalogs, so a
 * suite introspecting its schema never sees it.
 */
export const testPoolRecordSchema = z.object({
  v: z.literal(1),
  /** The baseline it holds (`TestDbBaseline.key`), `null` while it holds none (template1's state). */
  key: z.string().nullable(),
  /** Its catalog and kept-rows fingerprint right after the baseline was built. */
  fingerprint: z.string(),
  /** Sequences the baseline left called, `[last_value, is_called]` by qualified name. */
  sequences: z.record(z.string(), z.tuple([z.string(), z.boolean()])),
  /** Epoch ms of the last lease — the sweep's idle clock. */
  leasedAt: z.number(),
  /** Who leased it last: the suite's prefix and pid, for a person reading `\l+`. */
  leasedBy: z.string(),
});
export type TestPoolRecord = z.infer<typeof testPoolRecordSchema>;

/**
 * The member's record, `null` for a member that has none yet (created, never
 * built). A comment that is not a record throws: only this module writes it.
 */
export function parseTestPoolRecord(
  comment: string | null,
): TestPoolRecord | null {
  if (comment === null) return null;
  return testPoolRecordSchema.parse(JSON.parse(comment));
}

/**
 * The advisory-lock class of a member's lease (the two-int4 form, keyed by
 * `hashtext(<member name>)`, on the `postgres` database). A lease is held by
 * the leasing process's own session, so a killed run releases it with its
 * connection and the member is free again (the next lease resets it).
 */
export const TEST_POOL_LEASE_CLASS = 1953719668;
