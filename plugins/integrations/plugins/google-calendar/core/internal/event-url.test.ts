import { describe, expect, test } from "bun:test";
import { googleCalendarEventUrl } from "./event-url";

function paramsOf(url: string): URLSearchParams {
  const u = new URL(url);
  expect(u.origin + u.pathname).toBe(
    "https://calendar.google.com/calendar/render",
  );
  return u.searchParams;
}

describe("googleCalendarEventUrl", () => {
  test("instants are written in UTC", () => {
    const p = paramsOf(
      googleCalendarEventUrl({
        title: "Call & co",
        span: {
          kind: "instants",
          start: new Date("2026-12-03T09:00:00Z"),
          end: new Date("2026-12-03T09:30:00Z"),
        },
        location: "Paris",
      }),
    );
    expect(p.get("action")).toBe("TEMPLATE");
    expect(p.get("text")).toBe("Call & co");
    expect(p.get("dates")).toBe("20261203T090000Z/20261203T093000Z");
    expect(p.get("location")).toBe("Paris");
    expect(p.has("ctz")).toBe(false);
    expect(p.has("details")).toBe(false);
  });

  test("whole days, floating times, zone and recurrence", () => {
    expect(
      paramsOf(
        googleCalendarEventUrl({
          title: "Off",
          span: {
            kind: "days",
            start: { year: 2026, month: 1, day: 4 },
            end: { year: 2026, month: 1, day: 5 },
          },
        }),
      ).get("dates"),
    ).toBe("20260104/20260105");
    const p = paramsOf(
      googleCalendarEventUrl({
        title: "Standup",
        span: {
          kind: "floating",
          start: { year: 2026, month: 3, day: 2, hour: 9, minute: 5 },
          end: { year: 2026, month: 3, day: 2, hour: 9, minute: 20 },
        },
        zone: "Europe/Paris",
        details: "Notes",
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO"],
      }),
    );
    expect(p.get("dates")).toBe("20260302T090500/20260302T092000");
    expect(p.get("ctz")).toBe("Europe/Paris");
    expect(p.get("details")).toBe("Notes");
    expect(p.getAll("recur")).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=MO"]);
  });
});
