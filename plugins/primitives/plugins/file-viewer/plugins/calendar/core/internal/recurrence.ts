import { parseTime, type IcsTime, type ZoneTable } from "./time";

/**
 * An RRULE (RFC 5545 §3.3.10) as far as it can be said in words. A rule using
 * parts this reader does not put into words (BYSETPOS, BYHOUR, BYWEEKNO, …) is
 * `custom`, carrying the rule as written — said as "Repeats (custom rule)"
 * rather than described wrongly.
 */
export type Recurrence =
  | {
      kind: "rule";
      /** The rule as written (the RRULE value). */
      rule: string;
      freq: Freq;
      interval: number;
      /** BYDAY: a weekday (0 = Sunday), with an ordinal in the month or year (`-1` the last) or none. */
      byDay: { weekday: number; nth?: number }[];
      byMonthDay: number[];
      /** 1–12. */
      byMonth: number[];
      count?: number;
      until?: IcsTime;
    }
  | { kind: "custom"; rule: string };

export type Freq =
  | "SECONDLY"
  | "MINUTELY"
  | "HOURLY"
  | "DAILY"
  | "WEEKLY"
  | "MONTHLY"
  | "YEARLY";

const FREQS = new Set<string>([
  "SECONDLY",
  "MINUTELY",
  "HOURLY",
  "DAILY",
  "WEEKLY",
  "MONTHLY",
  "YEARLY",
]);
const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
/** Parts that change nothing a person reads (WKST only shifts which day a week starts on). */
const SILENT = new Set(["WKST"]);
const SAID = new Set([
  "FREQ",
  "INTERVAL",
  "COUNT",
  "UNTIL",
  "BYDAY",
  "BYMONTHDAY",
  "BYMONTH",
]);

export function parseRecurrence(rule: string, zones: ZoneTable): Recurrence {
  const custom = { kind: "custom", rule } as const;
  const parts = new Map<string, string>();
  for (const kv of rule.split(";")) {
    const eq = kv.indexOf("=");
    if (eq <= 0) return custom;
    parts.set(kv.slice(0, eq).toUpperCase(), kv.slice(eq + 1).toUpperCase());
  }
  for (const k of parts.keys())
    if (!SAID.has(k) && !SILENT.has(k)) return custom;
  const freq = parts.get("FREQ");
  if (!freq || !FREQS.has(freq)) return custom;

  const interval = parts.has("INTERVAL") ? Number(parts.get("INTERVAL")) : 1;
  if (!Number.isInteger(interval) || interval < 1) return custom;

  const byDay: { weekday: number; nth?: number }[] = [];
  for (const d of list(parts.get("BYDAY"))) {
    const m = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(d);
    if (!m) return custom;
    byDay.push({
      weekday: DAY_CODES.indexOf(m[2]!),
      ...(m[1] ? { nth: Number(m[1]) } : {}),
    });
  }
  // In a monthly or yearly rule a bare weekday means EVERY such day of the
  // month or year ("every Monday"), which "Every month on Monday" misstates.
  if (
    (freq === "MONTHLY" || freq === "YEARLY") &&
    byDay.some((d) => d.nth === undefined)
  )
    return custom;
  const byMonthDay = list(parts.get("BYMONTHDAY")).map(Number);
  const byMonth = list(parts.get("BYMONTH")).map(Number);
  if (
    byMonthDay.some((n) => !Number.isInteger(n) || n === 0 || Math.abs(n) > 31)
  )
    return custom;
  if (byMonth.some((n) => !Number.isInteger(n) || n < 1 || n > 12))
    return custom;

  let count: number | undefined;
  if (parts.has("COUNT")) {
    count = Number(parts.get("COUNT"));
    if (!Number.isInteger(count) || count < 1) return custom;
  }
  let until: IcsTime | undefined;
  if (parts.has("UNTIL")) {
    const parsed = parseTime(
      { name: "UNTIL", params: {}, value: parts.get("UNTIL")! },
      zones,
    );
    if (!parsed) return custom;
    until = parsed;
  }
  return {
    kind: "rule",
    rule,
    freq: freq as Freq,
    interval,
    byDay,
    byMonthDay,
    byMonth,
    ...(count !== undefined ? { count } : {}),
    ...(until ? { until } : {}),
  };
}

function list(v: string | undefined): string[] {
  return v ? v.split(",").filter((s) => s !== "") : [];
}

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const UNITS: Record<Freq, string> = {
  SECONDLY: "second",
  MINUTELY: "minute",
  HOURLY: "hour",
  DAILY: "day",
  WEEKLY: "week",
  MONTHLY: "month",
  YEARLY: "year",
};

/** "a, b and c". */
function joinWords(words: string[]): string {
  return words.length <= 1
    ? (words[0] ?? "")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

function ordinal(n: number): string {
  if (n === -1) return "last";
  if (n === -2) return "second to last";
  const named = ["", "first", "second", "third", "fourth", "fifth"][n];
  if (named) return named;
  if (n < 0) return `${ordinal(-n)} from last`;
  const suffix =
    n % 10 === 1 && n !== 11
      ? "st"
      : n % 10 === 2 && n !== 12
        ? "nd"
        : n % 10 === 3 && n !== 13
          ? "rd"
          : "th";
  return `${n}${suffix}`;
}

function monthDay(n: number): string {
  return n === -1
    ? "the last day"
    : n < 0
      ? `the ${ordinal(n)} day`
      : `day ${n}`;
}

/**
 * The rule in words: "Every week on Monday and Wednesday, until Dec 31, 2026",
 * "Every 2 months on the last Friday, 6 times", "Every weekday". `until` is
 * written by `formatUntil` (the caller's formatter, in the reader's zone).
 */
export function describeRecurrence(
  rec: Recurrence,
  formatUntil: (until: IcsTime) => string,
): string {
  if (rec.kind === "custom") return "Repeats (custom rule)";
  const { freq, interval, byDay, byMonthDay, byMonth } = rec;
  const unit = UNITS[freq];

  const weekdays = byDay
    .filter((d) => d.nth === undefined)
    .map((d) => d.weekday)
    .sort();
  const isWorkweek =
    byMonth.length === 0 &&
    byMonthDay.length === 0 &&
    weekdays.length === 5 &&
    byDay.length === 5 &&
    [1, 2, 3, 4, 5].every((d, i) => weekdays[i] === d);

  let words: string;
  if (isWorkweek && interval === 1 && (freq === "DAILY" || freq === "WEEKLY")) {
    words = "Every weekday";
  } else {
    words = interval === 1 ? `Every ${unit}` : `Every ${interval} ${unit}s`;
    const days = byDay.map((d) =>
      d.nth === undefined
        ? WEEKDAY_NAMES[d.weekday]!
        : `the ${ordinal(d.nth)} ${WEEKDAY_NAMES[d.weekday]}`,
    );
    const months = byMonth.map((m) => MONTH_NAMES[m - 1]!);
    if (
      freq === "YEARLY" &&
      months.length > 0 &&
      byMonthDay.length > 0 &&
      byDay.length === 0
    ) {
      words += ` on ${joinWords(months.flatMap((m) => byMonthDay.map((d) => (d > 0 ? `${m} ${d}` : `${monthDay(d)} of ${m}`))))}`;
    } else {
      if (days.length > 0) words += ` on ${joinWords(days)}`;
      if (byMonthDay.length > 0)
        words += ` on ${joinWords(byMonthDay.map(monthDay))}`;
      if (months.length > 0) words += ` in ${joinWords(months)}`;
    }
  }
  if (rec.count !== undefined)
    words += rec.count === 1 ? ", once" : `, ${rec.count} times`;
  if (rec.until) words += `, until ${formatUntil(rec.until)}`;
  return words;
}
