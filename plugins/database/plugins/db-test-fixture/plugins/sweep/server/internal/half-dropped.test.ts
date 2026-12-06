import { afterAll, describe, expect, test } from "bun:test";
import {
  closeAdminPool,
  dropDatabase,
  ensureDatabase,
  getAdminPool,
  inspectDatabase,
} from "@plugins/database/plugins/admin/server";
import { databaseState } from "@plugins/database/plugins/admin/server/testing";
import { mintTestDbName } from "@plugins/database/plugins/db-test-fixture/core/testing";

// Against the real cluster: an interrupted `DROP DATABASE` leaves a catalog
// fact (`datconnlimit = -2`) that only Postgres can show. On 2026-12-02 one
// such test database, its files already removed, made `pg_database_size`
// answer NULL and killed every test-db sweep (report-1796188980-9eyvcc).
//
// The name is a minted `__testdb`, so a run killed mid-test leaves something
// the sweep reclaims. The files-removed half (`no-files`) is not reproduced:
// removing a database's directory under the shared cluster risks its
// checkpoints; it was observed on main's cluster instead.
describe("a half-dropped database", () => {
  const name = mintTestDbName("halfdrop_test", process.pid, Date.now());
  // A throwaway: the scratch cluster's (decision D46).
  const cluster = "scratch";

  afterAll(async () => {
    await dropDatabase({ cluster, unserved: name, reason: "a test database" });
    await closeAdminPool();
  });

  test("reads as half-dropped with its files, a drop finishes it, then it is absent", async () => {
    await ensureDatabase(cluster, name);
    const ready = await inspectDatabase(cluster, name);
    expect(ready.state).toBe("ready");
    expect("size" in ready && ready.size.kind).toBe("measured");

    // What `dropdb` writes first, before removing any file.
    await (
      await getAdminPool(cluster)
    ).query("UPDATE pg_database SET datconnlimit = -2 WHERE datname = $1", [
      name,
    ]);
    expect(await databaseState(cluster, name)).toBe("half-dropped");
    const half = await inspectDatabase(cluster, name);
    expect(half.state).toBe("half-dropped");
    expect("size" in half && half.size.kind).toBe("measured");

    await dropDatabase({ cluster, unserved: name, reason: "a test database" });
    expect(await databaseState(cluster, name)).toBe("absent");
    expect(await inspectDatabase(cluster, name)).toEqual({ state: "absent" });
    // CREATE and DROP DATABASE each wait on a checkpoint on a busy cluster.
  }, 120_000);
});
