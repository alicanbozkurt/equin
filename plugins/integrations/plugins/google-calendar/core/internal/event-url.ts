import type { WallClock } from "@plugins/packages/plugins/wall-clock/core";

/** A calendar day, 1-based month. */
export interface GoogleCalendarDay {
  year: number;
  month: number;
  day: number;
}

/** When the event happens, as pinned as the caller knows it. */
export type GoogleCalendarSpan =
  /** Whole days; `end` is EXCLUSIVE — the day after the last. */
  | { kind: "days"; start: GoogleCalendarDay; end: GoogleCalendarDay }
  /** Real moments. */
  | { kind: "instants"; start: Date; end: Date }
  /** Wall times in no zone: read in the user's calendar zone. */
  | { kind: "floating"; start: WallClock; end: WallClock };

export interface GoogleCalendarEvent {
  title: string;
  span: GoogleCalendarSpan;
  /** The IANA zone the event is set in (`ctz`): where a recurring timed event keeps its clock time. */
  zone?: string;
  location?: string;
  details?: string;
  /** RFC 5545 recurrence lines, e.g. `RRULE:FREQ=WEEKLY;BYDAY=TU`. */
  recurrence?: readonly string[];
}

const p2 = (n: number) => String(n).padStart(2, "0");

function dayText(d: GoogleCalendarDay): string {
  return `${d.year}${p2(d.month)}${p2(d.day)}`;
}

function wallText(w: WallClock): string {
  return `${dayText(w)}T${p2(w.hour ?? 0)}${p2(w.minute ?? 0)}${p2(w.second ?? 0)}`;
}

function utcText(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

function datesOf(span: GoogleCalendarSpan): string {
  switch (span.kind) {
    case "days":
      return `${dayText(span.start)}/${dayText(span.end)}`;
    case "instants":
      return `${utcText(span.start)}/${utcText(span.end)}`;
    case "floating":
      return `${wallText(span.start)}/${wallText(span.end)}`;
  }
}

/** Google Calendar's prefilled new-event page for the event — saved only when the user saves it there. */
export function googleCalendarEventUrl(e: GoogleCalendarEvent): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: datesOf(e.span),
  });
  if (e.zone) params.set("ctz", e.zone);
  if (e.location) params.set("location", e.location);
  if (e.details) params.set("details", e.details);
  for (const line of e.recurrence ?? []) params.append("recur", line);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
