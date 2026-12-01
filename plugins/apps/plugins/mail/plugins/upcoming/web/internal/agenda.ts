import type { DateFormatter } from "@plugins/fields/plugins/date/plugins/format/core";
import type {
  MailFact,
  MailMoney,
  MailUpcomingRow,
} from "@plugins/apps/plugins/mail/plugins/sorting/core";

// What an Upcoming row says, as the prototype's agenda row (`agendaRow`):
// the date tile, the title, under it the time, the place and (for one's own
// booking) who it is with, and on the right only what the user has to do —
// a balance due, a bill to pay, a deadline, how far a parcel has got — then
// a Done mark when the mail is out of the Inbox. Pure: the clock and the
// formatter come in.

/** The date tile: the weekday (or, past two weeks, the month) over the day number. */
export type DateTile = { top: string; day: string; today: boolean };

/** One grey mark on the row's right. */
export type AgendaMark =
  | { kind: "text"; text: string; strong?: true }
  | { kind: "steps"; step: 1 | 2 | 3 | 4; label: string };

export type AgendaLine = {
  tile: DateTile;
  /** Under the title: when (a time, a range), where, with whom. Empty: nothing to say. */
  sub: string;
  marks: AgendaMark[];
};

const DELIVERY_STEPS = [
  "Ordered",
  "Shipped",
  "Out for delivery",
  "Delivered",
] as const;

const DAY_MS = 86_400_000;

function dayStart(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** An amount as the user reads it: "€84.20". */
export function money(m: MailMoney): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: m.currency,
  }).format(m.amount);
}

/** The tile for `at` seen from `now`: within two weeks the weekday, else the month. */
export function dateTile(at: Date, now: Date, fmt: DateFormatter): DateTile {
  const days = Math.round((dayStart(at) - dayStart(now)) / DAY_MS);
  return {
    top:
      days > 13
        ? fmt.date(at, { day: false, year: "never" })
        : fmt.weekday(at, "short"),
    day: String(at.getDate()),
    today: days === 0,
  };
}

/** When it happens, as the sub line says it: a time, a range, or nothing for a whole day. */
function timeText(fact: MailFact, allDay: boolean, fmt: DateFormatter): string {
  if (fact.kind !== "event" && fact.kind !== "booking") return "";
  const start = new Date(fact.startsAt);
  const end = fact.endsAt === undefined ? null : new Date(fact.endsAt);
  if (allDay) {
    if (end === null || dayStart(end) === dayStart(start)) return "";
    return `until ${fmt.date(end, { weekday: "short", now: start })}`;
  }
  if (end === null) return fmt.time(start);
  if (dayStart(end) === dayStart(start))
    return `${fmt.time(start)}–${fmt.time(end)}`;
  return `${fmt.time(start)} – ${fmt.dateTime(end, { weekday: "short", now: start })}`;
}

/** Everything an Upcoming row draws besides its title. */
export function agendaLine(
  row: MailUpcomingRow,
  now: Date,
  fmt: DateFormatter,
): AgendaLine {
  const fact = row.fact;
  const sub = [
    timeText(fact, row.allDay, fmt),
    row.place ?? "",
    // One's own booking says who it is with (the venue, the airline).
    fact.kind === "booking" ? (row.from ?? "") : "",
  ]
    .filter((s) => s !== "")
    .join(" · ");
  const marks: AgendaMark[] = [];
  switch (fact.kind) {
    case "booking":
      if (fact.balanceDue !== undefined)
        marks.push({
          kind: "text",
          text: `${money(fact.balanceDue.amount)} due ${fmt.date(new Date(fact.balanceDue.dueAt), { weekday: "short", now })}`,
        });
      else if (fact.note !== undefined)
        marks.push({ kind: "text", text: fact.note });
      break;
    case "bill":
      if (!fact.autopay) {
        marks.push({ kind: "text", text: money(fact.amount), strong: true });
        marks.push({ kind: "text", text: "To pay" });
      }
      break;
    case "renewal":
      if (fact.amount !== undefined)
        marks.push({ kind: "text", text: money(fact.amount) });
      break;
    case "deadline":
      marks.push({ kind: "text", text: "To do" });
      break;
    case "delivery":
      marks.push({
        kind: "steps",
        step: fact.step,
        label: DELIVERY_STEPS[fact.step - 1]!,
      });
      break;
    case "event":
    case "code":
    case "offer":
    case "receipt":
    case "pr":
    case "alert":
      break;
  }
  return { tile: dateTile(row.when, now, fmt), sub, marks };
}
