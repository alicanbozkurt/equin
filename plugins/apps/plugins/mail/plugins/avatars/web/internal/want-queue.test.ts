import { describe, expect, test } from "bun:test";
import { createWantQueue } from "./want-queue";

function harness(max = 3) {
  const sent: string[][] = [];
  const flushes: (() => void)[] = [];
  const q = createWantQueue({
    send: (a) => sent.push(a),
    max,
    schedule: (f) => flushes.push(f),
  });
  return { q, sent, flushes };
}

describe("createWantQueue", () => {
  test("addresses asked in one tick go out as one request", () => {
    const { q, sent, flushes } = harness();
    q.want("a@x.com");
    q.want("b@x.com");
    expect(flushes).toHaveLength(1);
    flushes[0]!();
    expect(sent).toEqual([["a@x.com", "b@x.com"]]);
  });

  test("an address is asked once per page life", () => {
    const { q, sent, flushes } = harness();
    q.want("a@x.com");
    flushes[0]!();
    q.want("a@x.com");
    expect(flushes).toHaveLength(1);
    expect(sent).toEqual([["a@x.com"]]);
  });

  test("a batch past the cap is split", () => {
    const { q, sent, flushes } = harness(2);
    for (const a of ["a@x", "b@x", "c@x", "d@x", "e@x"]) q.want(a);
    flushes[0]!();
    expect(sent).toEqual([["a@x", "b@x"], ["c@x", "d@x"], ["e@x"]]);
  });
});
