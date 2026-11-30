import {
  isRealWallClock,
  wallClockToInstant,
  type WallClock,
} from "@plugins/packages/plugins/wall-clock/core";

/** A calendar day, 1-based month. */
export interface IcsDate {
  year: number;
  month: number;
  day: number;
}

/**
 * When something happens, as the file pins it down:
 * - `date` — a whole day (an all-day event), the same day everywhere;
 * - `instant` — a real moment (UTC, or a zone the file names that this reader
 *   resolved); `zone` is that IANA zone, when the file named one;
 * - `floating` — a wall time in no zone ("9:00 wherever you are");
 * - `unresolved` — a wall time in a zone this reader could not resolve (a
 *   TZID neither IANA nor defined in the file): shown as written, with its name.
 */
export type IcsTime =
  | { kind: "date"; date: IcsDate }
  | { kind: "instant"; at: Date; zone?: string }
  | { kind: "floating"; wall: WallClock }
  | { kind: "unresolved"; wall: WallClock; tzid: string };

/** One content line: `NAME;PARAM=a,b;PARAM2="x":value`. */
export interface IcsLine {
  name: string;
  params: Record<string, string>;
  value: string;
}

/**
 * A DATE or DATE-TIME property value: `20261202` (a day), `20261202T100000Z`
 * (UTC), `20261202T100000` with a TZID (resolved through `zones`) or without
 * (floating). Null when the value is neither.
 */
export function parseTime(line: IcsLine, zones: ZoneTable): IcsTime | null {
  const v = line.value.trim();
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (date) {
    const d = { year: +date[1]!, month: +date[2]!, day: +date[3]! };
    return isRealWallClock(d) ? { kind: "date", date: d } : null;
  }
  const dt = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
  if (!dt) return null;
  const wall: WallClock = {
    year: +dt[1]!,
    month: +dt[2]!,
    day: +dt[3]!,
    hour: +dt[4]!,
    minute: +dt[5]!,
    // A leap second (60) reads as the second before it.
    second: Math.min(+dt[6]!, 59),
  };
  if (!isRealWallClock(wall)) return null;
  if (dt[7] === "Z") return { kind: "instant", at: new Date(utcOf(wall)) };
  const tzid = line.params.TZID;
  if (!tzid) return { kind: "floating", wall };
  return resolveZone(wall, tzid, zones);
}

/** The ms a UTC clock reads `w` at (full years only — an invite is never in year 0–99). */
export function utcOf(w: WallClock): number {
  return Date.UTC(
    w.year,
    w.month - 1,
    w.day,
    w.hour ?? 0,
    w.minute ?? 0,
    w.second ?? 0,
  );
}

/** RFC 5545 §3.3.11 TEXT: `\n` / `\N` a line break, `\,` `\;` `\\` themselves. */
export function unescapeText(value: string): string {
  return value.replace(/\\([nN,;\\])/g, (_, c: string) =>
    c === "n" || c === "N" ? "\n" : c,
  );
}

/** A component's lines, as {@link readZones} reads a VTIMEZONE. */
interface ZoneComponent {
  props: IcsLine[];
  children: { name: string; props: IcsLine[] }[];
}

/**
 * The time zones a calendar file defines itself (its VTIMEZONE components),
 * by TZID. Outlook names its zones the Windows way ("Romance Standard Time")
 * and defines each one in the file, so a TZID that is not an IANA name is
 * read from here.
 */
export type ZoneTable = ReadonlyMap<string, Observance[]>;

/**
 * One observance (STANDARD or DAYLIGHT) of a VTIMEZONE: from its onset the
 * zone is `offsetTo` ms east of UTC. `rule` repeats the onset yearly
 * (`BYMONTH` + one `BYDAY` like `-1SU`); without one, it happens once.
 */
export interface Observance {
  onset: WallClock;
  offsetTo: number;
  rule?: { month: number; nth: number; weekday: number };
}

const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

export function readZones(vtimezones: ZoneComponent[]): ZoneTable {
  const table = new Map<string, Observance[]>();
  for (const z of vtimezones) {
    const raw = z.props.find((p) => p.name === "TZID")?.value;
    // TZID is a TEXT property: `(UTC+01:00) Amsterdam\, Berlin`.
    const tzid = raw === undefined ? "" : unescapeText(raw).trim();
    if (!tzid) continue;
    const parts = z.children.filter(
      (o) => o.name === "STANDARD" || o.name === "DAYLIGHT",
    );
    const observances = parts.map((o) => readObservance(o.props));
    // One observance this reader can't follow and the others would be in
    // force where it is — a wrong offset said as fact. Leave the zone out
    // instead: its times stay wall times, shown with the zone's name.
    if (observances.length === 0 || observances.some((o) => o === null))
      continue;
    table.set(tzid, observances as Observance[]);
  }
  return table;
}

/** RRULE parts an observance's yearly onset is read from; any other makes it unreadable. */
const OBSERVANCE_RULE_PARTS = new Set([
  "FREQ",
  "INTERVAL",
  "BYMONTH",
  "BYDAY",
  "WKST",
]);

function readObservance(props: IcsLine[]): Observance | null {
  const get = (n: string) => props.find((p) => p.name === n)?.value.trim();
  // RDATE adds onsets this reader does not enumerate.
  if (props.some((p) => p.name === "RDATE")) return null;
  const start = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/.exec(
    get("DTSTART") ?? "",
  );
  const offsetTo = parseOffset(get("TZOFFSETTO") ?? "");
  if (!start || offsetTo === null) return null;
  const onset: WallClock = {
    year: +start[1]!,
    month: +start[2]!,
    day: +start[3]!,
    hour: +start[4]!,
    minute: +start[5]!,
    second: +start[6]!,
  };
  const rrule = get("RRULE");
  if (!rrule) return { onset, offsetTo };
  const parts = new Map(
    rrule
      .toUpperCase()
      .split(";")
      .map((kv) => kv.split("=") as [string, string]),
  );
  // One weekday with an explicit ordinal (`-1SU`, `2SU`): a single onset a year.
  const byday = /^([+-]?[1-5])(SU|MO|TU|WE|TH|FR|SA)$/.exec(
    parts.get("BYDAY") ?? "",
  );
  const month = Number(parts.get("BYMONTH"));
  if (
    [...parts.keys()].some((k) => !OBSERVANCE_RULE_PARTS.has(k)) ||
    parts.get("FREQ") !== "YEARLY" ||
    (parts.get("INTERVAL") ?? "1") !== "1" ||
    !byday ||
    !(month >= 1 && month <= 12)
  ) {
    return null;
  }
  return {
    onset,
    offsetTo,
    rule: {
      month,
      nth: Number(byday[1]),
      weekday: WEEKDAYS.indexOf(byday[2]!),
    },
  };
}

/** `+0100` / `-0530` / `+013045` → ms east of UTC. */
function parseOffset(v: string): number | null {
  const m = /^([+-])(\d{2})(\d{2})(\d{2})?$/.exec(v);
  if (!m) return null;
  const ms = ((+m[2]! * 60 + +m[3]!) * 60 + +(m[4] ?? 0)) * 1000;
  return m[1] === "-" ? -ms : ms;
}

/** The day of the `nth` (1-based, negative from the end) `weekday` of a month. */
function nthWeekday(
  year: number,
  month: number,
  nth: number,
  weekday: number,
): number {
  if (nth > 0) {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    return 1 + ((weekday - first + 7) % 7) + (nth - 1) * 7;
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = new Date(Date.UTC(year, month - 1, lastDay)).getUTCDay();
  return lastDay - ((last - weekday + 7) % 7) + (nth + 1) * 7;
}

/** The onsets of an observance in `year`, as UTC-clock ms of its local wall time. */
function onsetIn(o: Observance, year: number): number | null {
  if (!o.rule) return o.onset.year === year ? utcOf(o.onset) : null;
  if (year < o.onset.year) return null;
  const day = nthWeekday(year, o.rule.month, o.rule.nth, o.rule.weekday);
  return utcOf({ ...o.onset, year, month: o.rule.month, day });
}

/**
 * The offset a file-defined zone has at wall time `w`: the observance whose
 * latest onset is at or before `w` (looking back a year, so January reads the
 * observance that began the previous autumn). Null when none has begun.
 */
export function vtimezoneOffset(
  observances: Observance[],
  w: WallClock,
): number | null {
  const at = utcOf(w);
  let best: { onset: number; offset: number } | null = null;
  for (const o of observances) {
    for (const year of [w.year, w.year - 1]) {
      const onset = onsetIn(o, year);
      if (onset !== null && onset <= at && (!best || onset > best.onset)) {
        best = { onset, offset: o.offsetTo };
      }
    }
    // A one-off observance from long ago still holds if nothing replaced it.
    if (
      !o.rule &&
      utcOf(o.onset) <= at &&
      (!best || utcOf(o.onset) > best.onset)
    ) {
      best = { onset: utcOf(o.onset), offset: o.offsetTo };
    }
  }
  return best?.offset ?? null;
}

/**
 * Pins a wall time in the zone a TZID names: an IANA name through the
 * platform's own zone data (authoritative), else the file's VTIMEZONE of that
 * name, else it stays a wall time labelled with the TZID.
 */
export function resolveZone(
  w: WallClock,
  tzid: string,
  zones: ZoneTable,
): IcsTime {
  // Some writers prefix a globally unique TZID with "/".
  const iana = tzid.replace(/^\//, "");
  try {
    return { kind: "instant", at: wallClockToInstant(w, iana), zone: iana };
  } catch (err) {
    // Not a zone the platform knows (a Windows name): Intl refuses it.
    if (!(err instanceof RangeError)) throw err;
  }
  const observances = zones.get(tzid);
  const offset = observances ? vtimezoneOffset(observances, w) : null;
  if (offset === null) return { kind: "unresolved", wall: w, tzid };
  return { kind: "instant", at: new Date(utcOf(w) - offset) };
}
