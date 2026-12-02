import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { sql } from "drizzle-orm";
import { type TestDb } from "@plugins/database/plugins/db-test-fixture/server/testing";
import { createMigratedTestDb } from "@plugins/database/plugins/db-test-fixture/plugins/migrated/server/testing";
import {
  and as fAnd,
  clause,
  or as fOr,
  type Filter,
} from "@plugins/network/plugins/live/plugins/filter/core";
import { createFakeMailProvider } from "@plugins/apps/plugins/mail/plugins/provider/server/testing";
import {
  roleMailboxId,
  type ThreadSummary,
} from "@plugins/apps/plugins/mail/plugins/provider/core";
import { mailThreads, type MailDerivedRow } from "../../core";
import { createMailCache, splitWhere, type MailWindowQuery } from "./engine";
import { defineMailRowDeriver } from "./derivers";
import {
  StoredSummarySchema,
  storedSchemaCurrent,
  storeSummary,
} from "./stored-summary";

// Row derivers and the provider / residual split (Mail v2 design §3): a
// deriver hears every summary the cache writes and answers the derived
// columns; a window's filter on them is checked per row over the provider
// part's members, its coverage the provider part's. On a throwaway database
// over the fake provider.

const INBOX = roleMailboxId("inbox");
const inbox = clause("mailboxes", "hasAny", [INBOX]) as Filter;
const code = clause("bundle", "eq", "code") as Filter;

describe("splitWhere", () => {
  test("splits a conjunction into the provider part and the residual", () => {
    const split = splitWhere(fAnd(inbox, code) as Filter);
    expect(split).toEqual({ kind: "split", provider: inbox, residual: code });
  });
  test("a filter wholly on one side leaves the other undefined", () => {
    expect(splitWhere(inbox)).toEqual({
      kind: "split",
      provider: inbox,
      residual: undefined,
    });
    expect(splitWhere(code)).toEqual({
      kind: "split",
      provider: undefined,
      residual: code,
    });
    expect(splitWhere(undefined)).toEqual({
      kind: "split",
      provider: undefined,
      residual: undefined,
    });
  });
  test("an or mixing both sides has no split", () => {
    const split = splitWhere(fOr(inbox, code) as Filter);
    expect(split.kind).toBe("mixed");
  });
});

describe("stored summaries: the schema version", () => {
  test("a summary stored before versions loads with no sender or list headers, and is not current", () => {
    const s = storeSummary({
      id: "t" as never,
      version: "1" as never,
      subject: "s",
      snippet: "",
      participants: [],
      recipients: [],
      lastMessageAt: new Date(0),
      messageCount: 1,
      mailboxes: [],
      unread: false,
      starred: false,
      hasAttachments: false,
      hasDraft: false,
      messages: [
        {
          id: "m" as never,
          date: new Date(0),
          mailboxes: [],
          unread: false,
          starred: false,
          isDraft: false,
          from: { name: null, address: "a@x.test" },
          list: {
            unsubscribe: null,
            unsubscribePost: null,
            listId: "<l.x.test>",
            autoSubmitted: null,
            precedence: null,
          },
        },
      ],
    });
    expect(storedSchemaCurrent(StoredSummarySchema.parse(s))).toBe(true);
    const { schema: _schema, ...old } = s;
    const oldMessages = old.messages.map(
      ({ from: _from, list: _list, ...m }) => m,
    );
    const parsed = StoredSummarySchema.parse({ ...old, messages: oldMessages });
    expect(storedSchemaCurrent(parsed)).toBe(false);
    expect(parsed.messages[0]!.from).toBeNull();
    expect(parsed.messages[0]!.list.listId).toBeNull();
  });
});

let t: TestDb;
beforeAll(async () => {
  t = await createMigratedTestDb({ prefix: "mail_derive" });
});
afterAll(async () => {
  await t?.drop();
});
beforeEach(async () => {
  await t.db.execute(sql`delete from mail_accounts`);
});
const open: { settle: () => Promise<void> }[] = [];
afterEach(async () => {
  for (const h of open.splice(0)) await h.settle();
});

/**
 * 30 one-message Inbox threads, t0 oldest; every third one's sender is a
 * list. The `archived` ones are in no mailbox (out of the Inbox).
 */
function mailbox(archived: readonly string[] = []) {
  return Array.from({ length: 30 }, (_, i) => ({
    id: `t${i}`,
    messages: [
      {
        id: `m${i}`,
        date: new Date(Date.UTC(2026, 0, 1, 10, i)).toISOString(),
        from: { name: null, address: `s${i}@x.test` },
        subject: `s${i}`,
        text: "hi",
        list: i % 3 === 0 ? { listId: `<n${i}.x.test>` } : {},
        ...(archived.includes(`t${i}`) ? { mailboxes: [] } : {}),
      },
    ],
  }));
}

function harness(
  held: ReadonlySet<string> = new Set(),
  candidates?: readonly string[],
  archived: readonly string[] = [],
) {
  const f = createFakeMailProvider({ threads: mailbox(archived) });
  const heard: ThreadSummary[] = [];
  const learned: string[] = [];
  // The test deriver: a thread whose message carries a List-Id is in "code"
  // — with `candidates`, exactly those threads are (and it names them).
  const deriver = defineMailRowDeriver({
    id: "test",
    reads: { tables: [], reason: "test: in memory" },
    label: "Test",
    summarized: async (_account, summaries, ctx) => {
      heard.push(...summaries);
      learned.push(...ctx.arrived);
    },
    rows: async (_account, summaries) =>
      new Map<string, Partial<MailDerivedRow>>(
        summaries.map((s) => [
          s.id,
          {
            ...((
              candidates === undefined
                ? s.messages.some((m) => m.list.listId !== null)
                : candidates.includes(s.id)
            )
              ? { bundle: "code", needsYou: false, sortState: "sorted" }
              : { bundle: null, needsYou: true, sortState: "sorted" }),
            // t15 is pinned: a span op leaves it.
            pinned: s.id === "t15",
            held: held.has(s.id),
          },
        ]),
      ),
    ...(candidates === undefined ? {} : { candidates: async () => candidates }),
  });
  const cache = createMailCache({
    db: t.db,
    providers: () => ({ all: [f.definition], chosen: null }),
    refuse: (c, message) => mailThreads.refuse(c, message),
    notifyThreads: () => {},
    notifyMailboxes: () => {},
    notifyStatus: () => {},
    changeSignal: () => ({
      push: { kind: "none" },
      everyMs: 30_000,
      idleEveryMs: null,
      watching: true,
      ticking: true,
    }),
    onBackgroundError: (_what, err) => {
      throw err;
    },
    enqueueOp: async () => {},
    derivers: () => [deriver],
  });
  open.push({ settle: () => cache.settled() });
  return { f, cache, heard, learned };
}

const win = (where: Filter, limit: number): MailWindowQuery => ({
  limit,
  where,
});

describe("mail cache: row derivers and the residual", () => {
  test("every summary the cache reads reaches the deriver, list headers included", async () => {
    const h = harness();
    await h.cache.window(win(inbox, 5));
    const t27 = h.heard.find((s) => s.id === "t27");
    expect(t27?.messages[0]!.list.listId).toBe("<n27.x.test>");
    expect(t27?.messages[0]!.from?.address).toBe("s27@x.test");
  });

  test("a residual window answers only the rows that pass, reading on past the provider part's first page", async () => {
    const h = harness();
    const rows = await h.cache.window(win(fAnd(inbox, code) as Filter, 5));
    expect(rows.map((r) => r.id)).toEqual(["t27", "t24", "t21", "t18", "t15"]);
    expect(rows.every((r) => r.bundle === "code")).toBe(true);
    // Its coverage is the Inbox's: the Inbox's own window now answers from it.
    const calls = h.f.calls.length;
    const all = await h.cache.window(win(inbox, 10));
    expect(all.map((r) => r.id)[0]).toBe("t29");
    expect(all[0]!.needsYou).toBe(true);
    expect(
      h.f.calls.slice(calls).filter((c) => c.method === "listMessages"),
    ).toEqual([]);
  });

  test("a residual its deriver names the candidates of is not filled past them: answered short, whole", async () => {
    // Only t27 can be in "code" (the deriver says so); t3 too, but it was
    // never cached — no window can show it until a listing brings it back.
    const h = harness(new Set(), ["t27", "t3"]);
    await h.cache.window(win(inbox, 5));
    const calls = h.f.calls.length;
    const rows = await h.cache.window(win(fAnd(inbox, code) as Filter, 5));
    expect(rows.map((r) => r.id)).toEqual(["t27"]);
    // Nothing more can pass: the provider is not paged for it.
    expect(
      h.f.calls.slice(calls).filter((c) => c.method === "listMessages"),
    ).toEqual([]);
  });

  test("a cached candidate below the floor is filled down to", async () => {
    const h = harness(new Set(), ["t27"]);
    await h.cache.window(win(inbox, 5));
    // t2 cached by a read of its own (an open): below the Inbox's floor.
    await h.cache.thread("t2" as never);
    const rows = await h.cache.window(win(fAnd(inbox, code) as Filter, 5));
    expect(rows.map((r) => r.id)).toEqual(["t27"]);
    const h2 = harness(new Set(), ["t27", "t3"]);
    await h2.cache.window(win(inbox, 5));
    await h2.cache.thread("t3" as never);
    const rows2 = await h2.cache.window(win(fAnd(inbox, code) as Filter, 5));
    expect(rows2.map((r) => r.id)).toEqual(["t27", "t3"]);
  });

  test("a cached candidate that has left the Inbox is not filled down to", async () => {
    // t3 was in "code" and is cached, but archived (a Done all): reading the
    // Inbox further down can never bring it back, so the provider is not
    // paged for it.
    const h = harness(new Set(), ["t27", "t3"], ["t3"]);
    await h.cache.window(win(inbox, 5));
    await h.cache.thread("t3" as never);
    const calls = h.f.calls.length;
    const rows = await h.cache.window(win(fAnd(inbox, code) as Filter, 5));
    expect(rows.map((r) => r.id)).toEqual(["t27"]);
    expect(
      h.f.calls.slice(calls).filter((c) => c.method === "listMessages"),
    ).toEqual([]);
  });

  test("a rule mixing the provider's columns with derived ones under one or is refused", async () => {
    const h = harness();
    expect(h.cache.window(win(fOr(inbox, code) as Filter, 5))).rejects.toThrow(
      /mixes/,
    );
  });

  test("a thread its deriver holds is no row of any window, and the window reads on to fill its page", async () => {
    const h = harness(new Set(["t29", "t27"]));
    const rows = await h.cache.window(win(inbox, 5));
    expect(rows.map((r) => r.id)).toEqual(["t28", "t26", "t25", "t24", "t23"]);
    const coded = await h.cache.window(win(fAnd(inbox, code) as Filter, 2));
    expect(coded.map((r) => r.id)).toEqual(["t24", "t21"]);
    // A read by id still answers it.
    expect((await h.cache.rows(["t29"])).map((r) => r.id)).toEqual(["t29"]);
    // Learned by a window's fill, not by the change sync: nothing arrived.
    expect(h.learned).toEqual([]);
  });

  test("mail the change sync sees first is arrived; a message already cached never is", async () => {
    const h = harness();
    await h.cache.window(win(inbox, 5));
    await h.cache.settled();
    h.heard.splice(0);
    h.learned.splice(0);
    h.f.deliver("t99", {
      id: "m99",
      date: "2026-01-02T08:00:00Z",
      from: { name: null, address: "ana@x.test" },
      subject: "new",
      text: "hi",
    });
    await h.cache.sync();
    expect(h.heard.map((s) => s.id as string)).toEqual(["t99"]);
    expect(h.learned).toEqual(["m99"]);
    // A reply to a cached thread: only the reply arrived.
    h.learned.splice(0);
    h.f.deliver("t29", {
      id: "m29b",
      date: "2026-01-02T09:00:00Z",
      from: { name: null, address: "ana@x.test" },
      subject: "re",
      text: "hi",
    });
    await h.cache.sync();
    expect(h.learned).toEqual(["m29b"]);
  });

  test("rows by id carry the derived columns", async () => {
    const h = harness();
    await h.cache.window(win(inbox, 5));
    const [row] = await h.cache.rows(["t27"]);
    expect(row!.bundle).toBe("code");
    expect(row!.sortState).toBe("sorted");
  });
});

describe("mail cache: an op on a span (Done all)", () => {
  const at = (minute: number) => Date.UTC(2026, 0, 1, 10, minute);

  test("acts on every thread of the read in [from, to) but the pinned one, loaded or not", async () => {
    const h = harness();
    // Nothing read yet: the span op reads the window itself.
    const done = await h.cache.applySpan(
      { where: inbox, from: new Date(at(10)), to: new Date(at(20)) },
      { kind: "archive" },
    );
    // t20 sits on `to` (exclusive), t10 on `from` (inclusive); t15 is pinned.
    expect([...done.ids].sort()).toEqual(
      ["t10", "t11", "t12", "t13", "t14", "t16", "t17", "t18", "t19"].sort(),
    );
    expect(done.kept).toBe(1);
    expect(done.undo.length).toBeGreaterThan(0);
    const left = (await h.cache.window(win(inbox, 30))).map((r) => r.id);
    expect(left).toContain("t15");
    expect(left).toContain("t20");
    expect(left).toContain("t9");
    expect(left).not.toContain("t12");
  });

  test("an unbounded end runs to the end of the read; a thread the op would not change is left out", async () => {
    const h = harness();
    await h.cache.apply(["t3"], { kind: "archive" });
    const done = await h.cache.applySpan(
      { where: undefined, from: null, to: new Date(at(5)) },
      { kind: "archive" },
    );
    // t0..t4, t3 already out of the Inbox.
    expect([...done.ids].sort()).toEqual(["t0", "t1", "t2", "t4"]);
    expect(done.kept).toBe(0);
  });
});
