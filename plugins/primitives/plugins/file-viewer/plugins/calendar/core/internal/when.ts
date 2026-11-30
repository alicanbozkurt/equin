import type { DateFormatter } from "@plugins/fields/plugins/date/plugins/format/core";
import { zoneOffsetMs } from "@plugins/packages/plugins/wall-clock/core";
import { utcOf, type IcsTime } from "./time";

/**
 * When an event happens, in words for one reader: `primary` in the reader's
 * own zone ("Wed, Dec 2, 2026, 10:00 – 11:00 CET"), `secondary` the same
 * span in the zone the event was written in when that reads differently
 * ("16:00 – 17:00 EST in America/New_York"), or what kind of time it is when
 * it has no zone.
 */
export interface When {
  primary: string;
  secondary?: string;
}

const DAY_MS = 86_400_000;

export function describeWhen(
  start: IcsTime,
  end: IcsTime | undefined,
  fmt: DateFormatter,
  viewerZone: string,
): When {
  switch (start.kind) {
    case "date": {
      const last =
        end?.kind === "date" && utcOf(end.date) - DAY_MS > utcOf(start.date)
          ? utcOf(end.date) - DAY_MS
          : null;
      const day = (ms: number) =>
        fmt.date(ms, { weekday: "short", year: "always", timeZone: "UTC" });
      return {
        primary:
          last === null
            ? `${day(utcOf(start.date))} · All day`
            : `${day(utcOf(start.date))} – ${day(last)} · All day`,
      };
    }
    case "instant": {
      const until = end?.kind === "instant" ? end.at : undefined;
      const primary = span(start.at, until, fmt, viewerZone, true);
      if (
        start.zone &&
        zoneOffsetMs(start.at, start.zone) !==
          zoneOffsetMs(start.at, viewerZone)
      ) {
        return {
          primary,
          secondary: `${span(start.at, until, fmt, start.zone, true)} in ${start.zone}`,
        };
      }
      return { primary };
    }
    case "floating":
    case "unresolved": {
      const until =
        end?.kind === start.kind ? new Date(utcOf(end.wall)) : undefined;
      return {
        primary: span(new Date(utcOf(start.wall)), until, fmt, "UTC", false),
        secondary:
          start.kind === "floating"
            ? "Local time, wherever you are"
            : `Time zone “${start.tzid}” (not one this app knows)`,
      };
    }
  }
}

/** "Wed, Dec 2, 2026, 10:00 – 11:00 CET", or across days "Wed, Dec 2, 2026, 22:00 – Thu, Dec 3, 2026, 01:00 CET". */
function span(
  from: Date,
  to: Date | undefined,
  fmt: DateFormatter,
  timeZone: string,
  zoneName: boolean,
): string {
  const dateOpts = { weekday: "short", year: "always", timeZone } as const;
  const startDay = fmt.date(from, dateOpts);
  if (!to) return `${startDay}, ${fmt.time(from, { timeZone, zoneName })}`;
  const endDay = fmt.date(to, dateOpts);
  const endTime = fmt.time(to, { timeZone, zoneName });
  return endDay === startDay
    ? `${startDay}, ${fmt.time(from, { timeZone })} – ${endTime}`
    : `${startDay}, ${fmt.time(from, { timeZone })} – ${endDay}, ${endTime}`;
}

/** One point in time, short ("Dec 31, 2026"), in the reader's zone when it is a real moment. */
export function describeDay(
  t: IcsTime,
  fmt: DateFormatter,
  viewerZone: string,
): string {
  const opts = { year: "always" } as const;
  switch (t.kind) {
    case "date":
      return fmt.date(utcOf(t.date), { ...opts, timeZone: "UTC" });
    case "instant":
      return fmt.date(t.at, { ...opts, timeZone: viewerZone });
    case "floating":
    case "unresolved":
      return fmt.date(utcOf(t.wall), { ...opts, timeZone: "UTC" });
  }
}
