import {
  googleCalendarEventUrl,
  type GoogleCalendarSpan,
} from "@plugins/integrations/plugins/google-calendar/core";
import type { IcsEvent } from "./ics";
import type { IcsDate, IcsTime } from "./time";

export type GoogleCalendarLink =
  { ok: true; url: string } | { ok: false; reason: string };

function nextDay(d: IcsDate): IcsDate {
  const t = new Date(Date.UTC(d.year, d.month - 1, d.day + 1));
  return {
    year: t.getUTCFullYear(),
    month: t.getUTCMonth() + 1,
    day: t.getUTCDate(),
  };
}

/**
 * The event's span as Google Calendar takes it — or why it cannot be said
 * exactly (a zone this reader could not resolve: a guessed hour would be a
 * wrong one). With no end, a whole day lasts that day and a time is an
 * instant (RFC 5545 §3.6.1).
 */
function spanOf(
  start: IcsTime,
  end: IcsTime | undefined,
): GoogleCalendarSpan | string {
  if (start.kind === "unresolved" || end?.kind === "unresolved") {
    const tzid =
      start.kind === "unresolved"
        ? start.tzid
        : end!.kind === "unresolved"
          ? end!.tzid
          : "";
    return `its time zone “${tzid}” is not one this reader knows`;
  }
  const mismatch = "its start and end are not the same kind of time";
  switch (start.kind) {
    case "date":
      if (end && end.kind !== "date") return mismatch;
      return {
        kind: "days",
        start: start.date,
        end: end?.date ?? nextDay(start.date),
      };
    case "instant":
      if (end && end.kind !== "instant") return mismatch;
      return { kind: "instants", start: start.at, end: end?.at ?? start.at };
    case "floating":
      if (end && end.kind !== "floating") return mismatch;
      return {
        kind: "floating",
        start: start.wall,
        end: end?.wall ?? start.wall,
      };
  }
}

/**
 * Google Calendar's prefilled new-event page for an invite's event: its
 * title, time (in its own zone, so a repeating one keeps its clock time),
 * place, notes and repeat rule. Guests are left out — saving them would have
 * Google invite them from the user's calendar.
 */
export function googleCalendarLinkOf(event: IcsEvent): GoogleCalendarLink {
  const span = spanOf(event.start, event.end);
  if (typeof span === "string") return { ok: false, reason: span };
  const zone = event.start.kind === "instant" ? event.start.zone : undefined;
  return {
    ok: true,
    url: googleCalendarEventUrl({
      title: event.summary ?? "Untitled event",
      span,
      ...(zone ? { zone } : {}),
      ...(event.location ? { location: event.location } : {}),
      ...(event.description ? { details: event.description } : {}),
      ...(event.recurrence
        ? { recurrence: [`RRULE:${event.recurrence.rule}`] }
        : {}),
    }),
  };
}
