/**
 * NotificationsClient's failing-read bookkeeping, on the REAL client over a
 * `createTransportHub()` and a real `QueryClient`:
 *
 *   - the sticky-error fix: a value-less `up-to-date` reply clears the tuple's
 *     query error WITHOUT writing its data (same reference, same
 *     `dataUpdatedAt`);
 *   - event-driven retry: `online` and `visibilitychange → visible` refetch only
 *     the queries currently in error — never a healthy one;
 *   - the report sink fires once per `(key, params)` failure episode, however
 *     many observers the query has and however many retries fail again, and
 *     re-arms once the error clears; a query this client does not subscribe to
 *     never reports;
 *   - `getFailingResources` lists exactly the failing tuples.
 *
 * Errors are driven the way they happen in the app: a query whose `queryFn`
 * rejects, refetched through a `QueryObserver` (the object `useQuery` uses).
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
import {
  createTransportHub,
  type FakeWebSocket,
} from "@plugins/primitives/plugins/networking/web/testing";
import { NotificationsClient } from "../notifications-client";
import {
  resourceErrorReportSink,
  type ResourceErrorInfo,
} from "../resource-error-reporter";
import { ResourceHttpError } from "../resource-http-errors";
import { isTerminalResourceError } from "../notifications-client";
import { armReadsForTest, ForcedReadFailure } from "../forced-read";
import { pendingMountSnapshot } from "../pending-mount-tracker";
import { toResourceError } from "../resource-error";

const schema = z.object({ status: z.string() });

const flush = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

describe("NotificationsClient — failing reads", () => {
  const clients: NotificationsClient[] = [];
  const unsubs: (() => void)[] = [];
  let reported: ResourceErrorInfo[] = [];

  async function setup(
    opts: {
      automated?: boolean;
      fetchImpl?: (
        ...args: Parameters<typeof fetch>
      ) => ReturnType<typeof fetch>;
    } = {},
  ): Promise<{
    hub: ReturnType<typeof createTransportHub>;
    qc: QueryClient;
    client: NotificationsClient;
    socket: FakeWebSocket;
  }> {
    const hub = createTransportHub();
    // No retry: one rejected queryFn sets the error at once.
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    const tab = hub.tab();
    const client = new NotificationsClient(qc, {
      makeSocket: hub.makeSocket(tab),
      automated: opts.automated ?? true,
      ...(opts.fetchImpl !== undefined ? { fetchImpl: opts.fetchImpl } : {}),
    });
    clients.push(client);
    client.connect();
    await flush();
    const socket = hub.server.all()[0]!;
    socket.open();
    await flush();
    return { hub, qc, client, socket };
  }

  /** Observe `key` with a `queryFn` the test scripts; returns the observer. */
  function watch(
    qc: QueryClient,
    key: string,
    queryFn: () => Promise<unknown>,
  ) {
    const observer = new QueryObserver(qc, {
      queryKey: [key],
      queryFn,
      enabled: false,
    });
    unsubs.push(observer.subscribe(() => {}));
    return observer;
  }

  async function subAck(
    socket: FakeWebSocket,
    key: string,
    version = 1,
  ): Promise<void> {
    socket.serverSend({
      kind: "sub-ack",
      key,
      params: {},
      value: { status: `${key}-v${version}` },
      version,
      epoch: "boot-1",
    });
    await flush();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    reported = [];
    resourceErrorReportSink.register((info) => reported.push(info));
  });

  afterEach(() => {
    armReadsForTest(null);
    for (const u of unsubs.splice(0)) u();
    for (const c of clients.splice(0)) c.destroy();
    resourceErrorReportSink.register(null);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  test("an up-to-date reply clears a sticky error without rewriting the data", async () => {
    const { hub, qc, client, socket } = await setup();
    client.observe("k", {}, undefined, { schema });
    await subAck(socket, "k");
    const observer = watch(qc, "k", () =>
      Promise.reject(new ResourceHttpError("k", 500, "loader-failed")),
    );
    await observer.refetch();
    const before = qc.getQueryState(["k"])!;
    expect(before.error).toBeInstanceOf(ResourceHttpError);
    const data = qc.getQueryData(["k"]);

    // Reconnect within the same boot: the replay is answered `up-to-date`.
    socket.serverClose();
    await vi.advanceTimersByTimeAsync(500);
    const socket2 = hub.server.all().find((s) => s.readyState === 0)!;
    socket2.open();
    await flush();
    socket2.serverSend({
      kind: "up-to-date-batch",
      epoch: "boot-1",
      entries: [{ key: "k", params: {}, version: 1 }],
    });
    await flush();

    const after = qc.getQueryState(["k"])!;
    expect(after.error).toBeNull();
    expect(after.status).toBe("success");
    // No data write: the same value, never re-stamped.
    expect(qc.getQueryData(["k"])).toBe(data);
    expect(after.dataUpdatedAt).toBe(before.dataUpdatedAt);
    expect(client.getFailingResources()).toEqual([]);
  });

  test("online and visible refetch only the reads in error", async () => {
    const { qc, client, socket } = await setup();
    client.observe("bad", {}, undefined, { schema });
    client.observe("good", {}, undefined, { schema });
    await subAck(socket, "bad");
    await subAck(socket, "good");
    const badFn = vi.fn(() => Promise.reject(new TypeError("offline")));
    const goodFn = vi.fn(() => Promise.resolve({ status: "fine" }));
    const bad = watch(qc, "bad", badFn);
    watch(qc, "good", goodFn);
    await bad.refetch();
    expect(badFn).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event("online"));
    await flush();
    expect(badFn).toHaveBeenCalledTimes(2);
    expect(goodFn).not.toHaveBeenCalled();

    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    expect(badFn).toHaveBeenCalledTimes(2); // hidden: nothing to do

    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    expect(badFn).toHaveBeenCalledTimes(3);
    expect(goodFn).not.toHaveBeenCalled();
  });

  test("a retry that succeeds clears the failure", async () => {
    const { qc, client, socket } = await setup();
    client.observe("k", {}, undefined, { schema });
    await subAck(socket, "k");
    let fail = true;
    const observer = watch(qc, "k", () =>
      fail
        ? Promise.reject(new TypeError("offline"))
        : Promise.resolve({ status: "back" }),
    );
    await observer.refetch();
    expect(client.getFailingResources()).toHaveLength(1);
    fail = false;
    window.dispatchEvent(new Event("online"));
    await flush();
    expect(qc.getQueryState(["k"])!.error).toBeNull();
    expect(client.getFailingResources()).toEqual([]);
  });

  test("the sink fires once per failure episode, however many observers, and re-arms after it clears", async () => {
    const { qc, client, socket } = await setup();
    client.observe("k", {}, undefined, { schema });
    await subAck(socket, "k");
    const fn = () =>
      Promise.reject(new ResourceHttpError("k", 500, "loader-failed"));
    const a = watch(qc, "k", fn);
    watch(qc, "k", fn);
    watch(qc, "k", fn);

    await a.refetch();
    expect(reported).toHaveLength(1);
    expect(reported[0]!.key).toBe("k");
    expect(reported[0]!.error.kind).toBe("loader-failed");

    // Fails again: the same episode, not a new report.
    await a.refetch();
    expect(reported).toHaveLength(1);
    expect(client.getFailingResources()).toHaveLength(1);

    // A push heals it (RQ's success action resets the error)…
    await subAck(socket, "k", 2);
    expect(client.getFailingResources()).toEqual([]);
    // …so the next failure is a new episode.
    await a.refetch();
    expect(reported).toHaveLength(2);
  });

  test("a query this client does not subscribe to never reports", async () => {
    const { qc, client } = await setup();
    const observer = watch(qc, "not-a-resource", () =>
      Promise.reject(new Error("endpoint failure")),
    );
    await observer.refetch();
    expect(reported).toEqual([]);
    expect(client.getFailingResources()).toEqual([]);
  });

  test("a forced failure is drawn and counted as one, but never reported", async () => {
    const { qc, client, socket } = await setup();
    client.observe("k", {}, undefined, { schema });
    await subAck(socket, "k");
    watch(qc, "k", () => Promise.resolve({ status: "x" }));

    client.forceRead("k", undefined, "error");
    const error = qc.getQueryState(["k"])!.error;
    expect(error).toBeInstanceOf(ForcedReadFailure);
    expect(toResourceError(error).kind).toBe("loader-failed");
    expect(client.getFailingResources()).toHaveLength(1);
    expect(reported).toEqual([]);

    // Pinned for the page's life: a push does not put the value back, nor
    // does a refetch read it (the forced failure again, never retried).
    await subAck(socket, "k", 2);
    expect(qc.getQueryState(["k"])!.error).toBeInstanceOf(ForcedReadFailure);
    expect(client.getFailingResources()).toHaveLength(1);
    await expect(
      client.fetchOverHttp("k", {}, undefined, { schema }, "fallback"),
    ).rejects.toBeInstanceOf(ForcedReadFailure);
    expect(isTerminalResourceError(new ForcedReadFailure())).toBe(true);
    expect(reported).toEqual([]);

    // A real failure of another read still reports.
    client.observe("other", {}, undefined, { schema });
    const real = watch(qc, "other", () =>
      Promise.reject(new ResourceHttpError("other", 500, "loader-failed")),
    );
    await real.refetch();
    expect(reported).toHaveLength(1);
  });

  test("an armed loading read stays pending: no answer, push or HTTP read fills it", async () => {
    armReadsForTest([{ key: "held", to: "loading" }]);
    const { qc, client, socket } = await setup();
    const forcedBefore = pendingMountSnapshot().forcedTotal;
    client.observe("held", { id: "a" }, undefined, { schema });
    expect(pendingMountSnapshot().forcedTotal).toBe(forcedBefore + 1);
    // Every tuple of the key (the spec names no params), each noted once.
    client.observe("held", { id: "a" }, undefined, { schema });
    expect(pendingMountSnapshot().forcedTotal).toBe(forcedBefore + 1);

    socket.serverSend({
      kind: "sub-ack",
      key: "held",
      params: { id: "a" },
      value: { status: "real" },
      version: 1,
      epoch: "boot-1",
    });
    socket.serverSend({
      kind: "update",
      key: "held",
      params: { id: "a" },
      value: { status: "pushed" },
      version: 2,
    });
    await flush();
    const state = qc.getQueryState(["held", { id: "a" }])!;
    expect(state.status).toBe("pending");
    expect(state.data).toBeUndefined();

    // An HTTP read of it never settles (and never asks the server).
    let settled = false;
    void client
      .fetchOverHttp("held", { id: "a" }, undefined, { schema }, "fallback")
      .then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(settled).toBe(false);
    expect(qc.getQueryState(["held", { id: "a" }])!.data).toBeUndefined();
    expect(reported).toEqual([]);

    // Another key is untouched.
    client.observe("free", {}, undefined, { schema });
    await subAck(socket, "free");
    expect(qc.getQueryData(["free"])).toEqual({ status: "free-v1" });
  });

  test("an armed error read is drawn as a forced failure at once, counted, never reported", async () => {
    armReadsForTest([{ key: "broken", params: { id: "b" }, to: "error" }]);
    const { qc, client, socket } = await setup();
    client.observe("broken", { id: "b" }, undefined, { schema });
    const error = qc.getQueryState(["broken", { id: "b" }])!.error;
    expect(error).toBeInstanceOf(ForcedReadFailure);
    expect(toResourceError(error).kind).toBe("loader-failed");
    expect(client.getFailingResources()).toHaveLength(1);
    expect(reported).toEqual([]);

    // The answer the server sends does not heal it.
    socket.serverSend({
      kind: "sub-ack",
      key: "broken",
      params: { id: "b" },
      value: { status: "real" },
      version: 1,
      epoch: "boot-1",
    });
    await flush();
    expect(qc.getQueryState(["broken", { id: "b" }])!.error).toBeInstanceOf(
      ForcedReadFailure,
    );

    // A spec naming params reaches that tuple only.
    client.observe("broken", { id: "other" }, undefined, { schema });
    socket.serverSend({
      kind: "sub-ack",
      key: "broken",
      params: { id: "other" },
      value: { status: "fine" },
      version: 1,
      epoch: "boot-1",
    });
    await flush();
    expect(qc.getQueryData(["broken", { id: "other" }])).toEqual({
      status: "fine",
    });
    expect(reported).toEqual([]);
  });

  test("a read under params is forced by its key alone when it is the only one drawn", async () => {
    const { qc, client } = await setup();
    // A read held in the cache and drawn (it has an observer).
    const draw = (set: string) => {
      const queryKey = ["p", { set }];
      qc.setQueryData(queryKey, { status: set });
      const observer = new QueryObserver(qc, {
        queryKey,
        queryFn: () => Promise.resolve({ status: set }),
        enabled: false,
      });
      unsubs.push(observer.subscribe(() => {}));
    };
    draw("a,b");
    // A read nothing draws any more is not a candidate.
    qc.setQueryData(["p", { set: "left-behind" }], { status: "old" });

    client.forceRead("p", undefined, "loading");
    expect(qc.getQueryState(["p", { set: "a,b" }])!.status).toBe("pending");
    expect(qc.getQueryState(["p", { set: "left-behind" }])!.status).toBe(
      "success",
    );

    // Two drawn reads of the key: the script has to say which.
    draw("c");
    expect(() => client.forceRead("p", {}, "loading")).toThrow(
      /holds 2 cached reads of p/,
    );
    client.forceRead("p", { set: "c" }, "error");
    expect(qc.getQueryState(["p", { set: "c" }])!.status).toBe("error");
  });

  test("forcing a read the page does not hold throws", async () => {
    const { client } = await setup();
    expect(() => client.forceRead("absent", undefined, "loading")).toThrow(
      /holds no cached read of absent/,
    );
  });

  test("a visitor's page cannot force a read", async () => {
    const { client, socket } = await setup({ automated: false });
    client.observe("k", {}, undefined, { schema });
    await subAck(socket, "k");
    expect(() => client.forceRead("k", undefined, "error")).toThrow(
      /only an automated page/,
    );
  });

  test("an event read of a forced tuple answers the forced failure, observed or only armed, and reports nothing", async () => {
    armReadsForTest([{ key: "armed-only", to: "error" }]);
    const fetchImpl = vi.fn(() => Promise.reject(new TypeError("no network")));
    const { client, socket } = await setup({ fetchImpl });
    client.observe("k", {}, undefined, { schema });
    await subAck(socket, "k");
    client.forceRead("k", undefined, "error");

    const observed = await client
      .readOnce("k", {}, undefined, { schema }, false)
      .catch((err: unknown) => err);
    expect(observed).toMatchObject({ kind: "loader-failed" });
    expect((observed as { cause: unknown }).cause).toBeInstanceOf(
      ForcedReadFailure,
    );
    // Never mounted on this page, armed all the same.
    const armed = await client
      .readOnce("armed-only", { id: "x" }, undefined, { schema }, false)
      .catch((err: unknown) => err);
    expect((armed as { cause: unknown }).cause).toBeInstanceOf(
      ForcedReadFailure,
    );
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(reported).toEqual([]);
  });

  test("a read forced while its HTTP read is in flight answers the forced state, even if the read fails", async () => {
    let fail: (err: unknown) => void = () => undefined;
    const fetchImpl = vi.fn(
      () =>
        new Promise<Response>((_, reject) => {
          fail = reject;
        }),
    );
    const { qc, client } = await setup({ fetchImpl });
    client.observe("k", {}, undefined, { schema });
    qc.setQueryData(["k"], { status: "held" });
    const read = client
      .fetchOverHttp("k", {}, undefined, { schema }, "fallback")
      .catch((err: unknown) => err);
    await flush();
    client.forceRead("k", undefined, "error");
    fail(new TypeError("network down"));
    expect(await read).toBeInstanceOf(ForcedReadFailure);
  });
});
