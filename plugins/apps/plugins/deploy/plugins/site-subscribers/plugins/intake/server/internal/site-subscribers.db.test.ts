/**
 * Real-Postgres suite for the signup intake: an address through the
 * classifier, the rate limiter and the one-accepted-row-per-address rule,
 * then the spam sweep. Runs the real migration chain on a throwaway database
 * (db-test-fixture).
 */
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { eq } from "drizzle-orm";
import {
  createTestDb,
  type TestDb,
} from "@plugins/database/plugins/db-test-fixture/server/testing";
import { runMigrations } from "@plugins/database/plugins/migrations/server/testing";
import { sweepExpired } from "@plugins/infra/plugins/retention/server/testing";
import { SUBSCRIBER_SPAM_RETENTION_DAYS } from "../../core";
import { SubscribeBodySchema } from "../../core/internal/subscribe";
import { recordSubscription, type IntakeContext } from "./intake";
import { SPAM_ONLY } from "./retention";
import { siteSubscribers } from "./tables";

const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";
const NOW = new Date("2026-11-30T12:00:00Z");

let t: TestDb;

beforeAll(async () => {
  t = await createTestDb({ prefix: "site_subscribers_test" });
  await runMigrations(t.db);
});

afterAll(async () => {
  await t.drop();
});

beforeEach(async () => {
  await t.db.delete(siteSubscribers);
});

function subscribe(
  over: Record<string, unknown> = {},
  ctx: Partial<IntakeContext> = {},
) {
  // Decode exactly as the route does, so the schema's guards are under test.
  const body = SubscribeBodySchema.parse({
    email: "  Visitor@Example.com ",
    source: "footer",
    honeypot: "",
    elapsedMs: 15_000,
    host: "equin.ai",
    page: "/?utm_source=x",
    ...over,
  });
  return recordSubscription(t.db, body, {
    ip: "203.0.113.7",
    userAgent: CHROME,
    now: NOW,
    ...ctx,
  });
}

async function rows() {
  return t.db.select().from(siteSubscribers).orderBy(siteSubscribers.createdAt);
}

describe("intake", () => {
  test("an address is stored trimmed and lower-cased, with a token", async () => {
    expect(await subscribe()).toEqual({ kind: "subscribed" });
    const [row] = await rows();
    expect(row).toMatchObject({
      email: "visitor@example.com",
      source: "footer",
      host: "equin.ai",
      page: "/",
      verdict: "accepted",
      spamReason: null,
      unsubscribedAt: null,
    });
    expect(row!.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.unsubscribeToken).toMatch(/^[0-9a-f]{64}$/);
  });

  test("an address already on the list answers subscribed and keeps one row", async () => {
    await subscribe();
    const [first] = await rows();
    expect(
      await subscribe(
        { email: "VISITOR@example.com", source: "home" },
        { ip: "198.51.100.2", now: new Date(NOW.getTime() + 60_000) },
      ),
    ).toEqual({ kind: "subscribed" });
    const all = await rows();
    expect(all).toHaveLength(1);
    // Nothing changed: the first signup's row, source and token stand.
    expect(all[0]).toEqual(first!);
  });

  test("an address that left is re-subscribed, its row and token kept", async () => {
    await subscribe();
    const [first] = await rows();
    await t.db
      .update(siteSubscribers)
      .set({ unsubscribedAt: NOW })
      .where(eq(siteSubscribers.id, first!.id));
    expect(
      await subscribe({}, { now: new Date(NOW.getTime() + 60_000) }),
    ).toEqual({ kind: "subscribed" });
    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0]).toEqual({ ...first!, unsubscribedAt: null });
  });

  test("spam is stored with its reason and answered subscribed", async () => {
    expect(await subscribe({ honeypot: "http://x" })).toEqual({
      kind: "subscribed",
    });
    expect(await subscribe({ elapsedMs: 500 }, { ip: "203.0.113.8" })).toEqual({
      kind: "subscribed",
    });
    expect(
      await subscribe({}, { ip: "203.0.113.9", userAgent: "curl/8" }),
    ).toEqual({ kind: "subscribed" });
    // Spam never takes the address's accepted slot.
    expect(await subscribe({}, { ip: "203.0.113.10" })).toEqual({
      kind: "subscribed",
    });
    expect((await rows()).map((r) => [r.verdict, r.spamReason])).toEqual([
      ["spam", "honeypot"],
      ["spam", "too-fast"],
      ["spam", "bot-user-agent"],
      ["accepted", null],
    ]);
  });

  test("a fourth signup in ten minutes is refused and not stored", async () => {
    for (const minute of [0, 1, 2]) {
      expect(
        await subscribe(
          { email: `v${minute}@example.com` },
          { now: new Date(NOW.getTime() + minute * 60_000) },
        ),
      ).toEqual({ kind: "subscribed" });
    }
    expect(
      await subscribe(
        { email: "v3@example.com" },
        { now: new Date(NOW.getTime() + 3 * 60_000) },
      ),
    ).toEqual({ kind: "rate-limited", retryAfterS: 7 * 60 });
    expect(await rows()).toHaveLength(3);
    // Another visitor is not affected.
    expect(
      await subscribe({ email: "v4@example.com" }, { ip: "198.51.100.1" }),
    ).toEqual({ kind: "subscribed" });
  });
});

describe("spam retention", () => {
  test("deletes spam older than the window, never a subscriber", async () => {
    const old = new Date(
      NOW.getTime() - (SUBSCRIBER_SPAM_RETENTION_DAYS + 1) * 86_400_000,
    );
    await subscribe({ honeypot: "x" }, { now: old, ip: "192.0.2.50" });
    await subscribe({}, { now: old, ip: "192.0.2.51" });
    await subscribe({ honeypot: "x" }, { now: NOW, ip: "192.0.2.52" });
    await sweepExpired(t.db, {
      table: siteSubscribers,
      column: siteSubscribers.createdAt,
      cutoff: new Date(
        NOW.getTime() - SUBSCRIBER_SPAM_RETENTION_DAYS * 86_400_000,
      ),
      where: SPAM_ONLY,
    });
    expect(
      (await rows()).map((r) => [r.verdict, r.createdAt.toISOString()]),
    ).toEqual([
      ["accepted", old.toISOString()],
      ["spam", NOW.toISOString()],
    ]);
  });
});
