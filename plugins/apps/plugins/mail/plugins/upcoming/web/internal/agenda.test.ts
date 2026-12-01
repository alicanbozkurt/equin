import { describe, expect, test } from "bun:test";
import {
  createDateFormatter,
  DEFAULT_DATE_FORMAT_PREFS,
} from "@plugins/fields/plugins/date/plugins/format/core/testing";
import type {
  MailFact,
  MailUpcomingRow,
} from "@plugins/apps/plugins/mail/plugins/sorting/core";
import { agendaLine, dateTile } from "./agenda";

const fmt = createDateFormatter({ ...DEFAULT_DATE_FORMAT_PREFS, clock: "h23" });
// Local times: the tile and the sub line read the viewer's own day.
const NOW = new Date(2026, 11, 1, 12, 0);

function row(
  fact: MailFact,
  over: Partial<MailUpcomingRow> = {},
): MailUpcomingRow {
  return {
    id: "m1",
    threadId: "t1",
    title: "x",
    kind: "event",
    when: new Date(2026, 11, 5, 19, 30),
    place: null,
    from: "Salsa Club",
    receivedAt: NOW,
    done: false,
    allDay: false,
    unread: false,
    fact,
    ...over,
  };
}

describe("dateTile", () => {
  test("today in the accent, the weekday within two weeks, the month past them", () => {
    expect(dateTile(new Date(2026, 11, 1, 20), NOW, fmt)).toMatchObject({
      day: "1",
      today: true,
    });
    expect(dateTile(new Date(2026, 11, 5), NOW, fmt).top).toBe(
      fmt.weekday(new Date(2026, 11, 5), "short"),
    );
    expect(dateTile(new Date(2027, 0, 20), NOW, fmt)).toMatchObject({
      top: "Jan",
      day: "20",
      today: false,
    });
  });
});

describe("agendaLine", () => {
  test("a booking: time range, place and who, its balance due on the right", () => {
    const line = agendaLine(
      row(
        {
          kind: "booking",
          title: "Ski chalet",
          startsAt: new Date(2026, 11, 5, 19, 30).toISOString(),
          endsAt: new Date(2026, 11, 5, 21, 0).toISOString(),
          allDay: false,
          place: "Val d'Isère",
          balanceDue: {
            amount: { amount: 310, currency: "EUR" },
            dueAt: new Date(2026, 11, 3).toISOString(),
          },
        },
        { place: "Val d'Isère" },
      ),
      NOW,
      fmt,
    );
    expect(line.sub).toBe("19:30–21:00 · Val d'Isère · Salsa Club");
    expect(line.marks).toHaveLength(1);
    expect(line.marks[0]).toMatchObject({ kind: "text" });
    expect((line.marks[0] as { text: string }).text).toContain("310");
  });

  test("a bill to pay shows its amount and To pay; one paid by direct debit nothing", () => {
    const bill = (autopay: boolean): MailFact => ({
      kind: "bill",
      title: "Electricity",
      amount: { amount: 84.2, currency: "EUR" },
      dueAt: new Date(2026, 11, 3).toISOString(),
      autopay,
    });
    const line = agendaLine(row(bill(false), { allDay: true }), NOW, fmt);
    expect(line.sub).toBe("");
    expect(line.marks.map((m) => m.kind === "text" && m.text)).toEqual([
      expect.stringContaining("84.20"),
      "To pay",
    ]);
    expect(agendaLine(row(bill(true)), NOW, fmt).marks).toEqual([]);
  });

  test("a deadline is To do; a delivery its steps", () => {
    expect(
      agendaLine(
        row({
          kind: "deadline",
          title: "Sign lease",
          dueAt: NOW.toISOString(),
        }),
        NOW,
        fmt,
      ).marks,
    ).toEqual([{ kind: "text", text: "To do" }]);
    expect(
      agendaLine(
        row({
          kind: "delivery",
          item: "Boots",
          step: 3,
          eta: NOW.toISOString(),
        }),
        NOW,
        fmt,
      ).marks,
    ).toEqual([{ kind: "steps", step: 3, label: "Out for delivery" }]);
  });

  test("an all-day event over several days says until when", () => {
    const line = agendaLine(
      row(
        {
          kind: "event",
          title: "Conference",
          startsAt: new Date(2026, 11, 14).toISOString(),
          endsAt: new Date(2026, 11, 17).toISOString(),
          allDay: true,
        },
        { allDay: true, from: null },
      ),
      NOW,
      fmt,
    );
    expect(line.sub).toBe(
      `until ${fmt.date(new Date(2026, 11, 17), { weekday: "short", now: new Date(2026, 11, 14) })}`,
    );
  });
});
