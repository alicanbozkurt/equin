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
import { z } from "zod";
import {
  createTestDb,
  type TestDb,
} from "@plugins/database/plugins/db-test-fixture/server/testing";
import { runMigrations } from "@plugins/database/plugins/migrations/server/testing";
import {
  and as fAnd,
  clause,
  or as fOr,
  type Filter,
} from "@plugins/network/plugins/live/plugins/filter/core";
import {
  createFakeMailProvider,
  type FakeMailProviderOptions,
} from "@plugins/apps/plugins/mail/plugins/provider/server/testing";
import { roleMailboxId } from "@plugins/apps/plugins/mail/plugins/provider/core";
import { mailThreads, type MailThreadRow } from "../../core";
import { createMailCache, type MailWindowQuery } from "./engine";
import {
  attachmentsEnricher,
  defineMailEnricher,
  requiredSettles,
  type MailEnricher,
} from "./enrichment";

// Thread enrichment: a shown thread an enricher wants is read in full once
// per version (from the stored body, else fetched at speculative priority
// into it), its result kept, the row showing it — and a filter it settles
// corrected. On a throwaway database over the fake provider.

const INBOX = roleMailboxId("inbox");
const ana = { name: "Ana", address: "ana@x.test" };
const pdf = {
  filename: "lease.pdf",
  mimeType: "application/pdf",
  bytes: new Uint8Array([1, 2, 3]),
};
const logo = {
  filename: "logo.png",
  mimeType: "image/png",
  bytes: new Uint8Array([9]),
  contentId: "logo@x",
};

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb({ prefix: "mail_enrich" });
  await runMigrations(t.db);
});
afterAll(async () => {
  await t?.drop();
});
beforeEach(async () => {
  await t.db.execute(sql`delete from mail_accounts`);
});
/** Every harness's background runs (sync steps, enrichment), waited out before the next test. */
const open: { settle: () => Promise<void> }[] = [];
afterEach(async () => {
  for (const h of open.splice(0)) await h.settle();
});

/** t1: a real file; t2: an inline image only (a newsletter); t3: plain. */
function mailbox() {
  const at = (i: number) => new Date(Date.UTC(2026, 0, 1, 10, i)).toISOString();
  return [
    {
      id: "t1",
      messages: [
        {
          id: "m1",
          date: at(1),
          from: ana,
          subject: "lease",
          html: "<p>x</p>",
          attachments: [pdf],
        },
      ],
    },
    {
      id: "t2",
      messages: [
        {
          id: "m2",
          date: at(2),
          from: ana,
          subject: "news",
          html: '<img src="cid:logo@x">',
          attachments: [logo],
        },
      ],
    },
    {
      id: "t3",
      messages: [
        { id: "m3", date: at(3), from: ana, subject: "hi", text: "hi" },
      ],
    },
  ];
}

function harness(
  opts: Partial<FakeMailProviderOptions> = {},
  enrichers: { list: readonly MailEnricher[] } = {
    list: [attachmentsEnricher],
  },
) {
  const f = createFakeMailProvider({
    threads: mailbox(),
    inlineCountsAsAttachment: true,
    ...opts,
  });
  const notified: string[] = [];
  const background: unknown[] = [];
  const cache = createMailCache({
    db: t.db,
    providers: () => ({ all: [f.definition], chosen: null }),
    refuse: (code, message) => mailThreads.refuse(code, message),
    notifyThreads: (ids) => notified.push(...(ids ?? ["*"])),
    notifyMailboxes: () => {},
    notifyStatus: () => {},
    changeSignal: () => ({
      push: { kind: "none" },
      everyMs: 30_000,
      idleEveryMs: null,
      watching: true,
      ticking: true,
    }),
    onBackgroundError: (_what, err) => background.push(err),
    enqueueOp: async () => {},
    enrichers: () => enrichers.list,
  });
  open.push({
    settle: async () => {
      await cache.settled();
      await cache.enrichSettled();
    },
  });
  const contentCalls = () =>
    f.calls.filter((c) => c.method === "getThreadContent");
  return { f, cache, notified, background, contentCalls };
}

const inbox: Filter = clause("mailboxes", "hasAny", [INBOX]) as Filter;
const withFiles: Filter = clause("hasAttachment", "eq", true) as Filter;
const win = (where: Filter, limit = 25): MailWindowQuery => ({ limit, where });

const byId = (rows: MailThreadRow[]) =>
  new Map(rows.map((r) => [r.id as string, r]));

describe("mail cache: thread enrichment", () => {
  test("a shown paperclip row is read in full once, at speculative priority, and names its files", async () => {
    const h = harness();
    const before = byId(await h.cache.window(win(inbox)));
    expect(before.get("t1")!.enriched).toBe(false);
    expect(before.get("t1")!.attachments).toEqual([]);
    // A row no enricher wants is enriched as it is: never read in full.
    expect(before.get("t3")!.enriched).toBe(true);
    await h.cache.enrichSettled();

    expect(h.contentCalls().map((c) => c.priority)).toEqual([
      "speculative",
      "speculative",
    ]);
    expect(h.notified).toContain("t1");
    const after = byId(await h.cache.window(win(inbox)));
    const t1 = after.get("t1")!;
    expect(t1.enriched).toBe(true);
    expect(t1.hasAttachment).toBe(true);
    expect(t1.attachmentCount).toBe(1);
    expect(t1.attachments).toEqual([
      {
        messageId: "m1",
        partId: "1",
        filename: "lease.pdf",
        mimeType: "application/pdf",
        size: 3,
      },
    ]);
    // The inline-only newsletter: confirmed to have no file, paperclip gone.
    expect(after.get("t2")!.enriched).toBe(true);
    expect(after.get("t2")!.hasAttachment).toBe(false);
    expect(h.background).toEqual([]);
  });

  test("once per version: a flag change keeps the result, a reply re-derives it", async () => {
    const h = harness();
    await h.cache.window(win(inbox));
    await h.cache.enrichSettled();
    expect(h.contentCalls()).toHaveLength(2);

    await h.f.provider.setFlags(h.f.targets(["t1" as never]), {
      unread: false,
    });
    await h.cache.catchUp();
    expect(byId(await h.cache.window(win(inbox))).get("t1")!.enriched).toBe(
      true,
    );
    await h.cache.enrichSettled();
    expect(h.contentCalls()).toHaveLength(2);

    h.f.deliver("t1", {
      id: "m1b",
      date: "2026-01-02T09:00:00Z",
      from: ana,
      subject: "re",
      text: "signed",
      attachments: [{ ...pdf, filename: "signed.pdf" }],
    });
    await h.cache.catchUp();
    const t1 = byId(await h.cache.window(win(inbox))).get("t1")!;
    // The new message may carry a file: pending until read again.
    expect(t1.enriched).toBe(false);
    await h.cache.enrichSettled();
    expect(h.contentCalls()).toHaveLength(3);
    const again = byId(await h.cache.window(win(inbox))).get("t1")!;
    expect(again.attachments.map((a) => a.filename)).toEqual([
      "lease.pdf",
      "signed.pdf",
    ]);
    expect(again.attachmentCount).toBe(2);
  });

  test("With attachments: a thread confirmed to have no file drops out, never before", async () => {
    const h = harness();
    const first = await h.cache.window(win(withFiles));
    // The provider's has:attachment matched the inline image: shown until known.
    expect(first.map((r) => r.id).sort()).toEqual(["t1", "t2"]);
    await h.cache.enrichSettled();
    const after = await h.cache.window(win(withFiles));
    expect(after.map((r) => r.id)).toEqual(["t1"]);
    // Still in the Inbox, without its paperclip.
    expect(byId(await h.cache.window(win(inbox))).has("t2")).toBe(true);
    // A filter that also admits threads without a file keeps it.
    const either = fOr(withFiles, clause("unread", "eq", true) as Filter);
    expect(requiredSettles(either)).toEqual({});
    expect(requiredSettles(fAnd(inbox, withFiles) as Filter)).toEqual({
      hasAttachment: true,
    });
  });

  test("With attachments: a row matched without a paperclip hint (an inline-image newsletter) is checked too, and dropped", async () => {
    const h = harness({ inlineCountsAsAttachment: "query-only" });
    const first = byId(await h.cache.window(win(withFiles)));
    expect([...first.keys()].sort()).toEqual(["t1", "t2"]);
    // No hint on t2, but the view requires a file: it is to be checked.
    expect(first.get("t2")!.hasAttachment).toBe(false);
    expect(first.get("t2")!.enriched).toBe(false);
    await h.cache.enrichSettled();
    expect((await h.cache.window(win(withFiles))).map((r) => r.id)).toEqual([
      "t1",
    ]);
    // Outside that view, t2 was never wanted (no hint): the Inbox reads no body for it.
    const before = h.contentCalls().length;
    const inboxRows = byId(await h.cache.window(win(inbox)));
    expect(inboxRows.get("t3")!.enriched).toBe(true);
    await h.cache.enrichSettled();
    expect(h.contentCalls()).toHaveLength(before);
  });

  test("a view requiring no attachment wants nothing more than its hints", async () => {
    const h = harness({ inlineCountsAsAttachment: "query-only" });
    const none = clause("hasAttachment", "eq", false) as Filter;
    const rows = await h.cache.window(win(none));
    expect(rows.every((r) => r.enriched)).toBe(true);
    await h.cache.enrichSettled();
    expect(h.contentCalls()).toHaveLength(0);
  });

  test("a stored body is enriched from the store: no extra fetch", async () => {
    const list = { list: [] as readonly MailEnricher[] };
    const h = harness({}, list);
    // Opened (its body stored) before any enricher was registered.
    await h.cache.window(win(inbox));
    await h.cache.thread("t1");
    expect(h.contentCalls()).toHaveLength(1);

    list.list = [attachmentsEnricher];
    const rows = byId(await h.cache.window(win(inbox)));
    expect(rows.get("t1")!.enriched).toBe(false);
    await h.cache.enrichSettled();
    // t1 from its stored body; only t2 (never opened) was fetched.
    expect(h.contentCalls()).toHaveLength(2);
    expect(
      byId(await h.cache.window(win(inbox))).get("t1")!.attachments,
    ).toHaveLength(1);
  });

  test("opening a thread enriches it with the body it fetched; a later run fetches nothing for it", async () => {
    const h = harness();
    await h.cache.thread("t1");
    expect(h.contentCalls()).toHaveLength(1);
    const rows = byId(await h.cache.window(win(inbox)));
    expect(rows.get("t1")!.enriched).toBe(true);
    await h.cache.enrichSettled();
    // Only t2 left to read.
    expect(h.contentCalls()).toHaveLength(2);
  });

  test("a registered enricher runs over the threads it wants, beside the attachments one", async () => {
    const seen: string[] = [];
    const words = defineMailEnricher<{ words: number }>({
      id: "test-words",
      label: "Words",
      wants: () => true,
      derive: (c) => {
        seen.push(c.id);
        return { data: { words: c.messages.length } };
      },
      schema: z.object({ words: z.number() }),
    });
    const h = harness({}, { list: [attachmentsEnricher, words] });
    const rows = await h.cache.window(win(inbox));
    expect(rows.every((r) => !r.enriched)).toBe(true);
    await h.cache.enrichSettled();
    expect(seen.sort()).toEqual(["t1", "t2", "t3"]);
    expect(h.contentCalls()).toHaveLength(3);
    expect((await h.cache.window(win(inbox))).every((r) => r.enriched)).toBe(
      true,
    );
  });
});
