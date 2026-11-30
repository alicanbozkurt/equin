import { describe, expect, test } from "bun:test";
import { createDateFormatter } from "@plugins/fields/plugins/date/plugins/format/core/testing";
import { describeWhen } from "./when";

const fmt = createDateFormatter({
  clock: "h23",
  dateOrder: "mdy",
  numericDate: "ymd",
});

describe("describeWhen", () => {
  test("an all-day event's end is exclusive", () => {
    const day = (d: number) =>
      ({ kind: "date", date: { year: 2026, month: 12, day: d } }) as const;
    expect(describeWhen(day(24), day(25), fmt, "UTC").primary).toBe(
      "Thu, Dec 24, 2026 · All day",
    );
    expect(describeWhen(day(24), day(26), fmt, "UTC").primary).toBe(
      "Thu, Dec 24, 2026 – Fri, Dec 25, 2026 · All day",
    );
  });

  test("a zoned event reads in the reader's zone, and in its own when that differs", () => {
    const w = describeWhen(
      {
        kind: "instant",
        at: new Date("2026-12-02T15:00:00Z"),
        zone: "America/New_York",
      },
      { kind: "instant", at: new Date("2026-12-02T16:00:00Z") },
      fmt,
      "Europe/Paris",
    );
    expect(w.primary).toMatch(/^Wed, Dec 2, 2026, 16:00 – 17:00 /);
    expect(w.secondary).toMatch(
      /^Wed, Dec 2, 2026, 10:00 – 11:00 .* in America\/New_York$/,
    );
  });

  test("no second line when the zones agree", () => {
    const w = describeWhen(
      {
        kind: "instant",
        at: new Date("2026-12-02T09:00:00Z"),
        zone: "Europe/Berlin",
      },
      undefined,
      fmt,
      "Europe/Paris",
    );
    expect(w.secondary).toBeUndefined();
  });

  test("a span across days names both", () => {
    const w = describeWhen(
      { kind: "instant", at: new Date("2026-12-02T22:00:00Z") },
      { kind: "instant", at: new Date("2026-12-03T01:00:00Z") },
      fmt,
      "UTC",
    );
    expect(w.primary).toBe(
      "Wed, Dec 2, 2026, 22:00 – Thu, Dec 3, 2026, 01:00 UTC",
    );
  });

  test("an unresolved zone is shown as written and named", () => {
    const w = describeWhen(
      {
        kind: "unresolved",
        tzid: "Mars",
        wall: { year: 2026, month: 7, day: 15, hour: 10 },
      },
      undefined,
      fmt,
      "Europe/Paris",
    );
    expect(w.primary).toBe("Wed, Jul 15, 2026, 10:00");
    expect(w.secondary).toBe("Time zone “Mars” (not one this app knows)");
  });
});
