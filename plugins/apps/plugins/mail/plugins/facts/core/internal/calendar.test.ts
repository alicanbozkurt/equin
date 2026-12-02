import { describe, expect, test } from "bun:test";
import { calendarEntryOf, icsOf } from "./calendar";

const NOW = new Date(Date.UTC(2026, 11, 1, 12));

describe("calendarEntryOf / icsOf", () => {
  test("a timed invitation: its start, an hour by default, a reminder an hour before", () => {
    const e = calendarEntryOf(
      {
        kind: "event",
        title: "Salsa, Club",
        startsAt: "2026-12-05T18:30:00.000Z",
        allDay: false,
        place: "Rue 1",
      },
      "m1",
    )!;
    const ics = icsOf(e, NOW);
    expect(ics).toContain("UID:m1@mail.equin");
    expect(ics).toContain("DTSTART:20261205T183000Z");
    expect(ics).toContain("DTEND:20261205T193000Z");
    expect(ics).toContain("SUMMARY:Salsa\\, Club");
    expect(ics).toContain("LOCATION:Rue 1");
    expect(ics).toContain("TRIGGER:-PT60M");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  test("a whole-day booking ends the day after its last", () => {
    const e = calendarEntryOf(
      {
        kind: "booking",
        title: "Chalet",
        startsAt: new Date(2026, 0, 14).toISOString(),
        endsAt: new Date(2026, 0, 17).toISOString(),
        allDay: true,
      },
      "m2",
    )!;
    const ics = icsOf(e, NOW);
    expect(ics).toContain("DTSTART;VALUE=DATE:20260114");
    expect(ics).toContain("DTEND;VALUE=DATE:20260118");
    expect(ics).not.toContain("VALARM");
  });

  test("a deadline is a reminder a day before; other facts add nothing", () => {
    const e = calendarEntryOf(
      { kind: "deadline", title: "Sign", dueAt: "2026-12-08T17:00:00.000Z" },
      "m3",
    )!;
    expect(icsOf(e, NOW)).toContain("TRIGGER:-PT1440M");
    expect(
      calendarEntryOf(
        { kind: "receipt", amount: { amount: 1, currency: "EUR" } },
        "m4",
      ),
    ).toBeNull();
  });
});
