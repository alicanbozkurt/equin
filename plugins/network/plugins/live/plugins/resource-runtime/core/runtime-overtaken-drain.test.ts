/**
 * Overtaken drains — a push drain never ships a read that a newer notify for
 * the same tuple overtook (`handOverOvertaken`).
 *
 * The 2026-12-03 Mail bounce: "Done all" (and its Undo) folded the rows out,
 * then for ONE frame they came back, then went again. A drain of the Inbox
 * window was reading when the write landed; the write's endpoint notified —
 * the notify merged into a NEW pending, the drain had taken the old one — and
 * answered, so the page acked its prediction. Then the drain shipped its
 * pre-write read, which the page took as the server's answer to the write,
 * until the next drain (the write's own notify) shipped it again. The
 * `notBefore` floor (runtime-stale-flight.test.ts) does not cover it: it
 * refuses flights older than the notifies a drain TOOK, not ones that arrive
 * after.
 *
 * Every loader here captures its value at invocation and parks after
 * (`snapshotControllable`'s model of a SELECT that already ran): a loader that
 * reads at release time would return the post-write value and could not tell
 * the buggy runtime from the fixed one.
 */
import { describe, expect, test } from "bun:test";
import { z } from "zod";
import type { ResourceParams } from "./runtime";
import {
  createHarness,
  makeClientView,
  snapshotControllable,
  tick,
  type RecordedFrame,
} from "./test-support";
import { withFakeClock } from "./testing/fake-clock";
import { defineRoutedTable } from "./testing/routed-fixture";

interface Row {
  id: string;
  n: number;
}
const rowsSchema = z.array(z.object({ id: z.string(), n: z.number() }));
const keyOf = (r: unknown) => (r as Row).id;

const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await tick();
};

/** Every value a frame of `key` carried for row `id` (sub-acks excluded). */
function shippedN(frames: readonly RecordedFrame[], id: string): number[] {
  const out: number[] = [];
  for (const f of frames) {
    if (f.kind === "delta") {
      for (const [rid, row] of (f.upserts ?? []) as [string, Row][])
        if (rid === id) out.push(row.n);
    } else if (f.kind === "update") {
      for (const row of (f.value ?? []) as Row[])
        if (row.id === id) out.push(row.n);
    }
  }
  return out;
}

/** An external keyed point set (the Mail shape: `notify` re-reads its tuple FULL). */
function externalPoint() {
  const ctl = snapshotControllable<Row[]>([{ id: "a", n: 1 }]);
  const overtaken: string[] = [];
  const h = createHarness({ onOvertakenDrain: (k) => overtaken.push(k) });
  const idsOf = (p: ResourceParams): string[] =>
    p.ids === undefined || p.ids === "" ? [] : p.ids.split(",");
  const resource = h.runtime.defineExternalResource(
    {
      key: "ext",
      schema: rowsSchema,
      keyed: { keyOf },
      validateParams: () => {},
    },
    {
      membership: { kind: "point", idsOf },
      loader: async (p) => {
        const ids = idsOf(p);
        return (await ctl.loader()).filter((r) => ids.includes(r.id));
      },
    },
  );
  return { h, ctl, resource, overtaken };
}

describe("an overtaken drain hands its change over", () => {
  test("external keyed tuple: the read a write's notify overtook is never shipped — the next drain ships the write", async () => {
    const { h, ctl, resource, overtaken } = externalPoint();
    await h.subscribe("ext", { ids: "a" });

    // A background change: its drain reads n=2 and parks.
    ctl.block();
    ctl.setValue([{ id: "a", n: 2 }]);
    resource.notify({ ids: "a" });
    await settle();

    // The write lands and its endpoint notifies (then answers: the page acks).
    ctl.setValue([{ id: "a", n: 3 }]);
    resource.notify({ ids: "a" });
    await tick();

    ctl.release();
    await settle();

    // Pre-fix: [2, 3] — n=2 shipped after the write's answer (the bounce).
    expect(shippedN(h.pushesFor("ext"), "a")).toEqual([3]);
    expect(overtaken).toEqual(["ext"]);
    const cv = makeClientView(keyOf);
    cv.applyAll(h.framesFor(0));
    expect(cv.value).toEqual([{ id: "a", n: 3 }]);
  });

  test("a notify that landed before the read began does not hold it back", async () => {
    const { h, ctl, resource, overtaken } = externalPoint();
    await h.subscribe("ext", { ids: "a" });
    ctl.setValue([{ id: "a", n: 2 }]);
    resource.notify({ ids: "a" });
    await settle();
    expect(shippedN(h.pushesFor("ext"), "a")).toEqual([2]);
    expect(overtaken).toEqual([]);
  });

  test("push (non-keyed) value: same rule", async () => {
    const ctl = snapshotControllable<number>(1);
    const overtaken: string[] = [];
    const h = createHarness({ onOvertakenDrain: (k) => overtaken.push(k) });
    const r = h.runtime.defineExternalResource({
      key: "v",
      mode: "push",
      schema: z.number(),
      loader: ctl.loader,
    });
    await h.subscribe("v", {});

    ctl.block();
    ctl.setValue(2);
    r.notify();
    await settle();
    ctl.setValue(3);
    r.notify();
    await tick();
    ctl.release();
    await settle();

    const values = h
      .pushesFor("v")
      .filter((f) => f.kind === "update")
      .map((f) => f.value);
    expect(values).toEqual([3]);
    expect(overtaken).toEqual(["v"]);
  });

  test("routed scoped refill: a scoped drain overtaken by a change to its tuple ships nothing stale", async () => {
    let rows: Row[] = [
      { id: "a", n: 1 },
      { id: "b", n: 1 },
    ];
    let gate: Promise<void> = Promise.resolve();
    let open = (): void => {};
    const overtaken: string[] = [];
    const h = createHarness({ onOvertakenDrain: (k) => overtaken.push(k) });
    const s = defineRoutedTable<Row>(h, {
      key: "s",
      table: "s_table",
      membership: "alias",
      schema: rowsSchema,
      orderOf: async () => rows.map((r) => r.id),
      loader: async (_p, c) => {
        // The SELECT runs here, before the park.
        const captured = c
          ? rows.filter((r) => c.affectedIds.includes(r.id))
          : rows;
        await gate;
        return captured;
      },
    });
    await h.subscribe("s", {});

    gate = new Promise((res) => (open = res));
    // A background change to b, whose scoped refill also reads a (pre-write).
    rows = [
      { id: "a", n: 1 },
      { id: "b", n: 2 },
    ];
    s.feed("U", ["a", "b"]);
    await settle();
    // The write to a.
    rows = [
      { id: "a", n: 9 },
      { id: "b", n: 2 },
    ];
    s.feed("U", ["a"]);
    await tick();
    gate = Promise.resolve();
    open();
    await settle();

    // Pre-fix: a=1 re-shipped after the write was heard.
    expect(shippedN(h.pushesFor("s"), "a")).toEqual([9]);
    expect(shippedN(h.pushesFor("s"), "b")).toEqual([2]);
    expect(overtaken).toEqual(["s"]);
    const cv = makeClientView(keyOf);
    cv.applyAll(h.framesFor(0));
    expect(cv.value).toEqual(rows);
  });

  test("liveness: a tuple overtaken on every read still ships once the hold bound passed", () =>
    withFakeClock(async (clock) => {
      const { h, ctl, resource, overtaken } = externalPoint();
      await h.subscribe("ext", { ids: "a" });

      ctl.block();
      ctl.setValue([{ id: "a", n: 1 }]);
      resource.notify({ ids: "a" });
      await settle(); // a read parks
      // Every read is overtaken by the next change, 500 ms apart.
      for (let n = 2; n <= 7; n++) {
        await clock.advance(500);
        ctl.setValue([{ id: "a", n }]);
        resource.notify({ ids: "a" });
        await tick();
        ctl.release(); // the parked read returns — overtaken
        ctl.block(); // …and the next drain's read parks
        await settle();
      }
      // Held back for the first reads, then shipped although overtaken: the
      // change waited at most the bound (2 s) plus one read, never forever.
      const shipped = shippedN(h.pushesFor("ext"), "a");
      expect(shipped.length).toBeGreaterThan(0);
      expect(overtaken.length).toBeGreaterThan(0);
      ctl.release();
      await settle();
      const cv = makeClientView(keyOf);
      cv.applyAll(h.framesFor(0));
      expect(cv.value).toEqual([{ id: "a", n: 7 }]);
    }));
});
