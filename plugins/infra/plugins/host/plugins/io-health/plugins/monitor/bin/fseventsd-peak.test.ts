import { describe, expect, test } from "bun:test";
import { STUCK_RSS_MB, nextFseventsdPeak } from "./fseventsd-peak";

describe("fseventsd peak", () => {
  test("keeps the highest reading under one pid, and when it first crossed the stuck bar", () => {
    let p = nextFseventsdPeak(undefined, { pid: 7, rss_mb: 16 }, 100);
    expect(p).toEqual({ pid: 7, rss_mb: 16, at: 100, over_at: null });
    p = nextFseventsdPeak(p, { pid: 7, rss_mb: 300 }, 130);
    p = nextFseventsdPeak(p, { pid: 7, rss_mb: 4900 }, 160);
    // Compressed by the kernel: the reading falls, the peak and onset stay.
    p = nextFseventsdPeak(p, { pid: 7, rss_mb: 25 }, 190);
    expect(p).toEqual({ pid: 7, rss_mb: 4900, at: 160, over_at: 130 });
    expect(STUCK_RSS_MB).toBe(256);
  });

  test("a new pid (a restart) starts over, and so does fseventsd not running", () => {
    const stuck = { pid: 7, rss_mb: 4900, at: 160, over_at: 130 };
    expect(nextFseventsdPeak(stuck, { pid: 8, rss_mb: 11 }, 200)).toEqual({
      pid: 8,
      rss_mb: 11,
      at: 200,
      over_at: null,
    });
    expect(nextFseventsdPeak(stuck, undefined, 200)).toBeUndefined();
  });
});
