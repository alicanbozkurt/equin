import { z } from "zod";
import { createDbClient } from "@plugins/database/plugins/connection/server";
import { queryOne } from "@plugins/database/plugins/sql-rows/core";
import {
  buildConnectionString,
  clusterConnection,
  loadDatabaseConfig,
} from "@plugins/database/core";
import type { DatabaseCluster } from "@plugins/database/plugins/embedded/core";
import { TEST_POOL_LEASE_CLASS } from "../../core/internal/pool-name";

/** A held test-pool member lease: the member is this session's until `release()`. */
export interface TestPoolLease {
  readonly cluster: DatabaseCluster;
  readonly name: string;
  /** Ends the session, which releases the lock: no explicit unlock to forget. */
  release(): Promise<void>;
}

/**
 * Try to lease pool member `name` of `cluster`'s pool (each cluster has its
 * own): a session-held advisory lock on that cluster's `postgres` (direct,
 * never pgbouncer), keyed by the member's name. `null` when another
 * session holds it. A process that dies releases it with its connection.
 */
export async function tryLeaseTestPoolDb(
  cluster: DatabaseCluster,
  name: string,
): Promise<TestPoolLease | null> {
  const session = createDbClient({
    name: "test-db-lease",
    connectionString: buildConnectionString(
      clusterConnection(await loadDatabaseConfig(), cluster),
      "postgres",
    ),
  });
  await session.connect();
  try {
    const { ok } = await queryOne(session, {
      sql: "SELECT pg_try_advisory_lock($1, hashtext($2)) AS ok",
      params: [TEST_POOL_LEASE_CLASS, name],
      row: z.object({ ok: z.boolean() }),
    });
    if (!ok) {
      await session.end();
      return null;
    }
  } catch (err) {
    await session.end();
    throw err;
  }
  return { cluster, name, release: () => session.end() };
}
