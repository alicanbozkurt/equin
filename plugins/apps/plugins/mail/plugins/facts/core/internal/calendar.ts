import type { MailFact } from "@plugins/apps/plugins/mail/plugins/sorting/core";

// "Add to calendar" and "Add a reminder" (the reader's cards): the event as
// an iCalendar file (RFC 5545) the user's own calendar opens — no calendar
// account is needed, and nothing is written anywhere until they accept it.

export type CalendarEntry = {
  /** Stable per message, so adding it twice updates the same event. */
  uid: string;
  title: string;
  start: Date;
  /** Null: an hour (timed) or the day itself (whole day). */
  end: Date | null;
  allDay: boolean;
  place: string | null;
  /** A reminder before it (minutes); null: none. */
  alarmMinutes: number | null;
};

/** The entry a card adds: an invitation or booking as itself, a deadline as a reminder on its due time. */
export function calendarEntryOf(
  fact: MailFact,
  messageId: string,
): CalendarEntry | null {
  const uid = `${messageId}@mail.equin`;
  switch (fact.kind) {
    case "event":
    case "booking":
      return {
        uid,
        title: fact.title,
        start: new Date(fact.startsAt),
        end: fact.endsAt === undefined ? null : new Date(fact.endsAt),
        allDay: fact.allDay,
        place: fact.place ?? null,
        alarmMinutes: fact.allDay ? null : 60,
      };
    case "deadline":
      return {
        uid,
        title: fact.title,
        start: new Date(fact.dueAt),
        end: null,
        allDay: false,
        place: null,
        // A day before: time to act on it.
        alarmMinutes: 24 * 60,
      };
    case "code":
    case "bill":
    case "renewal":
    case "offer":
    case "delivery":
    case "receipt":
    case "pr":
    case "alert":
      return null;
  }
}

function utc(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

function day(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

/** RFC 5545 TEXT escaping. */
function text(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** The entry as an .ics file's text (CRLF lines). `now` stamps it. */
export function icsOf(e: CalendarEntry, now: Date): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//equin//Mail//EN",
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `DTSTAMP:${utc(now)}`,
  ];
  if (e.allDay) {
    // A whole day's end is exclusive: the day after the last.
    const last = e.end ?? e.start;
    const after = new Date(
      last.getFullYear(),
      last.getMonth(),
      last.getDate() + 1,
    );
    lines.push(
      `DTSTART;VALUE=DATE:${day(e.start)}`,
      `DTEND;VALUE=DATE:${day(after)}`,
    );
  } else {
    const end = e.end ?? new Date(e.start.getTime() + 60 * 60_000);
    lines.push(`DTSTART:${utc(e.start)}`, `DTEND:${utc(end)}`);
  }
  lines.push(`SUMMARY:${text(e.title)}`);
  if (e.place !== null) lines.push(`LOCATION:${text(e.place)}`);
  if (e.alarmMinutes !== null)
    lines.push(
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${text(e.title)}`,
      `TRIGGER:-PT${e.alarmMinutes}M`,
      "END:VALARM",
    );
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
