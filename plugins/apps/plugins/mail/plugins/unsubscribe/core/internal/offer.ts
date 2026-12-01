import { z } from "zod";
import { MAIL_UNSUBSCRIBE_VIAS } from "./method";

/**
 * Where leaving a sender stands: `offered` (nothing asked yet, or an earlier
 * request undone), `pending` (asked, waiting out the undo window or being
 * sent — Undo cancels it until it goes), `unsubscribed`, `failed` (given up:
 * `error` says why, and it can be asked again).
 */
export const MAIL_UNSUBSCRIBE_STATES = [
  "offered",
  "pending",
  "unsubscribed",
  "failed",
] as const;
export type MailUnsubscribeState = (typeof MAIL_UNSUBSCRIBE_STATES)[number];

/**
 * What a thread row carries of its sender's unsubscribe (the Mail cache's
 * carried `unsubscribe` column): how it is made, who it leaves, how often
 * the user opened that sender's mail, and where a request stands.
 */
export const MailUnsubscribeOfferSchema = z.object({
  via: z.enum(MAIL_UNSUBSCRIBE_VIAS),
  /** The sender key it acts on (Mail sorting's `senderKeyOf`: the list, else the address). */
  senderKey: z.string(),
  /** Who, as the tooltip names them. */
  senderName: z.string(),
  /** The page to open (`link` only: the user unsubscribes there). */
  link: z.string().nullable(),
  /** The sender's messages the cache has seen carrying an unsubscribe, and how many of them were read. */
  seen: z.number().int().nonnegative(),
  opened: z.number().int().nonnegative(),
  state: z.enum(MAIL_UNSUBSCRIBE_STATES),
  /** The pending request (what Undo cancels). */
  requestId: z.string().nullable(),
  /** Why the last request failed (`failed`). */
  error: z.string().nullable(),
});
export type MailUnsubscribeOffer = z.infer<typeof MailUnsubscribeOfferSchema>;

/** The rarely-opened hint (design §6): ≥ 90% unread over ≥ 10 seen. */
export const RARELY_OPENED_MIN_SEEN = 10;
export const RARELY_OPENED_UNREAD_SHARE = 0.9;

export function rarelyOpened(
  o: Pick<MailUnsubscribeOffer, "seen" | "opened">,
): boolean {
  return (
    o.seen >= RARELY_OPENED_MIN_SEEN &&
    (o.seen - o.opened) / o.seen >= RARELY_OPENED_UNREAD_SHARE
  );
}

/** A row's carried column, parsed (null: none, or not this shape — never guessed). */
export function offerOf(
  carried: Readonly<Record<string, unknown>> | null,
): MailUnsubscribeOffer | null {
  if (carried === null) return null;
  return MailUnsubscribeOfferSchema.parse(carried);
}
