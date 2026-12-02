/**
 * Data arriving is activity for the render-loop detector's idle gate
 * (`render-loop/activity` core `markDataArrived`): the REAL client on a
 * `createTransportHub()` fake server marks it at its one cache write
 * (`writeValue`) when a reader holds the tuple and the value it holds changed
 * — the first value, a changed frame — and never for an identical frame
 * (structural sharing hands the same object back) or a value no reader holds.
 */

import { describe, test, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock(
  "@plugins/primitives/plugins/log-channels/web",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    clientLog: () => {},
  }),
);

import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { z } from "zod";
import { createTransportHub } from "@plugins/primitives/plugins/networking/web/testing";
import { lastDataArrivedAt } from "@plugins/reports/plugins/render-loop/plugins/activity/core";
import { NotificationsClient, queryKeyFor } from "../notifications-client";

const schema = z.object({ text: z.string() });

const flush = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

describe("NotificationsClient — data arriving marks activity", () => {
  const clients: NotificationsClient[] = [];
  let clock = 1_000;

  async function setup() {
    const hub = createTransportHub();
    const qc = new QueryClient();
    const client = new NotificationsClient(qc, {
      makeSocket: hub.makeSocket(hub.tab()),
    });
    clients.push(client);
    client.connect();
    await flush();
    const socket = hub.server.all()[0]!;
    socket.open();
    await flush();
    // A reader of the tuple, as useResource holds one (disabled: the socket
    // fills it).
    const reader = new QueryObserver(qc, {
      queryKey: queryKeyFor("k", {}),
      enabled: false,
    });
    const stopReading = reader.subscribe(() => {});
    client.observe("k", {}, undefined, { schema });
    await flush();
    let version = 1;
    const send = (text: string, kind: "sub-ack" | "update" = "update") =>
      socket.serverSend({
        kind,
        key: "k",
        params: {},
        value: { text },
        version: version++,
        epoch: "e",
      });
    return { send, stopReading };
  }

  /** Whether the frames `run` sends mark data arriving. */
  async function marks(run: () => void): Promise<boolean> {
    clock += 10_000;
    const before = lastDataArrivedAt();
    run();
    await flush();
    return lastDataArrivedAt() > before;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockImplementation(() => clock);
  });
  afterEach(() => {
    for (const c of clients.splice(0)) c.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test("the first value and every changed frame a reader holds mark it", async () => {
    const { send } = await setup();
    expect(await marks(() => send("a", "sub-ack"))).toBe(true);
    expect(await marks(() => send("ab"))).toBe(true);
    expect(await marks(() => send("abc"))).toBe(true);
  });

  test("an identical frame redraws nothing and marks nothing", async () => {
    const { send } = await setup();
    await marks(() => send("a", "sub-ack"));
    expect(await marks(() => send("a"))).toBe(false);
  });

  test("a keyed delta a reader holds marks it; one that changes nothing does not", async () => {
    const hub = createTransportHub();
    const qc = new QueryClient();
    const client = new NotificationsClient(qc, {
      makeSocket: hub.makeSocket(hub.tab()),
    });
    clients.push(client);
    client.connect();
    await flush();
    const socket = hub.server.all()[0]!;
    socket.open();
    await flush();
    const stop = new QueryObserver(qc, {
      queryKey: queryKeyFor("rk", {}),
      enabled: false,
    }).subscribe(() => {});
    const rows = z.array(z.object({ id: z.string(), n: z.number() }));
    client.observe(
      "rk",
      {},
      undefined,
      { schema: rows },
      (row) => (row as { id: string }).id,
    );
    await flush();
    await marks(() =>
      socket.serverSend({
        kind: "sub-ack",
        key: "rk",
        params: {},
        value: [{ id: "a", n: 1 }],
        version: 1,
        epoch: "e",
      }),
    );
    const delta = (n: number, version: number) =>
      socket.serverSend({
        kind: "delta",
        key: "rk",
        params: {},
        upserts: [["a", { id: "a", n }]],
        deletes: [],
        version,
      });
    expect(await marks(() => delta(2, 2))).toBe(true);
    expect(await marks(() => delta(2, 3))).toBe(false);
    stop();
  });

  test("a value no reader holds marks nothing", async () => {
    const { send, stopReading } = await setup();
    await marks(() => send("a", "sub-ack"));
    stopReading();
    expect(await marks(() => send("b"))).toBe(false);
  });
});
