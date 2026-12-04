/**
 * `readOpenRunOn` + `restoreOpenRunOn` — what `carryRunAcross` does around a
 * re-fork of the database the open row lives in — on a real Postgres seeded
 * with the real migration chain. The "replacement" here is a delete of every
 * row: what a re-fork leaves of this namespace's rows.
 *
 * Run: `./equin test plugins/build/plugins/run-ledger`
 * (requires the running embedded cluster — `./equin build` first).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { type TestDb } from "@plugins/database/plugins/db-test-fixture/server/testing";
import { createMigratedTestDb } from "@plugins/database/plugins/db-test-fixture/plugins/migrated/server/testing";
import {
  asNamespace,
  MAIN_COMPOSITION_ID,
} from "@plugins/infra/plugins/namespace/core";
import {
  closeRunOn,
  insertRunOn,
  readOpenRunOn,
  restoreOpenRunOn,
} from "../../shared/recorder";
import { buildRunIdKind } from "../../core/internal/id-kind";

const NS = asNamespace("ledger-carry-test");

let t: TestDb;

beforeAll(async () => {
  t = await createMigratedTestDb({ prefix: "build_runs_carry_test" });
});

afterAll(async () => {
  await t.drop();
});

describe("carrying an open run across a replaced database", () => {
  test("the open row comes back with its own id, columns and start", async () => {
    const id = buildRunIdKind.mint();
    expect(
      await insertRunOn(t.db, NS, {
        id,
        targets: [MAIN_COMPOSITION_ID],
        trigger: "manual",
        commitHash: "abc",
        pid: process.pid,
      }),
    ).toBe("claimed");
    const carried = await readOpenRunOn(t.db, id);
    expect(carried).not.toBeNull();
    await t.db.execute(sql`delete from "build_runs"`);
    await restoreOpenRunOn(t.db, NS, carried!);
    expect(await readOpenRunOn(t.db, id)).toEqual(carried);
    // Still the namespace's in-flight slot: a second claim loses to it while
    // its pid (this process) lives.
    expect(
      await insertRunOn(t.db, NS, {
        id: buildRunIdKind.mint(),
        targets: [MAIN_COMPOSITION_ID],
        trigger: "manual",
        commitHash: "def",
        pid: process.pid,
      }),
    ).toBe("lost");
    await closeRunOn(t.db, id, 0);
  });

  test("a closed or unknown run carries nothing", async () => {
    const id = buildRunIdKind.mint();
    await insertRunOn(t.db, NS, {
      id,
      targets: [MAIN_COMPOSITION_ID],
      trigger: "auto",
      commitHash: null,
      pid: process.pid,
    });
    await closeRunOn(t.db, id, 0);
    expect(await readOpenRunOn(t.db, id)).toBeNull();
    expect(await readOpenRunOn(t.db, buildRunIdKind.mint())).toBeNull();
  });
});
