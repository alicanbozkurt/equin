import { z } from "zod";
import { siteMailSendIdKind, type SiteMailSendId } from "./id-kinds";

/**
 * Why the site sent an email to its own address.
 *
 * - `notify` — a visitor's message (`site_mail_sends.message_id` names it).
 * - `canary` — the scheduled mail check (`site-messages.mail-check`): a
 *   marked email whose arrival the computer's Mail account looks for.
 */
export const SITE_MAIL_PURPOSES = ["notify", "canary"] as const;
export const SiteMailPurposeSchema = z.enum(SITE_MAIL_PURPOSES);
export type SiteMailPurpose = z.infer<typeof SiteMailPurposeSchema>;

/**
 * What Resend's webhook last said became of a sent email (null: nothing yet).
 *
 * - `delivered` — the receiving server accepted it.
 * - `delayed` — the receiving server deferred it; Resend keeps trying.
 * - `bounced` — the receiving server refused it for good.
 * - `complained` — the recipient marked it as spam.
 * - `suppressed` — Resend did not send it: the address is on its suppression
 *   list (an earlier bounce or complaint).
 * - `failed` — Resend could not send it.
 *
 * Every state but `delayed` is terminal.
 */
export const MAIL_DELIVERIES = [
  "delivered",
  "delayed",
  "bounced",
  "complained",
  "suppressed",
  "failed",
] as const;
export const MailDeliverySchema = z.enum(MAIL_DELIVERIES);
export type MailDelivery = z.infer<typeof MailDeliverySchema>;

/** The deliveries that mean the email did not reach its inbox. */
export const MAIL_DELIVERY_PROBLEMS: ReadonlySet<MailDelivery> = new Set([
  "bounced",
  "complained",
  "suppressed",
  "failed",
]);

/** The Resend tag every send to the site's own address carries: its row's id. */
export const MAIL_SEND_TAG = "equin_send";

/**
 * The mail check's subject is this, then its send's id — what the computer's
 * Mail account matches an arrival by ({@link canarySendIdOfSubject}).
 */
export const CANARY_SUBJECT_PREFIX = "equin mail check ";

/** The mail check's subject for one send. */
export function canarySubject(id: SiteMailSendId): string {
  return `${CANARY_SUBJECT_PREFIX}${id}`;
}

/**
 * The send id a mail check's subject names, or null for any other subject
 * (a reply's `Re: ` or a forward's prefix included: only the subject as sent
 * is a mail check).
 */
export function canarySendIdOfSubject(subject: string): SiteMailSendId | null {
  const trimmed = subject.trim();
  if (!trimmed.startsWith(CANARY_SUBJECT_PREFIX)) return null;
  const id = trimmed.slice(CANARY_SUBJECT_PREFIX.length);
  return siteMailSendIdKind.is(id) ? id : null;
}

/** `site_mail_sends` rows are deleted this many days after they were created. */
export const MAIL_SEND_RETENTION_DAYS = 30;
