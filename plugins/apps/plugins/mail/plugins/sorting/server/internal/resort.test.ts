import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { sql } from "drizzle-orm";
import {
  DatabaseDriver,
  type DatabaseDriverImpl,
  type Db,
} from "@plugins/database/server";
import type { TestDb } from "@plugins/database/plugins/db-test-fixture/server/testing";
import { createMigratedTestDb } from "@plugins/database/plugins/db-test-fixture/plugins/migrated/server/testing";
import { withHostServices } from "@plugins/framework/plugins/server-core/core/testing";
import type { ThreadSummary } from "@plugins/apps/plugins/mail/plugins/provider/core";
import { queueUnqueued, resortStale } from "./resort";

// Sorts whose bundle is gone are re-done for the mail
// the cache holds — and only for it (no backfill); the user's own choices
// stay.

setDefaultTimeout(120_000);
let t: TestDb;

function throwawayDriver(database: Db): DatabaseDriverImpl {
  const unused = (what: string) => () => {
    throw new Error(`[mail-sorting resort test] ${what} is not used here`);
  };
  return {
    db: () => database,
    ready: async () => {},
    warmPool: async () => {},
    bootDdl: unused("bootDdl"),
    listen: unused("listen"),
    holdSchemaGeneration: unused("holdSchemaGeneration"),
    awaitGenerationsGone: unused("awaitGenerationsGone"),
    awaitOlderProcessesGone: unused("awaitOlderProcessesGone"),
    awaitDeploysSettled: unused("awaitDeploysSettled"),
    settleOwnerBoot: unused("settleOwnerBoot"),
    lastOwnerBoot: unused("lastOwnerBoot"),
  };
}
const inDb = <T>(fn: () => Promise<T>) =>
  withHostServices(
    [DatabaseDriver.provide(throwawayDriver(t.db as unknown as Db))],
    fn,
  );

beforeAll(async () => {
  t = await createMigratedTestDb({ prefix: "mail_sorting_resort_test" });
  await t.db.execute(
    sql`insert into mail_accounts (id, provider_id, address) values ('acc', 'fake', 'me@x.com')`,
  );
  // t1 and t2 are cached; t3 is not (evicted, or never listed).
  for (const id of ["t1", "t2"]) {
    const summary = {
      schema: 2,
      id,
      version: "v1",
      subject: "s",
      snippet: "",
      participants: [],
      recipients: [],
      lastMessageAt: "2026-12-01T10:00:00.000Z",
      messageCount: 1,
      mailboxes: ["INBOX"],
      unread: false,
      starred: false,
      hasAttachments: false,
      hasDraft: false,
      messages: [
        {
          id: `m-${id}`,
          date: "2026-12-01T10:00:00.000Z",
          mailboxes: ["INBOX"],
          unread: false,
          starred: false,
          isDraft: false,
          from: { name: null, address: "a@x.com" },
        },
      ],
    };
    await t.db.execute(sql`
      insert into mail_threads (account_id, thread_id, version, summary, last_message_at, fetched_at, last_used_at)
      values ('acc', ${id}, 'v1', ${JSON.stringify(summary)}::jsonb, now(), now(), now())`);
  }
  const sort = (
    message: string,
    thread: string,
    by: string,
    bundle: string,
    rule: string | null = null,
  ) =>
    t.db.execute(sql`
      insert into mail_message_sorts
        (account_id, message_id, thread_id, state, bundle, needs, by, rule, sorted_at)
      values ('acc', ${message}, ${thread}, 'sorted', ${bundle}, false, ${by}, ${rule}, now())`);
  // A bundle that is gone: stale.
  await sort("m-t1", "t1", "model", "a-gone-bundle");
  // A bundle that exists, however long ago it was sorted (another prompt,
  // fewer bundles): kept.
  await sort("m-t2", "t2", "model", "reading");
  // Stale, its thread not cached: dropped, never re-read.
  await sort("m-t3", "t3", "memo", "a-gone-bundle");
  // The user's own rule: kept whatever its bundle.
  await sort("m-t4", "t4", "rule", "a-gone-bundle", "user");
});
afterAll(async () => {
  await t.drop();
});

test("stale sorts are dropped and their cached threads sorted again; current ones and the user's stay", async () => {
  const requeued: string[] = [];
  const changed: string[] = [];
  let queued = 0;
  const n = await inDb(() =>
    resortStale({
      enabled: () => true,
      requeue: async (_account, summaries: readonly ThreadSummary[]) => {
        requeued.push(...summaries.map((s) => s.id));
        return summaries.length;
      },
      changed: (ids) => changed.push(...ids),
      queued: () => (queued += 1),
    }),
  );
  expect(n).toBe(2);
  expect(requeued).toEqual(["t1"]);
  expect(changed.sort()).toEqual(["t1", "t3"]);
  expect(queued).toBe(1);
  const left = await t.db.execute(
    sql`select message_id from mail_message_sorts order by message_id`,
  );
  expect(left.rows.map((r) => r.message_id)).toEqual(["m-t2", "m-t4"]);
  // A second pass finds nothing.
  const again = await inDb(() =>
    resortStale({
      enabled: () => true,
      requeue: async () => 0,
      changed: () => {},
      queued: () => {},
    }),
  );
  expect(again).toBe(0);
});

test("mail left sorting but never queued is queued for the model once; queued and sorted mail is left as it is", async () => {
  const at = "2026-12-01T00:00:00.000Z";
  await t.db.execute(sql`
    insert into mail_message_sorts (account_id, message_id, thread_id, state, queued_at)
    values ('acc', 'u1', 'tu1', 'sorting', null),
           ('acc', 'u2', 'tu2', 'sorting', ${at})`);
  let queued = 0;
  const deps = { enabled: () => true, queued: () => (queued += 1) };
  expect(await inDb(() => queueUnqueued(deps))).toBe(1);
  expect(queued).toBe(1);
  const rows = await t.db.execute(sql`
    select message_id, queued_at is not null as queued, queued_at = ${at}::timestamptz as kept
    from mail_message_sorts where message_id in ('u1', 'u2') order by message_id`);
  expect(rows.rows).toEqual([
    { message_id: "u1", queued: true, kept: false },
    { message_id: "u2", queued: true, kept: true },
  ]);
  // A second pass finds nothing and wakes no one.
  expect(await inDb(() => queueUnqueued(deps))).toBe(0);
  expect(queued).toBe(1);
  // Sorting off: nothing is queued.
  await t.db.execute(
    sql`update mail_message_sorts set queued_at = null where message_id = 'u1'`,
  );
  expect(
    await inDb(() => queueUnqueued({ enabled: () => false, queued: () => {} })),
  ).toBe(0);
});
