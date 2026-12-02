import { describe, expect, test } from "bun:test";
import { parseIcs, type IcsEvent } from "./ics";
import { googleCalendarLinkOf } from "./google";

const crlf = (lines: string[]) => lines.join("\r\n") + "\r\n";

function eventOf(body: string[]): IcsEvent {
  const r = parseIcs(
    crlf([
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      ...body,
      "END:VEVENT",
      "END:VCALENDAR",
    ]),
  );
  if (!r.ok) throw new Error(r.error);
  return r.calendar.events[0]!;
}

function paramsOf(e: IcsEvent): URLSearchParams {
  const link = googleCalendarLinkOf(e);
  if (!link.ok) throw new Error(link.reason);
  return new URL(link.url).searchParams;
}

describe("googleCalendarLinkOf", () => {
  test("a zoned, repeating invite: UTC times, its zone, place, notes and rule", () => {
    const p = paramsOf(
      eventOf([
        "DTSTART;TZID=Europe/Paris:20261203T100000",
        "DTEND;TZID=Europe/Paris:20261203T110000",
        "RRULE:FREQ=WEEKLY;BYDAY=TH",
        "SUMMARY:Ventech\\, call",
        "LOCATION:Zoom",
        "DESCRIPTION:Agenda",
        "ATTENDEE:mailto:bob@example.com",
      ]),
    );
    expect(p.get("text")).toBe("Ventech, call");
    expect(p.get("dates")).toBe("20261203T090000Z/20261203T100000Z");
    expect(p.get("ctz")).toBe("Europe/Paris");
    expect(p.get("location")).toBe("Zoom");
    expect(p.get("details")).toBe("Agenda");
    expect(p.getAll("recur")).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=TH"]);
    expect(p.has("add")).toBe(false);
  });

  test("a whole day with no end lasts that day; a floating time stays a wall time", () => {
    expect(
      paramsOf(eventOf(["DTSTART;VALUE=DATE:20261231"])).get("dates"),
    ).toBe("20261231/20270101");
    const p = paramsOf(
      eventOf(["DTSTART:20261203T100000", "DTEND:20261203T103000"]),
    );
    expect(p.get("dates")).toBe("20261203T100000/20261203T103000");
    expect(p.has("ctz")).toBe(false);
  });

  test("a zone this reader cannot resolve gives no link, never a guessed hour", () => {
    const link = googleCalendarLinkOf(
      eventOf(["DTSTART;TZID=Nowhere Standard Time:20261203T100000"]),
    );
    expect(link).toEqual({
      ok: false,
      reason:
        "its time zone “Nowhere Standard Time” is not one this reader knows",
    });
  });
});
