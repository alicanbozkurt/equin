/**
 * The Email row's site-side tables on real Postgres (the real migration
 * chain): sends upserted with their previous state, tombstones, arrivals
 * (first sighting wins), and the flow state read back.
 */
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { type TestDb } from "@plugins/database/plugins/db-test-fixture/server/testing";
import { createMigratedTestDb } from "@plugins/database/plugins/db-test-fixture/plugins/migrated/server/testing";
import {
  deleteSends,
  readFlowState,
  recordArrival,
  saveRouting,
  upsertSends,
  type SendRow,
} from "./store";
import {
  siteMailCanaryArrivals,
  siteMailFlowSends,
  siteMailRouting,
} from "./tables";
import { deliveryProblemOf, sendRowOf } from "./sink";

let t: TestDb;

beforeAll(async () => {
  t = await createMigratedTestDb({ prefix: "site_mail_flow" });
});

afterAll(async () => {
  await t.drop();
});

beforeEach(async () => {
  await t.db.delete(siteMailFlowSends);
  await t.db.delete(siteMailCanaryArrivals);
  await t.db.delete(siteMailRouting);
});

const NOW = new Date("2026-11-24T16:20:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000);
const CONTACT = "hello@equin.ai";

function row(
  over: Partial<SendRow> & Pick<SendRow, "id" | "purpose">,
): SendRow {
  return {
    deploymentId: "dpl-1",
    createdAt: ago(8),
    sendState: "sent",
    sendError: null,
    sentAt: ago(8),
    delivery: null,
    deliveryDetail: null,
    deliveryAt: null,
    ...over,
  };
}

describe("site mail flow store", () => {
  test("nothing learned: no site", async () => {
    expect(await readFlowState(t.db, CONTACT, "2026-11-24")).toEqual({
      kind: "none",
    });
  });

  test("an upsert answers each send's previous state", async () => {
    const first = await upsertSends(t.db, "dpl-1", [
      row({ id: "msend-a", purpose: "canary" }),
    ]);
    expect(first[0]!.before).toBeNull();
    const second = await upsertSends(t.db, "dpl-1", [
      row({
        id: "msend-a",
        purpose: "canary",
        delivery: "bounced",
        deliveryAt: ago(7),
      }),
    ]);
    expect(second[0]!.before).toMatchObject({
      sendState: "sent",
      delivery: null,
    });
    expect(deliveryProblemOf(second[0]!, NOW.getTime())?.problem).toBe(
      "bounced",
    );
    // The same fact handed again is no news.
    const third = await upsertSends(t.db, "dpl-1", [
      row({
        id: "msend-a",
        purpose: "canary",
        delivery: "bounced",
        deliveryAt: ago(7),
      }),
    ]);
    expect(deliveryProblemOf(third[0]!, NOW.getTime())).toBeNull();
  });

  test("the flow state: canaries with arrivals, the latest send, the week's notifications", async () => {
    await upsertSends(t.db, "dpl-1", [
      row({
        id: "msend-c1",
        purpose: "canary",
        createdAt: ago(248),
        sentAt: ago(248),
        delivery: "delivered",
        deliveryAt: ago(248),
      }),
      row({
        id: "msend-c2",
        purpose: "canary",
        delivery: "delivered",
        deliveryAt: ago(8),
      }),
      row({
        id: "msend-n1",
        purpose: "notify",
        createdAt: ago(60),
        sentAt: ago(60),
        delivery: "bounced",
        deliveryAt: ago(60),
      }),
      row({
        id: "msend-n2",
        purpose: "notify",
        createdAt: ago(30),
        sentAt: ago(30),
      }),
      row({
        id: "msend-old",
        purpose: "notify",
        createdAt: ago(60 * 24 * 9),
        sentAt: ago(60 * 24 * 9),
        sendState: "failed",
      }),
    ]);
    expect(
      await recordArrival(t.db, {
        sendId: "msend-c2",
        mailbox: "inbox",
        seenAt: ago(7),
        threadId: "t1",
      }),
    ).toBe(true);
    expect(
      await recordArrival(t.db, {
        sendId: "msend-c2",
        mailbox: "spam",
        seenAt: ago(6),
        threadId: "t1",
      }),
    ).toBe(false);
    const state = await readFlowState(t.db, CONTACT, "2026-11-24");
    if (state.kind !== "site") throw new Error("expected a site");
    expect(
      state.canaries.map((c) => [c.id, c.arrival?.mailbox ?? null]),
    ).toEqual([
      ["msend-c2", "inbox"],
      ["msend-c1", null],
    ]);
    expect(state.latestSend?.id).toBe("msend-c2");
    expect(state.notify).toEqual({
      ok: 1,
      problems: 1,
      problemsSince: ago(60).toISOString(),
      delayed: 0,
      delayedSince: null,
    });
    expect(state.deliveryEvents).toBe(true);
    expect(state.routing).toBeNull();
  });

  test("routing alone makes a site; a tombstone forgets the send and its arrival", async () => {
    await saveRouting(t.db, {
      domain: "equin.ai",
      checkedAt: NOW.toISOString(),
      mx: { kind: "read", verdict: { kind: "none" } },
      spf: null,
      cloudflare: { kind: "not-connected" },
    });
    const state = await readFlowState(t.db, CONTACT, "2026-11-24");
    expect(state.kind === "site" && state.routing?.mx).toEqual({
      kind: "read",
      verdict: { kind: "none" },
    });
    await upsertSends(t.db, "dpl-1", [
      row({ id: "msend-x", purpose: "canary" }),
    ]);
    await recordArrival(t.db, {
      sendId: "msend-x",
      mailbox: "inbox",
      seenAt: ago(7),
      threadId: "t",
    });
    await deleteSends(t.db, "dpl-1", ["msend-x"]);
    expect(await t.db.select().from(siteMailFlowSends)).toEqual([]);
    expect(await t.db.select().from(siteMailCanaryArrivals)).toEqual([]);
  });

  test("a box row parses from the change stream's JSON", () => {
    const r = sendRowOf(
      "dpl-1",
      JSON.stringify({
        id: "msend-1",
        purpose: "canary",
        message_id: null,
        created_at: "2026-11-24T16:12:03.000+00:00",
        send_state: "sent",
        send_error: null,
        sent_at: "2026-11-24T16:12:04.000+00:00",
        email_id: "e-1",
        delivery: "suppressed",
        delivery_detail: "on the suppression list",
        delivery_at: "2026-11-24T16:12:05.000+00:00",
      }),
    );
    expect(r).toEqual({
      deploymentId: "dpl-1",
      id: "msend-1",
      purpose: "canary",
      createdAt: new Date("2026-11-24T16:12:03Z"),
      sendState: "sent",
      sendError: null,
      sentAt: new Date("2026-11-24T16:12:04Z"),
      delivery: "suppressed",
      deliveryDetail: "on the suppression list",
      deliveryAt: new Date("2026-11-24T16:12:05Z"),
    });
  });
});
