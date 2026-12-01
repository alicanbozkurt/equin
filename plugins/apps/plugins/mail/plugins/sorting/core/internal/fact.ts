import { z } from "zod";
import { wallClockToInstant } from "@plugins/packages/plugins/wall-clock/core";
import type { MailFactKind } from "./rules";

// The facts stage 2 extracts (Mail v2 design §4): one per message at most,
// a discriminated union on `kind`. Stored in `mail_message_sorts.fact`
// (times as UTC instants, ISO text), drawn on the row (task 7) and listed by
// Upcoming (task 8).
//
// The model never writes an instant: it reads a clock face in the mail
// ("Sat 6 Dec, 19:30", "valid for 10 minutes" against the mail's date) and
// answers the date, the time and, when the mail names a zone, its UTC offset
// (`ModelWhen`); `packages/wall-clock` turns that into the instant, in the
// user's own zone when the mail names none. So both shapes are made by ONE factory over the
// time field's type: the model's and the stored one cannot drift apart.

const MoneySchema = z.object({
  /** Signed: an overdraft or a refund is negative. */
  amount: z.number(),
  /** ISO 4217 (`EUR`, `USD`). */
  currency: z.string().regex(/^[A-Z]{3}$/),
});
export type MailMoney = z.infer<typeof MoneySchema>;

const short = (max: number) => z.string().min(1).max(max);

function factSchemaOf<W extends z.ZodType>(when: W) {
  return z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("code"),
      code: short(40),
      expiresAt: when.optional(),
    }),
    z.object({
      kind: z.literal("bill"),
      title: short(120),
      amount: MoneySchema,
      dueAt: when.optional(),
      /** Paid by direct debit: nothing for the user to do. */
      autopay: z.boolean(),
    }),
    z.object({
      kind: z.literal("renewal"),
      title: short(120),
      amount: MoneySchema.optional(),
      renewsAt: when,
    }),
    z.object({
      kind: z.literal("deadline"),
      title: short(120),
      dueAt: when,
    }),
    z.object({
      kind: z.literal("event"),
      title: short(120),
      startsAt: when,
      endsAt: when.optional(),
      allDay: z.boolean(),
      place: short(160).optional(),
    }),
    z.object({
      kind: z.literal("booking"),
      title: short(120),
      startsAt: when,
      endsAt: when.optional(),
      allDay: z.boolean(),
      place: short(160).optional(),
      balanceDue: z.object({ amount: MoneySchema, dueAt: when }).optional(),
      note: short(160).optional(),
    }),
    z.object({
      kind: z.literal("offer"),
      title: short(120),
      startsAt: when.optional(),
      place: short(160).optional(),
      price: short(60).optional(),
      deadline: short(60).optional(),
    }),
    z.object({
      kind: z.literal("delivery"),
      item: short(120),
      carrier: short(60).optional(),
      /** 1 Ordered, 2 Shipped, 3 Out for delivery, 4 Delivered. */
      step: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
      eta: when.optional(),
    }),
    z.object({
      kind: z.literal("receipt"),
      amount: MoneySchema,
      text: short(120).optional(),
    }),
    z.object({
      kind: z.literal("pr"),
      repo: short(120),
      number: z.number().int().positive(),
      title: short(200),
      isIssue: z.boolean(),
      state: z.enum(["open", "changes", "approved", "merged", "closed"]),
      waitingOnYou: z.boolean(),
    }),
    z.object({
      kind: z.literal("alert"),
      title: short(120),
      text: short(300),
    }),
  ]);
}

/** A stored instant: UTC ISO text. */
const InstantSchema = z.iso.datetime();

/** A fact as stored: times are instants. */
export const MailFactSchema = factSchemaOf(InstantSchema);
export type MailFact = z.infer<typeof MailFactSchema>;

/**
 * A UTC offset, `±HH:MM` (`+02:00`, `-05:00`). The model answers the offset
 * of the zone a mail names, never the zone's name: a mail writes "12pm
 * SAST", "15:00 CEST", "3pm PT" — abbreviations no time-zone database reads
 * (ICU knows EST and CET, not SAST, CEST, PT, IST, BST). A zone name was
 * free text, so the model copied the abbreviation and the answer could never
 * become an instant: the same message failed on every try (the real Inbox's
 * AfrikaBurn ticket mail, 2026-12-01). The pattern is in the answer schema
 * Claude Code holds the model to, so a name has no spelling.
 */
const UTC_OFFSET = /^[+-](0\d|1[0-4]):[0-5]\d$/;

/**
 * A time as the mail writes it: the date, the time of day when it gives one
 * (none: a whole day), and the UTC offset of the zone the mail names (none:
 * the user's own zone).
 */
export const ModelWhenSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  offset: z.string().regex(UTC_OFFSET).optional(),
});
export type ModelWhen = z.infer<typeof ModelWhenSchema>;

/** A fact as the model answers it: times as clock faces. */
export const ModelFactSchema = factSchemaOf(ModelWhenSchema);
export type ModelFact = z.infer<typeof ModelFactSchema>;

// Every kind's key is listed: a kind added to the union without its line
// here fails to compile.
const KIND_CHECK: Record<MailFact["kind"], MailFactKind> = {
  code: "code",
  bill: "bill",
  renewal: "renewal",
  deadline: "deadline",
  event: "event",
  booking: "booking",
  offer: "offer",
  delivery: "delivery",
  receipt: "receipt",
  pr: "pr",
  alert: "alert",
};
void KIND_CHECK;

/** A clock face that names no real instant (a 30 February, a 31 April). */
export class MailFactTimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailFactTimeError";
  }
}

/** `w` as an instant: at its offset, else in `defaultZone`; no time of day is the day's start. */
export function instantOfWhen(w: ModelWhen, defaultZone: string): string {
  const [year, month, day] = w.date.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const [hour, minute] = (w.time ?? "00:00").split(":").map(Number) as [
    number,
    number,
  ];
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59
  )
    throw new MailFactTimeError(`not a clock face: ${JSON.stringify(w)}`);
  let at: Date;
  try {
    const wall = { year, month, day, hour, minute };
    at =
      w.offset === undefined
        ? wallClockToInstant(wall, defaultZone)
        : new Date(
            wallClockToInstant(wall, "UTC").getTime() - offsetMs(w.offset),
          );
  } catch (err) {
    throw new MailFactTimeError(
      `${JSON.stringify(w)}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  // A 31 April rolls over to 1 May: refused, not moved.
  if (Number.isNaN(at.getTime()))
    throw new MailFactTimeError(`not a date: ${JSON.stringify(w)}`);
  return at.toISOString();
}

/** `±HH:MM` in milliseconds east of UTC. */
function offsetMs(offset: string): number {
  const m = UTC_OFFSET.exec(offset);
  if (m === null) throw new MailFactTimeError(`not a UTC offset: ${offset}`);
  const [h, min] = offset.slice(1).split(":").map(Number) as [number, number];
  return (offset[0] === "-" ? -1 : 1) * (h * 60 + min) * 60_000;
}

/** The model's fact with its clock faces turned into instants. Throws {@link MailFactTimeError}. */
export function storedFactOf(f: ModelFact, defaultZone: string): MailFact {
  const t = (w: ModelWhen) => instantOfWhen(w, defaultZone);
  const opt = (w: ModelWhen | undefined) =>
    w === undefined ? undefined : t(w);
  let out: MailFact;
  switch (f.kind) {
    case "code":
      out = { ...f, expiresAt: opt(f.expiresAt) };
      break;
    case "bill":
      out = { ...f, dueAt: opt(f.dueAt) };
      break;
    case "renewal":
      out = { ...f, renewsAt: t(f.renewsAt) };
      break;
    case "deadline":
      out = { ...f, dueAt: t(f.dueAt) };
      break;
    case "event":
      out = { ...f, startsAt: t(f.startsAt), endsAt: opt(f.endsAt) };
      break;
    case "booking":
      out = {
        ...f,
        startsAt: t(f.startsAt),
        endsAt: opt(f.endsAt),
        balanceDue:
          f.balanceDue === undefined
            ? undefined
            : { amount: f.balanceDue.amount, dueAt: t(f.balanceDue.dueAt) },
      };
      break;
    case "offer":
      out = { ...f, startsAt: opt(f.startsAt) };
      break;
    case "delivery":
      out = { ...f, eta: opt(f.eta) };
      break;
    case "receipt":
    case "pr":
    case "alert":
      out = f;
      break;
  }
  // Drop the `undefined`s the spreads left: the stored jsonb has no such keys.
  return MailFactSchema.parse(JSON.parse(JSON.stringify(out)));
}

/**
 * When a fact happens (design §1.5: `fact.startsAt ?? fact.dueAt ??
 * fact.expiresAt`, plus a renewal's date and a delivery's ETA). Null: an
 * undated fact. An offer's date is not one (Upcoming leaves offers out).
 */
export function factWhen(f: MailFact): Date | null {
  switch (f.kind) {
    case "code":
      return f.expiresAt === undefined ? null : new Date(f.expiresAt);
    case "bill":
      return f.dueAt === undefined ? null : new Date(f.dueAt);
    case "renewal":
      return new Date(f.renewsAt);
    case "deadline":
      return new Date(f.dueAt);
    case "event":
    case "booking":
      return new Date(f.startsAt);
    case "delivery":
      return f.eta === undefined ? null : new Date(f.eta);
    case "offer":
    case "receipt":
    case "pr":
    case "alert":
      return null;
  }
}

/** Until when a message needs you because of its fact: a code until it expires. Null: no end. */
export function factNeedsUntil(f: MailFact): Date | null {
  return f.kind === "code" && f.expiresAt !== undefined
    ? new Date(f.expiresAt)
    : null;
}

/** What a card's link does (design §4); the url is always the message's own. */
export const MAIL_LINK_ACTIONS = [
  "track",
  "open",
  "book",
  "manage",
  "check",
] as const;
export type MailLinkAction = (typeof MAIL_LINK_ACTIONS)[number];

/** At most this many links on a card. */
export const MAIL_FACT_LINKS_MAX = 4;

export const MailFactLinkSchema = z.object({
  action: z.enum(MAIL_LINK_ACTIONS),
  url: z.url({ protocol: /^https$/ }),
});
export type MailFactLink = z.infer<typeof MailFactLinkSchema>;
