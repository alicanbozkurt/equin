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
import { HttpError } from "@plugins/infra/plugins/endpoints/server";
import {
  roleMailboxId,
  type ThreadId,
  type ThreadSummary,
} from "@plugins/apps/plugins/mail/plugins/provider/core";
import { createFakeMailProvider } from "@plugins/apps/plugins/mail/plugins/provider/server/testing";
import { offerOf } from "../../core";
import { unsubscribeDeriver } from "./deriver";
import { createUnsubscriber, UnsubscribeRefusedError } from "./requests";

// Unsubscribe on a real database over the fake provider — never a real
// sender: the one-click POST is a recorded fake, the mail goes to the fake's
// outbox. The request, the undo window, the job's run, the deriver's row.

setDefaultTimeout(120_000);
let t: TestDb;

function throwawayDriver(database: Db): DatabaseDriverImpl {
  const unused = (what: string) => () => {
    throw new Error(`[mail-unsubscribe test] ${what} is not used here`);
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
  t = await createMigratedTestDb({ prefix: "mail_unsubscribe_test" });
});
afterAll(async () => {
  await t.drop();
});

const INBOX = roleMailboxId("inbox");
const T0 = new Date(Date.UTC(2026, 11, 1, 9, 0, 0));

function mailbox() {
  return createFakeMailProvider({
    account: { accountId: "acc", address: "me@example.com" },
    threads: [
      {
        id: "t-news",
        messages: [
          {
            date: "2026-11-30T08:00:00Z",
            from: { name: "Sheet Music Plus", address: "news@em.example.com" },
            subject: "Spring sale",
            mailboxes: [INBOX],
            list: {
              unsubscribe:
                "<mailto:leave@em.example.com>, <https://em.example.com/u/1>",
              unsubscribePost: "List-Unsubscribe=One-Click",
            },
          },
        ],
      },
      {
        id: "t-mailto",
        messages: [
          {
            date: "2026-11-30T09:00:00Z",
            from: { name: "Club", address: "club@club.example.com" },
            subject: "Newsletter",
            mailboxes: [INBOX],
            list: {
              unsubscribe: "<mailto:leave@club.example.com?subject=stop>",
            },
          },
        ],
      },
      {
        id: "t-page",
        messages: [
          {
            date: "2026-11-30T10:00:00Z",
            from: { name: "Shop", address: "shop@shop.example.com" },
            subject: "Deals",
            mailboxes: [INBOX],
            list: { unsubscribe: "<https://shop.example.com/prefs>" },
          },
        ],
      },
      {
        id: "t-person",
        messages: [
          {
            date: "2026-11-30T11:00:00Z",
            from: { name: "Ana", address: "ana@example.com" },
            subject: "Lunch?",
            mailboxes: [INBOX],
          },
        ],
      },
    ],
  });
}

async function summaryOf(
  f: ReturnType<typeof mailbox>,
  id: string,
): Promise<ThreadSummary> {
  const [r] = await f.provider.getThreads([id as ThreadId]);
  if (r?.kind !== "found") throw new Error(`no ${id}`);
  return r.summary;
}

function setup() {
  const f = mailbox();
  let now = T0;
  const posts: string[] = [];
  const enqueued: { id: string; runAt: Date }[] = [];
  let changes = 0;
  let postStatus = 200;
  const u = createUnsubscriber({
    threadSummary: async (id) =>
      id === "missing"
        ? null
        : { accountId: "acc", summary: await summaryOf(f, id) },
    undoMs: () => 10_000,
    enqueue: async (id, runAt) => {
      enqueued.push({ id, runAt });
    },
    changed: () => {
      changes++;
    },
    oneClickPost: async (url) => {
      posts.push(url);
      return postStatus;
    },
    sender: async () => ({ address: "me@example.com", provider: f.provider }),
    now: () => now,
  });
  return {
    f,
    u,
    posts,
    enqueued,
    changes: () => changes,
    at: (ms: number) => {
      now = new Date(T0.getTime() + ms);
    },
    answer: (status: number) => {
      postStatus = status;
    },
  };
}

/** What `p` rejects with (it must reject), awaited — so what follows runs after it. */
async function rejection(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (err) {
    return err;
  }
  throw new Error("expected a rejection");
}

async function offerFor(f: ReturnType<typeof mailbox>, id: string) {
  const rows = await unsubscribeDeriver.rows("acc", [await summaryOf(f, id)]);
  const carried = rows.get(id)?.unsubscribe ?? null;
  return offerOf(carried);
}

test("one-click: queued for the undo window, undone sends nothing, re-asked goes once", () =>
  inDb(async () => {
    await t.db.execute(sql`delete from mail_unsubscribes`);
    const s = setup();
    const first = await s.u.request("t-news");
    expect(first.runAt).toBe(new Date(T0.getTime() + 10_000).toISOString());
    expect(s.enqueued).toHaveLength(1);
    expect((await offerFor(s.f, "t-news"))?.state).toBe("pending");
    expect((await offerFor(s.f, "t-news"))?.requestId).toBe(first.id);

    // Before its time a run throws (the job runs at runAt).
    expect(String(await rejection(s.u.run(first.id, first.runAt)))).toContain(
      "before its time",
    );

    expect(await s.u.undo(first.id)).toEqual({ kind: "undone" });
    s.at(10_000);
    await s.u.run(first.id, first.runAt);
    expect(s.posts).toEqual([]);
    expect((await offerFor(s.f, "t-news"))?.state).toBe("offered");

    s.at(20_000);
    const second = await s.u.request("t-news");
    expect(second.id).not.toBe(first.id);
    s.at(30_000);
    await s.u.run(second.id, second.runAt);
    // A second run (a replayed job) does nothing.
    await s.u.run(second.id, second.runAt);
    expect(s.posts).toEqual(["https://em.example.com/u/1"]);
    const offer = await offerFor(s.f, "t-news");
    expect(offer?.state).toBe("unsubscribed");
    expect(offer?.via).toBe("one-click");
    expect(await s.u.undo(second.id)).toEqual({ kind: "too-late" });
    // Asked again: the standing request answers, nothing new is queued.
    expect((await s.u.request("t-news")).id).toBe(second.id);
    expect(s.changes()).toBeGreaterThan(0);
  }));

test("one-click refused as asked (4xx) is not retried; given up, the row says why", () =>
  inDb(async () => {
    await t.db.execute(sql`delete from mail_unsubscribes`);
    const s = setup();
    s.answer(404);
    const r = await s.u.request("t-news");
    s.at(10_000);
    expect(await rejection(s.u.run(r.id, r.runAt))).toBeInstanceOf(
      UnsubscribeRefusedError,
    );
    await s.u.failed(r.id, "The sender's unsubscribe page answered 404");
    const offer = await offerFor(s.f, "t-news");
    expect(offer?.state).toBe("failed");
    expect(offer?.error).toContain("404");
    // It can be asked again.
    expect((await s.u.request("t-news")).id).not.toBe(r.id);
  }));

test("a 5xx is retried (thrown as is)", () =>
  inDb(async () => {
    await t.db.execute(sql`delete from mail_unsubscribes`);
    const s = setup();
    s.answer(503);
    const r = await s.u.request("t-news");
    s.at(10_000);
    const err = await rejection(s.u.run(r.id, r.runAt));
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(UnsubscribeRefusedError);
    s.answer(200);
    await s.u.run(r.id, r.runAt);
    expect(s.posts).toHaveLength(2);
    expect((await offerFor(s.f, "t-news"))?.state).toBe("unsubscribed");
  }));

test("mailto: one unsubscribe mail, unsigned, never sent twice after a lost answer", () =>
  inDb(async () => {
    await t.db.execute(sql`delete from mail_unsubscribes`);
    const s = setup();
    s.f.setIdentity({ displayName: "Me", signature: { text: "Best, Me" } });
    const r = await s.u.request("t-mailto");
    s.at(10_000);
    s.f.failNext("send", s.f.outcomeUnknown("send"), { after: true });
    await rejection(s.u.run(r.id, r.runAt));
    await s.u.run(r.id, r.runAt);
    expect(s.f.calls.filter((c) => c.method === "send")).toHaveLength(1);
    expect(s.f.calls.some((c) => c.method === "findMessage")).toBe(true);
    expect((await offerFor(s.f, "t-mailto"))?.state).toBe("unsubscribed");
  }));

test("mailto: a lost answer not found yet is asked again later, never re-sent", () =>
  inDb(async () => {
    await t.db.execute(sql`delete from mail_unsubscribes`);
    const s = setup();
    const r = await s.u.request("t-mailto");
    s.at(10_000);
    // The send never reached the provider, but its answer says "unknown".
    s.f.failNext("send", s.f.outcomeUnknown("send"));
    await rejection(s.u.run(r.id, r.runAt));
    const err = await rejection(s.u.run(r.id, r.runAt));
    expect(String(err)).toContain("not found yet");
    expect(s.f.calls.filter((c) => c.method === "send")).toHaveLength(1);
    // Given up: the row says it may have gone.
    await s.u.failed(r.id, "gave up");
    const offer = await offerFor(s.f, "t-mailto");
    expect(offer?.state).toBe("failed");
    expect(offer?.error).toContain("may have been sent");
  }));

test("two clicks at once queue one request", () =>
  inDb(async () => {
    await t.db.execute(sql`delete from mail_unsubscribes`);
    const s = setup();
    const [a, b] = await Promise.all([
      s.u.request("t-news"),
      s.u.request("t-news"),
    ]);
    expect(a.id).toBe(b.id);
    expect(s.enqueued).toHaveLength(1);
  }));

test("failed, then asked again and undone: the row offers it again", () =>
  inDb(async () => {
    await t.db.execute(sql`delete from mail_unsubscribes`);
    const s = setup();
    const first = await s.u.request("t-news");
    await s.u.failed(first.id, "boom");
    const second = await s.u.request("t-news");
    await s.u.undo(second.id);
    const offer = await offerFor(s.f, "t-news");
    expect(offer).toMatchObject({ state: "offered", error: null });
  }));

test("a page-only sender is the user's to open; a person offers nothing", () =>
  inDb(async () => {
    const s = setup();
    const page = await offerFor(s.f, "t-page");
    expect(page).toMatchObject({
      via: "link",
      link: "https://shop.example.com/prefs",
      state: "offered",
    });
    expect(await rejection(s.u.request("t-page"))).toBeInstanceOf(HttpError);
    expect(await offerFor(s.f, "t-person")).toBeNull();
    expect(await rejection(s.u.request("t-person"))).toBeInstanceOf(HttpError);
    expect(await rejection(s.u.request("missing"))).toBeInstanceOf(HttpError);
  }));

test("the hint's counts: every message seen with an unsubscribe, how many read", () =>
  inDb(async () => {
    const s = setup();
    const base = await summaryOf(s.f, "t-news");
    const m0 = base.messages[0]!;
    // 10 messages of the sender seen, one read.
    const summaries: ThreadSummary[] = Array.from({ length: 10 }, (_, i) => ({
      ...base,
      id: `t-news-${i}` as ThreadId,
      messages: [{ ...m0, id: `m-${i}` as typeof m0.id, unread: i !== 0 }],
    }));
    await unsubscribeDeriver.summarized!("acc", summaries, {
      arrived: new Set(),
    });
    // Seen again, the same messages count once.
    await unsubscribeDeriver.summarized!("acc", summaries, {
      arrived: new Set(),
    });
    const offer = await offerFor(s.f, "t-news");
    expect(offer).toMatchObject({ seen: 10, opened: 1 });
  }));
