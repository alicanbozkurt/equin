import { parseRecurrence, type Recurrence } from "./recurrence";
import {
  parseTime,
  readZones,
  unescapeText,
  utcOf,
  type IcsLine,
  type IcsTime,
  type ZoneTable,
} from "./time";

export type { IcsDate, IcsLine, IcsTime } from "./time";

/**
 * An iCalendar (RFC 5545) file read for showing, not for syncing: its events,
 * each with what a person reads on an invite — title, when, where, who, how
 * often. Anything else in the file (alarms, to-dos, vendor X- properties) is
 * left out.
 */
export interface IcsCalendar {
  /**
   * What the sender asks of the reader (iTIP, RFC 5546): `REQUEST` an
   * invitation, `CANCEL` a cancellation, `REPLY` an answer, `PUBLISH` a
   * plain event. Absent in a calendar file that is not a message.
   */
  method?: string;
  events: IcsEvent[];
}

export interface IcsEvent {
  /** UID: the event's identity across the messages that carry it (an update, a cancellation). */
  uid?: string;
  /** SEQUENCE: its revision; a higher one supersedes a lower one of the same UID (RFC 5546). 0 when absent. */
  sequence: number;
  summary?: string;
  description?: string;
  location?: string;
  /** `TENTATIVE` / `CONFIRMED` / `CANCELLED`, upper-cased as written. */
  status?: string;
  start: IcsTime;
  /** DTEND, or DTSTART + DURATION. An all-day end is EXCLUSIVE (the day after the last). */
  end?: IcsTime;
  organizer?: IcsPerson;
  attendees: IcsPerson[];
  recurrence?: Recurrence;
  /** Set when this event changes one occurrence of a series: the occurrence it replaces. */
  recurrenceId?: IcsTime;
}

/** One person on an invite: CN and the mail address of a CAL-ADDRESS. */
export interface IcsPerson {
  name?: string;
  email?: string;
  /** PARTSTAT, upper-cased: `ACCEPTED`, `DECLINED`, `TENTATIVE`, `NEEDS-ACTION`, `DELEGATED`. */
  status?: string;
  /** ROLE, upper-cased: `CHAIR`, `REQ-PARTICIPANT`, `OPT-PARTICIPANT`, `NON-PARTICIPANT`. */
  role?: string;
}

export type IcsParseResult =
  { ok: true; calendar: IcsCalendar } | { ok: false; error: string };

/** A component (`BEGIN:X` … `END:X`) with its own properties and children. */
export interface IcsComponent {
  name: string;
  props: IcsLine[];
  children: IcsComponent[];
}

/** Reads an iCalendar file's text. Fails (never guesses) when it is not one. */
export function parseIcs(text: string): IcsParseResult {
  const lines = unfold(text);
  const root = readComponents(lines);
  if (!root.ok) return root;
  const vcal = root.components.find((c) => c.name === "VCALENDAR");
  if (!vcal)
    return { ok: false, error: "This file has no calendar (VCALENDAR) in it." };

  const zones = readZones(vcal.children.filter((c) => c.name === "VTIMEZONE"));
  const events: IcsEvent[] = [];
  for (const c of vcal.children) {
    if (c.name !== "VEVENT") continue;
    const event = readEvent(c, zones);
    if (!event.ok) return event;
    events.push(event.event);
  }
  const method = prop(vcal, "METHOD")?.value.trim().toUpperCase();
  return { ok: true, calendar: { ...(method ? { method } : {}), events } };
}

/** RFC 5545 §3.1: a line break followed by one space or tab continues the line. */
function unfold(text: string): string[] {
  return text
    .replace(/^﻿/, "")
    .replace(/\r?\n[ \t]/g, "")
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "");
}

function readComponents(
  raw: string[],
): { ok: true; components: IcsComponent[] } | { ok: false; error: string } {
  const top: IcsComponent[] = [];
  const stack: IcsComponent[] = [];
  for (const [i, text] of raw.entries()) {
    const line = parseLine(text);
    if (!line) {
      return {
        ok: false,
        error: `Line ${i + 1} is not an iCalendar property: “${text.slice(0, 60)}”.`,
      };
    }
    if (line.name === "BEGIN") {
      const c: IcsComponent = {
        name: line.value.trim().toUpperCase(),
        props: [],
        children: [],
      };
      (stack.at(-1)?.children ?? top).push(c);
      stack.push(c);
    } else if (line.name === "END") {
      const open = stack.pop();
      if (open?.name !== line.value.trim().toUpperCase()) {
        return {
          ok: false,
          error: `Line ${i + 1} ends ${line.value} where ${open?.name ?? "nothing"} is open.`,
        };
      }
    } else {
      const open = stack.at(-1);
      if (!open)
        return {
          ok: false,
          error: `Line ${i + 1} is outside any calendar component.`,
        };
      open.props.push(line);
    }
  }
  if (stack.length > 0) {
    return {
      ok: false,
      error: `The file ends inside ${stack.at(-1)!.name} (no END).`,
    };
  }
  return { ok: true, components: top };
}

/** Splits a content line on its first colon outside a quoted parameter value. */
export function parseLine(text: string): IcsLine | null {
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') quoted = !quoted;
    else if (ch === ":" && !quoted) {
      colon = i;
      break;
    }
  }
  if (colon <= 0) return null;
  const head = splitOutsideQuotes(text.slice(0, colon), ";");
  const name = head[0]!.trim().toUpperCase();
  if (!/^[A-Z0-9-]+$/.test(name)) return null;
  const params: Record<string, string> = {};
  for (const p of head.slice(1)) {
    const eq = p.indexOf("=");
    if (eq <= 0) continue;
    params[p.slice(0, eq).trim().toUpperCase()] = p
      .slice(eq + 1)
      .replace(/"/g, "");
  }
  return { name, params, value: text.slice(colon + 1) };
}

function splitOutsideQuotes(text: string, sep: string): string[] {
  const out: string[] = [];
  let quoted = false;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') quoted = !quoted;
    else if (text[i] === sep && !quoted) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  }
  out.push(text.slice(from));
  return out;
}

function prop(c: IcsComponent, name: string): IcsLine | undefined {
  return c.props.find((p) => p.name === name);
}

function text(c: IcsComponent, name: string): string | undefined {
  const p = prop(c, name);
  if (!p) return undefined;
  const v = unescapeText(p.value).trim();
  return v === "" ? undefined : v;
}

function readEvent(
  c: IcsComponent,
  zones: ZoneTable,
): { ok: true; event: IcsEvent } | { ok: false; error: string } {
  const dtstart = prop(c, "DTSTART");
  if (!dtstart)
    return { ok: false, error: "An event (VEVENT) has no start (DTSTART)." };
  const start = parseTime(dtstart, zones);
  if (!start)
    return {
      ok: false,
      error: `An event's start is not a date: “${dtstart.value}”.`,
    };

  let end: IcsTime | undefined;
  const dtend = prop(c, "DTEND");
  const duration = prop(c, "DURATION");
  if (dtend) {
    const parsed = parseTime(dtend, zones);
    if (!parsed)
      return {
        ok: false,
        error: `An event's end is not a date: “${dtend.value}”.`,
      };
    end = parsed;
  } else if (duration) {
    const parts = durationParts(duration.value.trim());
    const shifted = parts && addDuration(dtstart, parts, zones);
    if (!shifted)
      return {
        ok: false,
        error: `An event's duration is not one: “${duration.value}”.`,
      };
    end = shifted;
  }

  const rrule = prop(c, "RRULE");
  const rid = prop(c, "RECURRENCE-ID");
  const recurrenceId = rid ? parseTime(rid, zones) : undefined;
  if (recurrenceId === null)
    return {
      ok: false,
      error: `An event's RECURRENCE-ID is not a date: “${rid!.value}”.`,
    };
  const seq = prop(c, "SEQUENCE")?.value.trim();
  const sequence = seq === undefined ? 0 : Number(seq);
  if (!Number.isSafeInteger(sequence) || sequence < 0)
    return {
      ok: false,
      error: `An event's SEQUENCE is not a revision number: “${seq}”.`,
    };
  const uid = prop(c, "UID")?.value.trim();
  const event: IcsEvent = {
    ...(uid ? { uid } : {}),
    sequence,
    summary: text(c, "SUMMARY"),
    description: text(c, "DESCRIPTION"),
    location: text(c, "LOCATION"),
    status: prop(c, "STATUS")?.value.trim().toUpperCase(),
    start,
    end,
    organizer: personOf(prop(c, "ORGANIZER")),
    attendees: c.props
      .filter((p) => p.name === "ATTENDEE")
      .map((p) => personOf(p)!),
    ...(rrule
      ? { recurrence: parseRecurrence(rrule.value.trim(), zones) }
      : {}),
    ...(recurrenceId ? { recurrenceId } : {}),
  };
  return { ok: true, event };
}

function personOf(line: IcsLine | undefined): IcsPerson | undefined {
  if (!line) return undefined;
  const address = line.value.trim();
  const email = /^mailto:/i.test(address) ? address.slice(7) : undefined;
  const name = line.params.CN?.trim();
  return {
    ...(name ? { name } : {}),
    ...(email ? { email } : {}),
    ...(line.params.PARTSTAT
      ? { status: line.params.PARTSTAT.toUpperCase() }
      : {}),
    ...(line.params.ROLE ? { role: line.params.ROLE.toUpperCase() } : {}),
  };
}

/**
 * RFC 5545 §3.3.6 DURATION, split as the RFC reads it: `days` (weeks and days)
 * are NOMINAL — the same clock time that many days later, 23 or 25 hours
 * across a clock change — and `ms` (hours, minutes, seconds) exact.
 */
interface DurationParts {
  days: number;
  ms: number;
}

const DAY_MS = 86_400_000;

function durationParts(v: string): DurationParts | null {
  const m =
    /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
      v,
    );
  if (!m || v.endsWith("P") || v.endsWith("T")) return null;
  const [, sign, w, d, h, min, s] = m;
  const k = sign === "-" ? -1 : 1;
  return {
    days: k * (+(w ?? 0) * 7 + +(d ?? 0)),
    ms: k * (+(h ?? 0) * 3600 + +(min ?? 0) * 60 + +(s ?? 0)) * 1000,
  };
}

/** A DURATION as one exact span (`PT1H30M` → 5 400 000), days counted as 24 hours; null when it is not one. */
export function parseDuration(v: string): number | null {
  const p = durationParts(v);
  return p && p.days * DAY_MS + p.ms;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/**
 * DTSTART + DURATION: the days added to the start's own clock (its value
 * rewritten and read again, so a zone resolves the new day's offset), then
 * the exact part added to that moment. Null when the start is not a date.
 */
function addDuration(
  dtstart: IcsLine,
  { days, ms }: DurationParts,
  zones: ZoneTable,
): IcsTime | null {
  const m = /^(\d{4})(\d{2})(\d{2})(T\d{6}Z?)?$/.exec(dtstart.value.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]! + days));
  const value = `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${m[4] ?? ""}`;
  const moved = parseTime({ ...dtstart, value }, zones);
  if (!moved) return null;
  switch (moved.kind) {
    case "instant":
      return { ...moved, at: new Date(moved.at.getTime() + ms) };
    case "date": {
      const e = new Date(utcOf(moved.date) + Math.trunc(ms / DAY_MS) * DAY_MS);
      return {
        kind: "date",
        date: {
          year: e.getUTCFullYear(),
          month: e.getUTCMonth() + 1,
          day: e.getUTCDate(),
        },
      };
    }
    case "floating":
    case "unresolved": {
      const e = new Date(utcOf(moved.wall) + ms);
      return {
        ...moved,
        wall: {
          year: e.getUTCFullYear(),
          month: e.getUTCMonth() + 1,
          day: e.getUTCDate(),
          hour: e.getUTCHours(),
          minute: e.getUTCMinutes(),
          second: e.getUTCSeconds(),
        },
      };
    }
  }
}
