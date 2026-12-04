/**
 * One drain recomputes a resource's distinct tuples concurrently, at most
 * `DRAIN_TUPLE_CONCURRENCY` (the read gate's key share, 3) at a time: a shared
 * upstream change no longer delivers the Nth tuple after all N-1 before it
 * (attempt-work, main 2026-12-04: 5 tuples, last delivered 2.2 s after one
 * main advance), and one resource's flush still never fans out unbounded.
 */

import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { createHarness } from "./test-support";

const S = z.object({ n: z.number() });

function setup(ids: readonly string[], throwingPushes = 0) {
  const reported: Array<{ context: string; err: unknown }> = [];
  let pushesToThrow = 0;
  const h = createHarness({
    reportError: (context, err) => reported.push({ context, err }),
    // A step AFTER the load throws (a host hook): the loader's own failure is
    // caught per tuple, so only a throw past it reaches the drain's loop.
    onPush: () => {
      if (pushesToThrow > 0) {
        pushesToThrow--;
        throw new Error("onPush boom");
      }
    },
  });
  const up = h.runtime.defineExternalResource({
    key: "up",
    mode: "push",
    schema: S,
    loader: () => ({ n: 0 }),
  });
  let gated = false;
  let inFlight = 0;
  let peak = 0;
  const parked: Array<() => void> = [];
  const started: string[] = [];
  let loads = 0;
  h.runtime.defineResource({
    key: "down",
    mode: "push",
    schema: S,
    dependsOn: [{ resource: up, toSubscribed: true }],
    loader: async ({ id }: { id: string }) => {
      loads++;
      if (!gated) return { n: loads };
      started.push(id);
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise<void>((res) => parked.push(res));
      inFlight--;
      return { n: loads };
    },
  });
  return {
    h,
    up,
    arm: () => {
      gated = true;
      pushesToThrow = throwingPushes;
    },
    reported,
    started,
    parked,
    peak: () => peak,
    async subscribeAll() {
      for (const id of ids) await h.subscribe("down", { id });
    },
  };
}

const settle = async (h: ReturnType<typeof createHarness>) => {
  for (let i = 0; i < 4; i++) await h.tick();
};

describe("drainPendings: distinct tuples drain concurrently, bounded", () => {
  test("five tuples of one change start three at a time and all deliver", async () => {
    const ids = ["a", "b", "c", "d", "e"];
    const t = setup(ids);
    await t.subscribeAll();
    const before = t.h.pushesFor("down").length;
    t.arm();

    t.up.notify({ ref: "main" });
    await settle(t.h);
    // Three overlap (the bound), not one (the old serial loop), not five.
    expect(t.started.length).toBe(3);

    // Each settled tuple frees a place for the next one.
    t.parked.shift()!();
    await settle(t.h);
    expect(t.started.length).toBe(4);
    while (t.parked.length > 0) {
      t.parked.shift()!();
      await settle(t.h);
    }
    expect([...t.started].sort()).toEqual(ids);
    expect(t.peak()).toBe(3);
    const pushed = t.h.pushesFor("down").slice(before);
    expect(pushed.map((f) => (f.params as { id: string }).id).sort()).toEqual(
      ids,
    );
  });

  for (const throwing of [1, 2]) {
    test(`${throwing} tuple(s) throwing past the load hold back no other tuple, and the drain still fails loudly`, async () => {
      const ids = ["a", "b", "c", "d"];
      const t = setup(ids, throwing);
      await t.subscribeAll();
      const before = t.h.pushesFor("down").length;
      t.arm();

      t.up.notify({ ref: "main" });
      await settle(t.h);
      while (t.parked.length > 0) {
        t.parked.shift()!();
        await settle(t.h);
      }
      // The serial loop stopped at the first throw: the tuples after it were
      // never drained.
      expect([...t.started].sort()).toEqual(ids);
      const delivered = t.h
        .pushesFor("down")
        .slice(before)
        .map((f) => (f.params as { id: string }).id);
      expect([...new Set(delivered)].sort()).toEqual(ids);
      const errs = t.reported
        .map((r) => r.err)
        .filter((e) => {
          const inner = e instanceof AggregateError ? e.errors : [e];
          return inner.some(
            (x) => x instanceof Error && x.message === "onPush boom",
          );
        });
      expect(errs).toHaveLength(1);
      if (throwing > 1) {
        expect(errs[0]).toBeInstanceOf(AggregateError);
        expect((errs[0] as AggregateError).errors).toHaveLength(throwing);
      }
    });
  }
});
