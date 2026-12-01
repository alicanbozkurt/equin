import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { parsedText } from "@plugins/database/plugins/sql-column/server";
import { storedIdSchema } from "@plugins/ids/core";
import { idColumn } from "@plugins/ids/server";
import { VisitorSpamReasonSchema } from "@plugins/apps/plugins/deploy/plugins/visitor-guard/core";
import {
  MailDeliverySchema,
  NotifyStateSchema,
  SiteMailPurposeSchema,
  SiteMessageVerdictSchema,
  siteMailSendIdKind,
  siteMessageIdKind,
} from "../../core";

/**
 * One message a visitor sent through the site's contact form — kept whatever
 * became of it, so nothing a person wrote is lost silently. Spam rows go after
 * `SPAM_RETENTION_DAYS` (`retention.ts`); accepted ones are kept.
 *
 * The visitor's IP is never stored: `ip_hash` is `sha256(install salt ‖ ip)`
 * (`apps/deploy/visitor-guard`'s `ipHash`), read only by the rate limiter.
 *
 * Mirrored to the deploy app (`mirror.ts`) without `ip_hash`, which never
 * leaves the box. The intake always writes one; the column is nullable only
 * because a mirror set's omitted column must be (table-mirror/source).
 */
export const siteMessages = pgTable(
  "site_messages",
  {
    id: idColumn(siteMessageIdKind),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    // What the visitor wrote.
    message: text("message").notNull(),
    replyTo: text("reply_to").notNull(),
    // Where it came from.
    host: text("host").notNull(),
    page: text("page").notNull(),
    ipHash: text("ip_hash"),
    // What the intake decided.
    verdict: parsedText("verdict", SiteMessageVerdictSchema).notNull(),
    /** Set exactly when `verdict` is `spam`. */
    spamReason: parsedText("spam_reason", VisitorSpamReasonSchema),
    // The notification email.
    notifyState: parsedText("notify_state", NotifyStateSchema).notNull(),
    /** The provider's (or the network's) last error; null once sent. */
    notifyError: text("notify_error"),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    // What Resend's webhook last said of the notification (its send's row in
    // `site_mail_sends` holds the same): null until an event arrives, or
    // without the webhook secret.
    notifyDelivery: parsedText("notify_delivery", MailDeliverySchema),
    /** One line of the provider's words for a delivery problem. */
    notifyDeliveryDetail: text("notify_delivery_detail"),
    /** When the event behind `notify_delivery` happened (Resend's clock). */
    notifyDeliveryAt: timestamp("notify_delivery_at", { withTimezone: true }),
    // The confirmation email: a copy of the message, sent to the visitor so
    // they know it arrived. The same states as the notification; rows from
    // before confirmations existed read `skipped`.
    confirmState: parsedText("confirm_state", NotifyStateSchema)
      .notNull()
      .default("skipped"),
    /** The provider's (or the network's) last error; null once sent. */
    confirmError: text("confirm_error"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  },
  (t) => [
    index("site_messages_ip_hash_created_at_idx").on(t.ipHash, t.createdAt),
    index("site_messages_created_at_idx").on(t.createdAt),
    index("site_messages_notify_state_idx").on(t.notifyState, t.notifiedAt),
    index("site_messages_confirm_state_idx").on(t.confirmState, t.confirmedAt),
  ],
);

/**
 * One email the site sent to its own address (`CONTACT_EMAIL`): a message's
 * notification (`purpose: notify`, `message_id` set) or the scheduled mail
 * check (`canary`). Written `pending` before the send (its id travels as the
 * Resend tag `equin_send`, so a webhook event can name the row even before
 * the send's answer was stored), then `sent` with Resend's `email_id`, or
 * `failed` / `not-configured`. Resend's webhook stamps the `delivery*` facts.
 *
 * Mirrored whole (`mirror.ts`, the `site_mail_sends` set) and swept after
 * `MAIL_SEND_RETENTION_DAYS` (`retention.ts`). Holds no visitor data: the
 * recipient is the site's own address.
 */
export const siteMailSends = pgTable(
  "site_mail_sends",
  {
    id: idColumn(siteMailSendIdKind),
    purpose: parsedText("purpose", SiteMailPurposeSchema).notNull(),
    /** The message a `notify` send is about; null for a `canary`. */
    messageId: parsedText("message_id", storedIdSchema(siteMessageIdKind)),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    // The send.
    sendState: parsedText("send_state", NotifyStateSchema).notNull(),
    /** The provider's (or the network's) last error; null once sent. */
    sendError: text("send_error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** Resend's id of the email, once it accepted it. */
    emailId: text("email_id"),
    // What Resend's webhook last said became of it.
    delivery: parsedText("delivery", MailDeliverySchema),
    /** One line of the provider's words for a delivery problem. */
    deliveryDetail: text("delivery_detail"),
    /** When the event behind `delivery` happened (Resend's clock). */
    deliveryAt: timestamp("delivery_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("site_mail_sends_email_id_idx").on(t.emailId),
    index("site_mail_sends_created_at_idx").on(t.createdAt),
    index("site_mail_sends_message_id_idx").on(t.messageId),
  ],
);
