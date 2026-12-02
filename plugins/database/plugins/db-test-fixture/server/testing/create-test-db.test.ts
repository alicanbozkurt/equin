/**
 * The pool's contract, on the running cluster: a leased member always starts
 * from its baseline, whatever the previous lease left — rows, schema, temp
 * state, database settings — and a lease that only wrote rows is reset
 * without touching the schema (no file created or removed).
 */
import { describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import { executeRows } from "@plugins/database/plugins/sql-rows/core";
import { parseTestPoolDbName } from "../../core/internal/pool-name";
import {
  createTestDb,
  extendBaseline,
  type TestDbBaseline,
} from "./create-test-db";

// Unique per run, so no other suite's member holds this baseline.
const KEY = `pool-test:${process.pid}:${Date.now()}`;
const BASELINE: TestDbBaseline = {
  key: KEY,
  async build({ db }) {
    await db.execute(sql`CREATE TABLE ledger (id int PRIMARY KEY)`);
    await db.execute(sql`INSERT INTO ledger VALUES (1), (2)`);
    await db.execute(
      sql`CREATE TABLE items (id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, parent int REFERENCES items(id), note text)`,
    );
  },
  keptTables: ["ledger"],
};

const ids = async (db: NodePgDatabase, table: string): Promise<number[]> =>
  (
    await executeRows(db, {
      query: sql.raw(`SELECT id FROM ${table} ORDER BY id`),
      row: z.object({ id: z.number() }),
    })
  ).map((r) => r.id);

const relfilenodes = async (db: NodePgDatabase): Promise<string> =>
  (
    await executeRows(db, {
      query: sql`SELECT string_agg(relname || ':' || relfilenode, ',' ORDER BY relname) AS v
               FROM pg_class WHERE relnamespace = 'public'::regnamespace`,
      row: z.object({ v: z.string() }),
    })
  )[0]!.v;

const relations = async (db: NodePgDatabase): Promise<string[]> =>
  (
    await executeRows(db, {
      query: sql`SELECT relname::text AS n FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
               WHERE s.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
                 AND s.nspname !~ '^pg_(toast_)?temp_' ORDER BY 1`,
      row: z.object({ n: z.string() }),
    })
  ).map((r) => r.n);

describe("createTestDb's pool", () => {
  test("a lease that only wrote rows is reset to the baseline in place", async () => {
    const a = await createTestDb({ prefix: "pool_test", baseline: BASELINE });
    expect(parseTestPoolDbName(a.name)).not.toBeNull();
    await a.db.execute(sql`INSERT INTO items (note) VALUES ('x'), ('y')`);
    await a.db.execute(
      sql`INSERT INTO items (parent, note) VALUES (1, 'child')`,
    );
    await a.db.execute(sql`INSERT INTO ledger VALUES (3)`);
    await a.db.execute(sql`DELETE FROM ledger WHERE id = 3`);
    const files = await relfilenodes(a.db);
    await a.drop();

    const b = await createTestDb({ prefix: "pool_test", baseline: BASELINE });
    try {
      expect(b.name).toBe(a.name);
      expect(await ids(b.db, "items")).toEqual([]);
      expect(await ids(b.db, "ledger")).toEqual([1, 2]);
      // The same files: nothing was dropped and rebuilt.
      expect(await relfilenodes(b.db)).toBe(files);
      // Identity restarts as on a fresh table.
      await b.db.execute(sql`INSERT INTO items (note) VALUES ('again')`);
      expect(await ids(b.db, "items")).toEqual([1]);
    } finally {
      await b.drop();
    }
  });

  test("a lease that changed the schema or kept rows is rebuilt from template", async () => {
    const a = await createTestDb({
      prefix: "pool_test",
      baseline: BASELINE,
      changesSchema: "the reset of a changed schema is what this tests",
    });
    await a.db.execute(sql`CREATE SCHEMA extra`);
    await a.db.execute(sql`CREATE TABLE extra.t (x int)`);
    await a.db.execute(sql`ALTER TABLE items ADD COLUMN more int`);
    await a.db.execute(sql`INSERT INTO ledger VALUES (9)`);
    await a.db.execute(
      sql.raw(`ALTER DATABASE "${a.name}" SET work_mem = '7MB'`),
    );
    await a.drop();

    const b = await createTestDb({ prefix: "pool_test", baseline: BASELINE });
    try {
      expect(b.name).toBe(a.name);
      expect(await relations(b.db)).toEqual([
        "items",
        "items_id_seq",
        "items_pkey",
        "ledger",
        "ledger_pkey",
      ]);
      expect(await ids(b.db, "ledger")).toEqual([1, 2]);
      const cols = await executeRows(b.db, {
        query: sql`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'items'`,
        row: z.object({ n: z.number() }),
      });
      expect(cols[0]!.n).toBe(3);
      const mem = await executeRows(b.db, {
        query: sql`SELECT current_setting('work_mem') AS v`,
        row: z.object({ v: z.string() }),
      });
      expect(mem[0]!.v).not.toBe("7MB");
    } finally {
      await b.drop();
    }
  });

  test("no baseline: whatever the last lease created is gone", async () => {
    const a = await createTestDb({ prefix: "pool_test" });
    await a.db.execute(sql`CREATE TABLE leftover (x int)`);
    await a.db.execute(
      sql`CREATE FUNCTION f() RETURNS int LANGUAGE sql AS 'SELECT 1'`,
    );
    await a.drop();
    const b = await createTestDb({ prefix: "pool_test" });
    try {
      expect(await relations(b.db)).toEqual([]);
    } finally {
      await b.drop();
    }
  });

  test("a baseline build that dies leaves no member claiming that baseline", async () => {
    // Its own key, so the member is ours alone for the three leases.
    const key = `${KEY}:dies`;
    const good: TestDbBaseline = { ...BASELINE, key };
    const a = await createTestDb({
      prefix: "pool_test",
      baseline: good,
      changesSchema: "makes the next lease rebuild",
    });
    // A schema change, so the next lease resets the member and builds again.
    await a.db.execute(sql`CREATE TABLE stray (x int)`);
    await a.drop();

    const dying: TestDbBaseline = {
      ...good,
      async build() {
        throw new Error("baseline build failed");
      },
    };
    // Awaited, so the member's lease is given back before the next one.
    const died = await createTestDb({
      prefix: "pool_test",
      baseline: dying,
    }).then(
      () => null,
      (err: unknown) => err,
    );
    expect(died).toBeInstanceOf(Error);
    expect((died as Error).message).toMatch(/baseline build failed/);

    // Before 2026-12-02 this lease matched the old record on the emptied
    // member and died reading its kept table (task-1796169730-4y3ob6).
    const c = await createTestDb({ prefix: "pool_test", baseline: good });
    try {
      expect(await ids(c.db, "ledger")).toEqual([1, 2]);
    } finally {
      await c.drop();
    }
  });

  test("a lease that dropped a kept table is rebuilt, not failed", async () => {
    const a = await createTestDb({
      prefix: "pool_test",
      baseline: BASELINE,
      changesSchema: "a dropped kept table is what this tests",
    });
    await a.db.execute(sql`DROP TABLE ledger`);
    await a.drop();
    const b = await createTestDb({ prefix: "pool_test", baseline: BASELINE });
    try {
      expect(await ids(b.db, "ledger")).toEqual([1, 2]);
    } finally {
      await b.drop();
    }
  });

  test("a suite that changes its baseline's schema unannounced fails at drop", async () => {
    const a = await createTestDb({ prefix: "pool_test", baseline: BASELINE });
    await a.db.execute(sql`CREATE VIEW items_v AS SELECT * FROM items`);
    const err = await a.drop().then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(
      /changed the schema of its baseline/,
    );
    // The lease was given back all the same, and the next one starts clean.
    const b = await createTestDb({ prefix: "pool_test", baseline: BASELINE });
    try {
      expect(await relations(b.db)).not.toContain("items_v");
    } finally {
      await b.drop();
    }
  });

  test("a layer is part of the baseline: its member is reused in place", async () => {
    let builds = 0;
    const layered = await extendBaseline(BASELINE, {
      id: "pool-test.view",
      digest: "v1",
      code: { none: "runs only the view DDL below" },
      async build({ db, connectionString }) {
        builds++;
        expect(connectionString).toContain("__testpool");
        await db.execute(sql`CREATE VIEW items_v AS SELECT * FROM items`);
      },
    });
    expect(layered.key).toBe(`${KEY}+pool-test.view@v1`);
    const a = await createTestDb({ prefix: "pool_test", baseline: layered });
    await a.db.execute(sql`INSERT INTO items (note) VALUES ('x')`);
    const files = await relfilenodes(a.db);
    await a.drop();
    const b = await createTestDb({ prefix: "pool_test", baseline: layered });
    try {
      expect(b.name).toBe(a.name);
      expect(builds).toBe(1);
      expect(await relfilenodes(b.db)).toBe(files);
      expect(await ids(b.db, "items_v")).toEqual([]);
    } finally {
      await b.drop();
    }
  });

  test("two leases at once get two members", async () => {
    const [a, b] = await Promise.all([
      createTestDb({ prefix: "pool_test" }),
      createTestDb({ prefix: "pool_test" }),
    ]);
    try {
      expect(a.name).not.toBe(b.name);
    } finally {
      await Promise.all([a.drop(), b.drop()]);
    }
  });
});
