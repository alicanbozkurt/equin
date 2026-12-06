import { describe, expect, test } from "bun:test";
import { refusalKeyOf, refusalKindOf } from "./key";
import type { RefusalLine } from "./line";
import { judgeRefusal, normalBusyHour, WARMUP_MS } from "./rule";
import { RefusalWatch } from "./watch";

const H = 60 * 60 * 1000;
const T0 = Date.UTC(2026, 10, 26, 0, 0);

function line(over: Partial<RefusalLine> = {}): RefusalLine {
  return {
    route: "POST /api/github-events/deliveries",
    method: "POST",
    path: "/api/github-events/deliveries",
    status: 401,
    message: "signature does not match any forwarder's secret",
    ...over,
  };
}

const ANALYTICS = line({
  route: "POST /api/analytics/collect",
  path: "/api/analytics/collect",
  status: 403,
  message:
    '{"reason":"agent-write-refused","route":"POST /api/analytics/collect","message":"main is read-only',
});

describe("refusalKeyOf", () => {
  test("names the kind a JSON body gives, even cut mid-body", () => {
    expect(
      refusalKindOf(
        '{"reason":"refused","code":"missing","detail":"No such fi',
      ),
    ).toBe("refused/missing");
    expect(
      refusalKindOf('{"jsonrpc":"2.0","error":{"code":-32000,"message":"Bad'),
    ).toBe("-32000");
    expect(refusalKindOf("Not found")).toBeNull();
    expect(refusalKindOf(null)).toBeNull();
  });

  test("a live-state read is keyed by its resource; an unmatched path by its first two segments", () => {
    expect(
      refusalKeyOf(
        line({
          route: "GET /api/resources/:key",
          method: "GET",
          path: "/api/resources/files.computer.stat",
          status: 422,
          message: '{"reason":"refused","code":"missing"}',
        }),
      ).key,
    ).toBe("422 GET /api/resources/files.computer.stat [refused/missing]");
    expect(
      refusalKeyOf(
        line({
          route: null,
          method: "GET",
          path: "/api/mcp/conv-1-a",
          status: 404,
          message: "Not found",
        }),
      ).key,
    ).toBe("404 GET (unmatched) /api/mcp");
  });
});

describe("judgeRefusal", () => {
  const base = {
    now: T0 + 2 * WARMUP_MS,
    watchingSince: T0,
    windowCount: 1,
    baselineHours: [],
    episodeUntil: null,
  };

  test("a key never seen is new once warm, not during the warm-up", () => {
    expect(judgeRefusal({ ...base, keyLastSeen: null }).finding).toEqual({
      trigger: "new",
    });
    expect(
      judgeRefusal({ ...base, now: T0 + WARMUP_MS - 1, keyLastSeen: null })
        .finding,
    ).toBeNull();
  });

  test("a named kind already given on another route is not new", () => {
    expect(
      judgeRefusal({ ...base, keyLastSeen: null, kindLastSeen: base.now - H })
        .finding,
    ).toBeNull();
    expect(
      judgeRefusal({ ...base, keyLastSeen: null, kindLastSeen: null }).finding,
    ).toEqual({ trigger: "new" });
  });

  test("unusual at max(20, 4 × the 95th-percentile hour)", () => {
    // 47 covered hours (base.now is 48 h after counting began, minus the
    // window's hour): rank floor(0.05 × 47) = 2 → the third-busiest hour.
    const hours = [100, 90, 10, 9, 3];
    expect(normalBusyHour(hours, 47)).toBe(10);
    expect(normalBusyHour([5], 168)).toBe(0);
    const seen = { ...base, keyLastSeen: base.now - H, baselineHours: hours };
    expect(judgeRefusal({ ...seen, windowCount: 39 }).finding).toBeNull();
    expect(judgeRefusal({ ...seen, windowCount: 40 }).finding).toEqual({
      trigger: "unusual",
      threshold: 40,
      normalBusyHour: 10,
    });
    expect(
      judgeRefusal({ ...seen, baselineHours: [1], windowCount: 20 }).finding
        ?.trigger,
    ).toBe("unusual");
  });

  test("nothing more inside an open episode, which each finding extends", () => {
    const r = judgeRefusal({
      ...base,
      keyLastSeen: null,
      episodeUntil: base.now + 1,
    });
    expect(r.finding).toBeNull();
    expect(r.episodeUntil).toBe(base.now + H);
  });
});

describe("RefusalWatch", () => {
  test("warm-up, then one report per new key, steady keys stay quiet", () => {
    const w = new RefusalWatch();
    const findings: string[] = [];
    for (let h = 0; h < 72; h++) {
      for (let i = 0; i < 30; i++) {
        const o = w.observe(ANALYTICS, T0 + h * H + i * 60_000);
        if (o.finding) findings.push(`${h} ${o.finding.trigger} ${o.key.key}`);
      }
    }
    // The 401 at hour 30 is new; three more in the same minute are its episode.
    for (let i = 0; i < 4; i++) {
      const o = w.observe(line(), T0 + 30 * H + 45 * 60_000 + i);
      if (o.finding) findings.push(`30 ${o.finding.trigger} ${o.key.key}`);
    }
    expect(findings).toEqual(["30 new 401 POST /api/github-events/deliveries"]);
  });

  test("a surge far above a key's normal hours is reported once", () => {
    const w = new RefusalWatch();
    const t = (h: number, m: number) => T0 + h * H + m * 60_000;
    for (let h = 0; h < 48; h++)
      for (let i = 0; i < 5; i++) w.observe(ANALYTICS, t(h, i * 10));
    const findings: string[] = [];
    for (let i = 0; i < 200; i++) {
      const o = w.observe(ANALYTICS, t(48, 0) + i * 1000);
      if (o.finding) findings.push(`${i} ${o.finding.trigger}`);
    }
    // Normal busy hour 5 → threshold max(20, 4 × 5) = 20; the window
    // already holds hour 47's 4 refusals after 47:00, so the 16th reaches it.
    expect(findings).toEqual(["15 unusual"]);
  });

  test("hydrated state carries the warm-up and the history", () => {
    const w = new RefusalWatch();
    w.observe(ANALYTICS, T0);
    const { keys, hourDeltas } = w.takeChanges();
    expect(hourDeltas).toEqual([{ key: keys[0]!.key, hour: T0, count: 1 }]);
    const again = new RefusalWatch({ since: T0, keys, hours: hourDeltas });
    expect(again.since).toBe(T0);
    expect(again.observe(ANALYTICS, T0 + 2 * WARMUP_MS).finding).toBeNull();
    expect(again.observe(line(), T0 + 2 * WARMUP_MS).finding).toEqual({
      trigger: "new",
    });
  });

  test("a past storm does not hide its recurrence", () => {
    const w = new RefusalWatch();
    const t = (h: number, m: number) => T0 + h * H + m * 60_000;
    const found: number[] = [];
    // 5 an hour for 3 days, a 3-hour storm of 300/h at hour 72, then quiet.
    for (let h = 0; h < 120; h++) {
      const n = h >= 72 && h < 75 ? 300 : 5;
      for (let i = 0; i < n; i++) {
        const o = w.observe(ANALYTICS, t(h, (i * 60) / n));
        if (o.finding) found.push(h);
      }
    }
    // The same storm again a day later.
    for (let i = 0; i < 300; i++) {
      const o = w.observe(ANALYTICS, t(120, (i * 60) / 300));
      if (o.finding) found.push(120);
    }
    expect(found).toEqual([72, 120]);
  });

  test("a failed write's changes are taken again, as increments", () => {
    const w = new RefusalWatch();
    w.observe(ANALYTICS, T0);
    const failed = w.takeChanges();
    w.observe(ANALYTICS, T0 + 1);
    w.restoreChanges(failed);
    expect(w.takeChanges().hourDeltas).toEqual([
      { key: failed.keys[0]!.key, hour: T0, count: 2 },
    ]);
  });
});

describe("keys from what a caller chooses", () => {
  test("a visitor's paths key on the route alone", () => {
    const visitor = { principal: "visitor" } as const;
    expect(
      refusalKeyOf(
        line({
          route: null,
          method: "GET",
          path: "/wp-admin/x",
          status: 404,
          message: "Not found",
          caller: visitor,
        }),
      ).key,
    ).toBe("404 GET (unmatched)");
    expect(
      refusalKeyOf(
        line({
          route: "GET /api/resources/:key",
          method: "GET",
          path: "/api/resources/nope",
          status: 404,
          message: '{"reason":"unknown-key"}',
          caller: visitor,
        }),
      ).key,
    ).toBe("404 GET /api/resources/:key [unknown-key]");
  });

  test("a kind is a name, never a message with an id", () => {
    expect(refusalKindOf('{"error":"No such task t-123"}')).toBeNull();
    expect(
      refusalKindOf(
        '{"error":"Validation failed","issues":[{"code":"custom"}]}',
      ),
    ).toBe("Validation failed");
  });
});
