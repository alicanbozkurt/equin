import { describe, expect, test } from "bun:test";
import { parseIcs, parseDuration, type IcsEvent, type IcsTime } from "./ics";
import { describeRecurrence } from "./recurrence";

const crlf = (lines: string[]) => lines.join("\r\n") + "\r\n";

function only(text: string): IcsEvent {
  const r = parseIcs(text);
  if (!r.ok) throw new Error(r.error);
  expect(r.calendar.events).toHaveLength(1);
  return r.calendar.events[0]!;
}

const iso = (t: IcsTime | undefined) =>
  t?.kind === "instant" ? t.at.toISOString() : JSON.stringify(t);

const GOOGLE = crlf([
  "BEGIN:VCALENDAR",
  "PRODID:-//Google Inc//Google Calendar 70.9054//EN",
  "VERSION:2.0",
  "METHOD:REQUEST",
  "BEGIN:VEVENT",
  "DTSTART:20261202T090000Z",
  "DTEND:20261202T100000Z",
  "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261231T235959Z",
  "ORGANIZER;CN=Ada Lovelace:mailto:ada@example.com",
  'ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;CN="Lovelace, Ada";X-NUM-GUESTS=0:mailto:ada@example.com',
  "ATTENDEE;ROLE=OPT-PARTICIPANT;PARTSTAT=NEEDS-ACTION:mailto:bob@example.com",
  "SUMMARY:Design review\\, round 2",
  "DESCRIPTION:Agenda:\\n- the parser\\n- the card. A long line that is fol",
  " ded across two lines",
  "LOCATION:Room 4\\; floor 2",
  "STATUS:CONFIRMED",
  "BEGIN:VALARM",
  "ACTION:DISPLAY",
  "TRIGGER:-P0DT0H10M0S",
  "END:VALARM",
  "END:VEVENT",
  "END:VCALENDAR",
]);

describe("parseIcs", () => {
  test("reads UID and SEQUENCE (0 when absent); a SEQUENCE that is no number fails", () => {
    const ev = (extra: string[]) =>
      crlf([
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "DTSTART:20261202T090000Z",
        ...extra,
        "END:VEVENT",
        "END:VCALENDAR",
      ]);
    expect(only(ev(["UID:abc@cal.com", "SEQUENCE:3"]))).toMatchObject({
      uid: "abc@cal.com",
      sequence: 3,
    });
    const bare = only(ev([]));
    expect(bare.uid).toBeUndefined();
    expect(bare.sequence).toBe(0);
    expect(parseIcs(ev(["SEQUENCE:two"])).ok).toBe(false);
  });

  test("reads a Google invite: text escapes, folding, people, UTC times", () => {
    const r = parseIcs(GOOGLE);
    if (!r.ok) throw new Error(r.error);
    expect(r.calendar.method).toBe("REQUEST");
    const e = r.calendar.events[0]!;
    expect(e.summary).toBe("Design review, round 2");
    expect(e.location).toBe("Room 4; floor 2");
    expect(e.description).toBe(
      "Agenda:\n- the parser\n- the card. A long line that is folded across two lines",
    );
    expect(iso(e.start)).toBe("2026-12-02T09:00:00.000Z");
    expect(iso(e.end)).toBe("2026-12-02T10:00:00.000Z");
    expect(e.organizer).toEqual({
      name: "Ada Lovelace",
      email: "ada@example.com",
    });
    expect(e.attendees).toEqual([
      {
        name: "Lovelace, Ada",
        email: "ada@example.com",
        status: "ACCEPTED",
        role: "REQ-PARTICIPANT",
      },
      {
        email: "bob@example.com",
        status: "NEEDS-ACTION",
        role: "OPT-PARTICIPANT",
      },
    ]);
    expect(e.status).toBe("CONFIRMED");
  });

  test("an IANA TZID resolves through the platform's zone data", () => {
    const e = only(
      crlf([
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "DTSTART;TZID=Europe/Paris:20260715T100000",
        "DURATION:PT1H30M",
        "END:VEVENT",
        "END:VCALENDAR",
      ]),
    );
    expect(e.start).toEqual({
      kind: "instant",
      at: new Date("2026-07-15T08:00:00Z"),
      zone: "Europe/Paris",
    });
    expect(iso(e.end)).toBe("2026-07-15T09:30:00.000Z");
  });

  test("a Windows TZID resolves through the file's own VTIMEZONE, summer and winter", () => {
    const outlook = (start: string) =>
      crlf([
        "BEGIN:VCALENDAR",
        "METHOD:REQUEST",
        "BEGIN:VTIMEZONE",
        "TZID:Romance Standard Time",
        "BEGIN:STANDARD",
        "DTSTART:16010101T030000",
        "TZOFFSETFROM:+0200",
        "TZOFFSETTO:+0100",
        "RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10",
        "END:STANDARD",
        "BEGIN:DAYLIGHT",
        "DTSTART:16010101T020000",
        "TZOFFSETFROM:+0100",
        "TZOFFSETTO:+0200",
        "RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3",
        "END:DAYLIGHT",
        "END:VTIMEZONE",
        "BEGIN:VEVENT",
        `DTSTART;TZID=Romance Standard Time:${start}`,
        "END:VEVENT",
        "END:VCALENDAR",
      ]);
    expect(iso(only(outlook("20260715T100000")).start)).toBe(
      "2026-07-15T08:00:00.000Z",
    );
    expect(iso(only(outlook("20260115T100000")).start)).toBe(
      "2026-01-15T09:00:00.000Z",
    );
    // 2026's last Sunday of October is the 25th: the day after is winter time.
    expect(iso(only(outlook("20261026T100000")).start)).toBe(
      "2026-10-26T09:00:00.000Z",
    );
    expect(iso(only(outlook("20261024T100000")).start)).toBe(
      "2026-10-24T08:00:00.000Z",
    );
  });

  test("a TZID neither IANA nor defined stays a wall time, named", () => {
    const e = only(
      crlf([
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "DTSTART;TZID=Mars Standard Time:20260715T100000",
        "END:VEVENT",
        "END:VCALENDAR",
      ]),
    );
    expect(e.start).toEqual({
      kind: "unresolved",
      tzid: "Mars Standard Time",
      wall: { year: 2026, month: 7, day: 15, hour: 10, minute: 0, second: 0 },
    });
  });

  test("all-day and floating times", () => {
    const e = only(
      crlf([
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "DTSTART;VALUE=DATE:20261224",
        "DTEND;VALUE=DATE:20261226",
        "END:VEVENT",
        "END:VCALENDAR",
      ]),
    );
    expect(e.start).toEqual({
      kind: "date",
      date: { year: 2026, month: 12, day: 24 },
    });
    expect(e.end).toEqual({
      kind: "date",
      date: { year: 2026, month: 12, day: 26 },
    });
    const f = only(
      crlf([
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "DTSTART:20261224T090000",
        "END:VEVENT",
        "END:VCALENDAR",
      ]),
    );
    expect(f.start.kind).toBe("floating");
  });

  test("fails, rather than guessing, on what is not a calendar", () => {
    expect(parseIcs("hello world").ok).toBe(false);
    expect(parseIcs("BEGIN:VEVENT\nDTSTART:20260101\n").ok).toBe(false);
    expect(
      parseIcs(
        crlf([
          "BEGIN:VCALENDAR",
          "BEGIN:VEVENT",
          "SUMMARY:x",
          "END:VEVENT",
          "END:VCALENDAR",
        ]),
      ).ok,
    ).toBe(false);
    expect(
      parseIcs(
        crlf([
          "BEGIN:VCALENDAR",
          "BEGIN:VEVENT",
          "DTSTART:20260230T100000Z",
          "END:VEVENT",
          "END:VCALENDAR",
        ]),
      ).ok,
    ).toBe(false);
  });

  test("a calendar with no events is read as such", () => {
    const r = parseIcs(
      crlf([
        "BEGIN:VCALENDAR",
        "BEGIN:VTODO",
        "SUMMARY:x",
        "END:VTODO",
        "END:VCALENDAR",
      ]),
    );
    expect(r).toEqual({ ok: true, calendar: { events: [] } });
  });
});

describe("parseDuration", () => {
  test("weeks, days, times and a sign", () => {
    expect(parseDuration("PT1H30M")).toBe(90 * 60_000);
    expect(parseDuration("P1W")).toBe(7 * 86_400_000);
    expect(parseDuration("-PT15M")).toBe(-15 * 60_000);
    expect(parseDuration("P")).toBeNull();
    expect(parseDuration("1H")).toBeNull();
  });
});

describe("describeRecurrence", () => {
  const rule = (rrule: string) => {
    const e = only(
      crlf([
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "DTSTART:20260101T090000Z",
        `RRULE:${rrule}`,
        "END:VEVENT",
        "END:VCALENDAR",
      ]),
    );
    return describeRecurrence(e.recurrence!, (t) =>
      t.kind === "instant" ? t.at.toISOString().slice(0, 10) : "?",
    );
  };

  test("says the common rules in words", () => {
    expect(rule("FREQ=DAILY")).toBe("Every day");
    expect(rule("FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261231T235959Z")).toBe(
      "Every week on Monday and Wednesday, until 2026-12-31",
    );
    expect(rule("FREQ=WEEKLY;INTERVAL=2;BYDAY=FR;COUNT=6;WKST=MO")).toBe(
      "Every 2 weeks on Friday, 6 times",
    );
    expect(rule("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR")).toBe("Every weekday");
    expect(rule("FREQ=MONTHLY;BYDAY=-1FR")).toBe(
      "Every month on the last Friday",
    );
    expect(rule("FREQ=MONTHLY;BYDAY=1MO")).toBe(
      "Every month on the first Monday",
    );
    expect(rule("FREQ=MONTHLY;BYMONTHDAY=15")).toBe("Every month on day 15");
    expect(rule("FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=15")).toBe(
      "Every year on March 15",
    );
    expect(rule("FREQ=YEARLY;BYMONTH=11;BYDAY=4TH")).toBe(
      "Every year on the fourth Thursday in November",
    );
    expect(rule("FREQ=DAILY;COUNT=1")).toBe("Every day, once");
  });

  test("a rule it cannot say is said as custom, not described wrongly", () => {
    expect(rule("FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1")).toBe(
      "Repeats (custom rule)",
    );
    expect(rule("FREQ=FORTNIGHTLY")).toBe("Repeats (custom rule)");
  });
});

describe("review regressions", () => {
  const zone = (
    observances: string[][],
    start: string,
    tzidProp = "Custom Zone",
  ) =>
    crlf([
      "BEGIN:VCALENDAR",
      "BEGIN:VTIMEZONE",
      `TZID:${tzidProp}`,
      ...observances.flat(),
      "END:VTIMEZONE",
      "BEGIN:VEVENT",
      `DTSTART;TZID=Custom Zone:${start}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ]);
  const std = (rule: string) => [
    "BEGIN:STANDARD",
    "DTSTART:16010101T020000",
    "TZOFFSETFROM:-0400",
    "TZOFFSETTO:-0500",
    rule,
    "END:STANDARD",
  ];
  const dst = (rule: string) => [
    "BEGIN:DAYLIGHT",
    "DTSTART:16010101T020000",
    "TZOFFSETFROM:-0500",
    "TZOFFSETTO:-0400",
    rule,
    "END:DAYLIGHT",
  ];

  test("a zone with a rule part it cannot follow stays unresolved, never an hour off", () => {
    for (const daylight of [
      "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=SU;BYMONTHDAY=8,9,10,11,12,13,14",
      "RRULE:FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=8",
      "RRULE:FREQ=YEARLY;BYMONTH=4;BYDAY=1SU;UNTIL=20060402T070000Z",
    ]) {
      const e = only(
        zone(
          [std("RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU"), dst(daylight)],
          "20260701T100000",
        ),
      );
      expect(e.start.kind).toBe("unresolved");
    }
  });

  test("an observance listed by RDATE leaves the zone unresolved", () => {
    const e = only(
      zone(
        [
          [
            "BEGIN:STANDARD",
            "DTSTART:20251026T030000",
            "RDATE:20261025T030000",
            "TZOFFSETFROM:+0200",
            "TZOFFSETTO:+0100",
            "END:STANDARD",
          ],
          [
            "BEGIN:DAYLIGHT",
            "DTSTART:20250330T020000",
            "RDATE:20260329T020000",
            "TZOFFSETFROM:+0100",
            "TZOFFSETTO:+0200",
            "END:DAYLIGHT",
          ],
        ],
        "20260701T100000",
      ),
    );
    expect(e.start.kind).toBe("unresolved");
  });

  test("an escaped VTIMEZONE TZID still matches its parameter", () => {
    const text = crlf([
      "BEGIN:VCALENDAR",
      "BEGIN:VTIMEZONE",
      "TZID:Amsterdam\\, Berlin",
      ...std("RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU"),
      ...dst("RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU"),
      "END:VTIMEZONE",
      "BEGIN:VEVENT",
      'DTSTART;TZID="Amsterdam, Berlin":20260701T100000',
      "END:VEVENT",
      "END:VCALENDAR",
    ]);
    expect(iso(only(text).start)).toBe("2026-07-01T14:00:00.000Z");
  });

  test("a day of DURATION is the same clock time the next day, across a clock change", () => {
    const e = only(
      crlf([
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "DTSTART;TZID=Europe/Paris:20261024T100000",
        "DURATION:P1DT1H",
        "END:VEVENT",
        "END:VCALENDAR",
      ]),
    );
    expect(iso(e.end)).toBe("2026-10-25T10:00:00.000Z");
  });

  test("a malformed RECURRENCE-ID fails loudly", () => {
    const r = parseIcs(
      crlf([
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "DTSTART:20260101T090000Z",
        "RECURRENCE-ID:garbage",
        "END:VEVENT",
        "END:VCALENDAR",
      ]),
    );
    expect(r.ok).toBe(false);
  });

  test("rules whose short form would misstate them", () => {
    const say = (rrule: string) => {
      const e = only(
        crlf([
          "BEGIN:VCALENDAR",
          "BEGIN:VEVENT",
          "DTSTART:20260101T090000Z",
          `RRULE:${rrule}`,
          "END:VEVENT",
          "END:VCALENDAR",
        ]),
      );
      return describeRecurrence(e.recurrence!, () => "?");
    };
    expect(say("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;BYMONTH=7")).toBe(
      "Every week on Monday, Tuesday, Wednesday, Thursday and Friday in July",
    );
    expect(say("FREQ=YEARLY;BYDAY=MO")).toBe("Repeats (custom rule)");
    expect(say("FREQ=MONTHLY;BYDAY=MO")).toBe("Repeats (custom rule)");
  });
});
