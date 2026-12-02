import type { MailFact } from "@plugins/apps/plugins/mail/plugins/sorting/core";

// "Add to calendar" and "Add a reminder" (the reader's cards): the event as
// a Google Calendar event-template link — Google Calendar opens on its
// prefilled "new event" page, and nothing is written until the user saves
// it there. No calendar scope on the Google connection is needed.

export type CalendarEntry = {
  title: string;
  start: Date;
  /** Null: an hour (timed) or the day itself (whole day). */
  end: Date | null;
  allDay: boolean;
  place: string | null;
};

/** The entry a card adds: an invitation or booking as itself, a deadline as an event at its due time. */
export function calendarEntryOf(fact: MailFact): CalendarEntry | null {
  switch (fact.kind) {
    case "event":
    case "booking":
      return {
        title: fact.title,
        start: new Date(fact.startsAt),
        end: fact.endsAt === undefined ? null : new Date(fact.endsAt),
        allDay: fact.allDay,
        place: fact.place ?? null,
      };
    case "deadline":
      return {
        title: fact.title,
        start: new Date(fact.dueAt),
        end: null,
        allDay: false,
        place: null,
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

/** Google Calendar's prefilled new-event page for the entry. */
export function googleCalendarUrlOf(e: CalendarEntry): string {
  let dates: string;
  if (e.allDay) {
    // A whole day's end is exclusive: the day after the last.
    const last = e.end ?? e.start;
    const after = new Date(
      last.getFullYear(),
      last.getMonth(),
      last.getDate() + 1,
    );
    dates = `${day(e.start)}/${day(after)}`;
  } else {
    const end = e.end ?? new Date(e.start.getTime() + 60 * 60_000);
    dates = `${utc(e.start)}/${utc(end)}`;
  }
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates,
  });
  if (e.place !== null) params.set("location", e.place);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
