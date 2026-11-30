import { describe, expect, test } from "bun:test";
import type { DayBucket } from "@plugins/infra/plugins/claude-cli/plugins/usage-ledger/core";
import { costSteps, usageLineOf } from "./cost-stretch";

const line = (
  timestamp: string,
  id: string,
  output: number,
  extra: Record<string, unknown> = {},
) =>
  JSON.stringify({
    type: "assistant",
    timestamp,
    requestId: `req-${id}`,
    message: {
      id,
      model: "test-model",
      usage: { input_tokens: 10, output_tokens: output },
    },
    ...extra,
  });

describe("usageLineOf", () => {
  test("reads a usage line, skips the rest", () => {
    expect(usageLineOf(line("2026-11-17T10:05:00.000Z", "m1", 5))?.t).toBe(
      Date.parse("2026-11-17T10:05:00.000Z"),
    );
    expect(usageLineOf('{"type":"user","message":{"content":"x"}}')).toBeNull();
    expect(usageLineOf('{"usage": torn')).toBeNull();
    expect(
      usageLineOf(JSON.stringify({ message: { usage: { output_tokens: 1 } } })),
    ).toBeNull();
  });
});

describe("costSteps", () => {
  const parse = (...texts: string[]) =>
    texts.map((t) => {
      const l = usageLineOf(t);
      if (!l) throw new Error(`not a usage line: ${t}`);
      return l;
    });
  const from = Date.parse("2026-11-17T10:00:00.000Z");
  const to = from + 3_600_000;
  // A stand-in price: one dollar per input or output token.
  const price = (b: DayBucket) =>
    b.model === "unpriced" ? null : b.input.below + b.output.below;
  const at = (iso: string) => Date.parse(iso);

  // An hourly row: the segment is the hour, holding `cost`.
  const hourly = (before: number, cost: number) => ({
    start: from,
    end: to,
    before,
    cost,
  });

  test("the ledger's row spread over the hour's lines, on top of the rows before it", () => {
    const main = parse(
      line("2026-11-17T09:59:59.000Z", "m0", 100),
      line("2026-11-17T10:01:00.000Z", "m1", 7),
      line("2026-11-17T10:30:00.000Z", "m2", 3),
      line("2026-11-17T11:00:00.000Z", "m3", 1),
    );
    // Transcript: 17 then 30 in the hour; the ledger counted 60 for it.
    const r = costSteps([main], hourly(5, 60), from, to, price);
    expect(r.atStart).toBe(5);
    expect(r.steps).toEqual([
      { t: at("2026-11-17T10:01:00.000Z"), costUsd: 5 + 60 * (17 / 30) },
      { t: at("2026-11-17T10:30:00.000Z"), costUsd: 5 + 60 },
    ]);
  });

  test("a day bucket is spread over its day, never counted again in its hours", () => {
    // The history import filed the day at 00:00: one row of 100 for the day.
    const day = {
      start: Date.parse("2026-11-17T00:00:00.000Z"),
      end: Date.parse("2026-11-20T00:00:00.000Z"),
      before: 7,
      cost: 100,
    };
    const main = parse(
      line("2026-11-17T08:00:00.000Z", "m0", 10), // 20
      line("2026-11-17T10:30:00.000Z", "m1", 20), // 30
      line("2026-11-17T15:00:00.000Z", "m2", 40), // 50
    );
    const r = costSteps([main], day, from, to, price);
    expect(r.atStart).toBe(7 + 100 * (20 / 100));
    expect(r.steps).toEqual([
      { t: at("2026-11-17T10:30:00.000Z"), costUsd: 7 + 100 * (50 / 100) },
    ]);
    // Never above the ledger's total.
    expect(
      Math.max(r.atStart, ...r.steps.map((s) => s.costUsd)),
    ).toBeLessThanOrEqual(107);
  });

  test("a segment with no priced line counts its whole row from its start", () => {
    const r = costSteps([], hourly(5, 60), from, to, price);
    expect(r).toEqual({ atStart: 65, steps: [], unpricedFrom: [] });
  });

  test("a sub-agent's lines count by their own instants, a copied line once", () => {
    const first = parse(line("2026-11-17T10:01:00.000Z", "m1", 7));
    // A resumed session's file copies the history before it.
    const resumed = parse(
      line("2026-11-17T10:01:00.000Z", "m1", 7),
      line("2026-11-17T10:20:00.000Z", "m3", 2),
    );
    const agent = parse(line("2026-11-17T10:05:00.000Z", "a1", 30));
    // Transcript 17, 57, 69 — the ledger agrees (69).
    expect(
      costSteps([first, resumed, agent], hourly(0, 69), from, to, price).steps,
    ).toEqual([
      { t: at("2026-11-17T10:01:00.000Z"), costUsd: 17 },
      { t: at("2026-11-17T10:05:00.000Z"), costUsd: 57 },
      { t: at("2026-11-17T10:20:00.000Z"), costUsd: 69 },
    ]);
  });

  test("a message begun before the hour stays the earlier hour's", () => {
    const main = parse(
      line("2026-11-17T09:59:59.000Z", "m0", 100),
      line("2026-11-17T10:00:01.000Z", "m0", 150),
      line("2026-11-17T10:02:00.000Z", "m1", 7),
    );
    expect(costSteps([main], hourly(5, 17), from, to, price).steps).toEqual([
      { t: at("2026-11-17T10:02:00.000Z"), costUsd: 5 + 17 },
    ]);
  });

  test("a message's later, larger line tops it up; a smaller one is no step", () => {
    const main = parse(
      line("2026-11-17T10:01:00.000Z", "m1", 7),
      line("2026-11-17T10:02:00.000Z", "m1", 3),
      line("2026-11-17T10:03:00.000Z", "m1", 9),
    );
    expect(costSteps([main], hourly(0, 19), from, to, price).steps).toEqual([
      { t: at("2026-11-17T10:01:00.000Z"), costUsd: 17 },
      { t: at("2026-11-17T10:03:00.000Z"), costUsd: 19 },
    ]);
  });

  test("an unpriced model is named from its first line, never priced as $0", () => {
    const main = parse(
      line("2026-11-17T10:01:00.000Z", "m1", 7),
      line("2026-11-17T10:04:00.000Z", "u1", 7, {}).replace(
        '"test-model"',
        '"unpriced"',
      ),
    );
    const { steps, unpricedFrom } = costSteps(
      [main],
      hourly(0, 17),
      from,
      to,
      price,
    );
    expect(steps).toEqual([{ t: at("2026-11-17T10:01:00.000Z"), costUsd: 17 }]);
    expect(unpricedFrom).toEqual([
      { model: "unpriced", t: at("2026-11-17T10:04:00.000Z") },
    ]);
  });
});
