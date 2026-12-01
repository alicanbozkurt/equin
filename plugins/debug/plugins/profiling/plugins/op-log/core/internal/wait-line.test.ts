import { describe, expect, test } from "bun:test";
import {
  linePosition,
  linePositionText,
  waitersAhead,
  waitLineOf,
  yieldsTo,
  type LineOp,
} from "./wait-line";

const at = (s: number): string =>
  new Date(1_800_000_000_000 + s * 1000).toISOString();
const op = (
  kind: LineOp["kind"],
  wait: NonNullable<LineOp["openWait"]>["kind"] | null,
  startedS: number,
  lane: LineOp["lane"] = "background",
  priority?: "normal" | "low",
  promotedS?: number,
): LineOp => ({
  kind,
  lane,
  openWait: wait
    ? {
        kind: wait,
        startedAt: at(startedS),
        ...(priority === undefined ? {} : { priority }),
        ...(promotedS === undefined ? {} : { promotedAt: at(promotedS) }),
      }
    : null,
});

describe("waitersAhead", () => {
  test("counts the ops of the same line that started waiting earlier", () => {
    const a = op("build", "host-grant", 1);
    const b = op("check", "host-grant", 2);
    const c = op("test", "host-grant", 3);
    const all = [c, a, b];
    expect(waitersAhead(a, all)).toBe(0);
    expect(waitersAhead(b, all)).toBe(1);
    expect(waitersAhead(c, all)).toBe(2);
  });

  test("other lines do not count: another lane, the e2e pool, another wait", () => {
    const me = op("build", "host-grant", 10);
    const all = [
      me,
      op("build", "host-grant", 1, "interactive"),
      op("e2e", "host-grant", 2),
      op("push", "push-mutex", 3),
      op("build", null, 4),
    ];
    expect(waitersAhead(me, all)).toBe(0);
  });

  test("a wait that is no first-come line has no position", () => {
    expect(waitersAhead(op("build", "build-lock", 1), [])).toBeNull();
    expect(waitersAhead(op("check", "in-flight", 1), [])).toBeNull();
    expect(waitersAhead(op("build", null, 1), [])).toBeNull();
    expect(waitLineOf(op("push", "push-mutex", 1))).toBe("push-mutex");
  });
});

describe("priority classes", () => {
  // 2026-12-01 (task-1796149454-inf5k0): a sidequest test read "next in line"
  // for an hour while later main-track ops took every freed slot.
  test("a low op is placed among low ops only, and told how many normal ops go first", () => {
    const low = op("test", "host-grant", 1, "background", "low");
    const all = [
      low,
      op("build", "host-grant", 5, "background", "normal"),
      op("check", "host-grant", 6, "interactive", "normal"),
      op("test", "host-grant", 7),
      op("test", "host-grant", 8, "background", "low"),
      op("e2e", "host-grant", 9, "background", "normal"),
    ];
    expect(waitersAhead(low, all)).toBe(0);
    // Every lane of the cpu pool counts (the demand gate is per pool); the
    // e2e pool and a later low op do not.
    expect(yieldsTo(low, all)).toEqual({
      promoted: false,
      normalWaiting: 3,
    });
    // A normal op is not placed behind a low one that queued earlier.
    expect(waitersAhead(all[1] as LineOp, all)).toBe(0);
    expect(yieldsTo(all[1] as LineOp, all)).toBeNull();
  });

  test("a promoted low op counts as a normal one for the low ops behind it", () => {
    const promoted = op("test", "host-grant", 1, "background", "low", 900);
    const later = op("build", "host-grant", 2, "background", "low");
    expect(yieldsTo(promoted, [promoted, later])).toEqual({
      promoted: true,
      since: at(900),
    });
    expect(yieldsTo(later, [promoted, later])).toMatchObject({
      normalWaiting: 1,
    });
  });
});

describe("linePositionText", () => {
  const plain = (ahead: number | null) => ({ ahead, yields: null });
  test("reads as a place in line", () => {
    expect(linePositionText(null)).toBe("");
    expect(linePositionText(plain(null))).toBe("");
    expect(linePositionText(plain(0))).toBe(" · next in line");
    expect(linePositionText(plain(1))).toBe(" · 2nd in line");
    expect(linePositionText(plain(2))).toBe(" · 3rd in line");
    expect(linePositionText(plain(3))).toBe(" · 4th in line");
    expect(linePositionText(plain(10))).toBe(" · 11th in line");
    expect(linePositionText(plain(20))).toBe(" · 21st in line");
  });

  test("a low op says what it yields to, and until when", () => {
    const low = op("test", "host-grant", 1, "background", "low");
    const all = [low, op("build", "host-grant", 5)];
    expect(linePositionText(linePosition(low, all))).toBe(
      " · next in line of the low-priority ops; 1 main-track op waiting goes first until its low-priority wait runs out, then it competes with them",
    );
    const promoted = op("test", "host-grant", 1, "background", "low", 900);
    expect(linePositionText(linePosition(promoted, [promoted]))).toBe(
      " · next in line of the low-priority ops, competing with main-track ops since 08:15 UTC",
    );
  });
});
