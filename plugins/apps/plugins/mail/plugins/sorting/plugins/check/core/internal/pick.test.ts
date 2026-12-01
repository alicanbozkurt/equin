import { describe, expect, test } from "bun:test";
import { pickSample, type PoolSort } from "./pick";
import { SAMPLE_PER_BUNDLE } from "./review";

const sort = (i: number, o: Partial<PoolSort> = {}): PoolSort => ({
  messageId: `m${i}`,
  bundle: "updates",
  needs: false,
  hasFact: false,
  ...o,
});

describe("pickSample", () => {
  test("every needs-you and fact message, then at most SAMPLE_PER_BUNDLE per bundle", () => {
    const pool = [
      ...Array.from({ length: 40 }, (_, i) => sort(i)),
      ...Array.from({ length: 3 }, (_, i) => sort(100 + i, { bundle: "code" })),
      sort(200, { needs: true }),
      sort(201, { hasFact: true }),
      sort(202, { needs: true, hasFact: true }),
    ];
    const picked = pickSample(pool);
    const by = (s: string) => picked.filter((p) => p.stratum === s);
    expect(
      by("needs")
        .map((p) => p.messageId)
        .sort(),
    ).toEqual(["m200", "m202"]);
    expect(by("fact").map((p) => p.messageId)).toEqual(["m201"]);
    expect(by("bundle")).toHaveLength(SAMPLE_PER_BUNDLE + 3);
  });

  test("the same pool gives the same sample, whatever its order", () => {
    const pool = Array.from({ length: 40 }, (_, i) => sort(i));
    const a = pickSample(pool)
      .map((p) => p.messageId)
      .sort();
    const b = pickSample([...pool].reverse())
      .map((p) => p.messageId)
      .sort();
    expect(a).toEqual(b);
  });
});
