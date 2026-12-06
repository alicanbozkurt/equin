/**
 * A READING-ORDER text field against a real Postgres: a field declaring
 * `textOrder: "reading"` sorts a window as people read it — case and accents
 * set aside (`apple`, `École`, `Zebra`), not by code point (`Zebra` before
 * `apple`, `École` after `zoo`) — in both directions, a NULL last either way.
 * Its `$key` part is the reading-order key, so:
 *
 * - every in-memory comparison of row keys (`key-order`'s `compareRowKeys`,
 *   which compares by code point) agrees with the SQL order, and
 * - a cut at any row splits the order exactly at that row (`until` / `after`).
 *
 * Run: `./equin test plugins/network/plugins/live`
 * (requires the running embedded cluster).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { nullable } from "@plugins/fields/core";
import { intField } from "@plugins/fields/plugins/int/plugins/config/core";
import { textField } from "@plugins/fields/plugins/text/plugins/config/core";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { pgTable, text } from "drizzle-orm/pg-core";
import { Client } from "pg";
import {
  createTestDb,
  type TestDb,
} from "@plugins/database/plugins/db-test-fixture/server/testing";
import { readingKey } from "@plugins/network/plugins/live/plugins/filter/core";
import type { QueryDb } from "@plugins/network/plugins/live/plugins/query-resource/server";
import { compileWindowQuery } from "@plugins/network/plugins/live/plugins/query-resource/server/testing";
import { liveCollection, LIVE_ROW_KEY } from "../../core";
import { compareRowKeys } from "../../core/internal/key-order";
import { compileCollection } from "./serve-collection";

const items = pgTable("reading_items", {
  id: text("id").primaryKey(),
  title: text("title"),
  code: text("code").notNull(),
});

const collection = liveCollection("test.live.reading", {
  fields: {
    id: textField({ label: "Id" }),
    title: nullable(textField({ label: "Title", textOrder: "reading" })),
    code: textField({ label: "Code" }),
  },
  id: "id",
  sortable: ["title", "code"],
  default: { orderBy: [["code", "asc"]], limit: 10 },
  maxLimit: 30,
});

// Case and accents disagree with code point order; `Apple` / `apple` tie on
// the key (the id breaks it); one row has no title.
const ROWS = [
  ["a", "Zebra", "Zebra"],
  ["b", "apple", "apple"],
  ["c", "École", "École"],
  ["d", "zoo", "zoo"],
  ["e", null, "none"],
  ["f", "Apple", "Apple"],
  ["g", "ecole", "ecole"],
  ["h", "Banana", "Banana"],
] as const;

let t: TestDb;
let client: Client;
let db: QueryDb;

beforeAll(async () => {
  t = await createTestDb({ prefix: "live_reading" });
  // A TEMP table lives on one session, so every statement rides this client.
  client = new Client({ connectionString: t.connectionString });
  await client.connect();
  const pg = drizzle(client);
  await pg.execute(
    sql.raw(
      "CREATE TEMP TABLE reading_items (id text PRIMARY KEY, title text, code text NOT NULL)",
    ),
  );
  await pg.execute(
    sql.raw(
      `INSERT INTO reading_items (id, title, code) VALUES ${ROWS.map(
        ([id, title, code]) =>
          `('${id}', ${title === null ? "NULL" : `'${title}'`}, '${code}')`,
      ).join(", ")}`,
    ),
  );
  db = pg as unknown as QueryDb;
});

afterAll(async () => {
  await client.end();
  await t.drop();
});

function loaderOf() {
  const specs = compileCollection(collection, { from: items, db });
  return compileWindowQuery(collection.window, specs.window).serverOpts
    .loader as (params: unknown) => Promise<Record<string, unknown>[]>;
}

const codec = () => collection.window.window;

describe("a reading-order field orders a window as people read it", () => {
  test("ascending and descending, ties by id, a NULL last either way", async () => {
    const loader = loaderOf();
    const ids = async (field: "title" | "code", dir: "asc" | "desc") =>
      (
        await loader(codec().encode({ orderBy: [[field, dir]], limit: 30 }))
      ).map((r) => r.id);
    // apple / Apple (b < f by id), Banana, ecole / École (c < g), Zebra, zoo.
    expect(await ids("title", "asc")).toEqual([
      "b",
      "f",
      "h",
      "c",
      "g",
      "a",
      "d",
      "e",
    ]);
    expect(await ids("title", "desc")).toEqual([
      "d",
      "a",
      "c",
      "g",
      "h",
      "b",
      "f",
      "e",
    ]);
    // The same texts in a code-point field keep the database's order.
    expect(await ids("code", "asc")).toEqual([
      "f",
      "h",
      "a",
      "b",
      "g",
      "e",
      "d",
      "c",
    ]);
  });

  test("the row carries the text itself; its key is the reading key", async () => {
    const loader = loaderOf();
    const rows = await loader(
      codec().encode({ orderBy: [["title", "asc"]], limit: 30 }),
    );
    const ecole = rows.find((r) => r.id === "c")!;
    expect(ecole.title).toBe("École");
    expect(JSON.parse(ecole[LIVE_ROW_KEY] as string)).toEqual([
      readingKey("École"),
      "c",
    ]);
  });

  test("in-memory key comparison agrees with the SQL order", async () => {
    const loader = loaderOf();
    for (const dir of ["asc", "desc"] as const) {
      const rows = await loader(
        codec().encode({ orderBy: [["title", dir]], limit: 30 }),
      );
      const keys = rows.map(
        (r) => JSON.parse(r[LIVE_ROW_KEY] as string) as (string | null)[],
      );
      for (let i = 1; i < keys.length; i++) {
        expect({
          dir,
          at: rows[i]!.id,
          cmp: Math.sign(compareRowKeys(keys[i - 1]!, keys[i]!, [dir])),
        }).toEqual({ dir, at: rows[i]!.id, cmp: -1 });
      }
    }
  });

  test("a cut at every row splits the order exactly there, both directions", async () => {
    const loader = loaderOf();
    for (const dir of ["asc", "desc"] as const) {
      const query = { orderBy: [["title", dir]] as const, limit: 30 };
      const all = await loader(codec().encode(query));
      const order = all.map((r) => r.id);
      for (let i = 0; i < all.length; i++) {
        const key = all[i]![LIVE_ROW_KEY] as string;
        const upTo = await loader(codec().encode(query, { until: key }));
        const past = await loader(codec().encode(query, { after: key }));
        expect({ dir, at: order[i], upTo: upTo.map((r) => r.id) }).toEqual({
          dir,
          at: order[i],
          upTo: order.slice(0, i + 1),
        });
        expect({ dir, at: order[i], past: past.map((r) => r.id) }).toEqual({
          dir,
          at: order[i],
          past: order.slice(i + 1),
        });
      }
    }
  });
});

describe("a reading order is declared on text only", () => {
  test("a number field declaring one is refused", () => {
    expect(() => {
      const c = liveCollection("test.live.reading-bad", {
        fields: {
          id: textField({ label: "Id" }),
          n: intField({ label: "N", textOrder: "reading" }),
        },
        id: "id",
        sortable: ["n"],
        default: { orderBy: [["n", "asc"]], limit: 10 },
        maxLimit: 30,
      });
      return c.fields;
    }).toThrow(/only text has a reading order/);
  });
});
