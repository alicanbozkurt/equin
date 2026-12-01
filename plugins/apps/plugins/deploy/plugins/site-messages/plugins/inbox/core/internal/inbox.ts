import { nullable } from "@plugins/fields/core";
import { dateField } from "@plugins/fields/plugins/date/plugins/config/core";
import {
  enumTextField,
  textField,
} from "@plugins/fields/plugins/text/plugins/config/core";
import {
  liveCollection,
  type LiveRowsCollection,
} from "@plugins/network/plugins/live/core";
import {
  MAIL_DELIVERIES,
  NOTIFY_STATES,
  SITE_MESSAGE_VERDICTS,
  type MailDelivery,
  type NotifyState,
} from "@plugins/apps/plugins/deploy/plugins/site-messages/plugins/intake/core";
import { VISITOR_SPAM_REASONS } from "@plugins/apps/plugins/deploy/plugins/visitor-guard/core";

/** How a notification's state reads: the list's chip. */
export const NOTIFY_STATE_OPTIONS = {
  pending: { label: "Sending", variant: "live" },
  sent: { label: "Emailed", variant: "success" },
  failed: { label: "Email failed", variant: "failed" },
  "not-configured": { label: "No email key", variant: "attention" },
  throttled: { label: "Held (daily cap)", variant: "attention" },
  skipped: { label: "Not emailed", variant: "muted" },
} as const satisfies Record<NotifyState, { label: string; variant: string }>;

/**
 * How a sent notification's delivery reads, when Resend's webhook said what
 * became of it: in place of plain "Emailed".
 */
export const NOTIFY_DELIVERY_OPTIONS = {
  delivered: { label: "Delivered", variant: "success" },
  delayed: { label: "Email delayed", variant: "attention" },
  bounced: { label: "Email bounced", variant: "failed" },
  complained: { label: "Marked as spam", variant: "failed" },
  suppressed: { label: "Email suppressed", variant: "failed" },
  failed: { label: "Email failed", variant: "failed" },
} as const satisfies Record<MailDelivery, { label: string; variant: string }>;

// The fields of one message, as the inbox lists, filters and searches them.
// `deploymentId` is the scope every read states
// (`scoped({ where: { deploymentId } })`), which only a listed field can be.
const SITE_MESSAGE_FIELDS = {
  replyTo: textField({ label: "From", primary: true }),
  message: textField({ label: "Message" }),
  createdAt: dateField({ label: "Received" }),
  verdict: enumTextField(SITE_MESSAGE_VERDICTS, {
    label: "Verdict",
    options: {
      accepted: { label: "Message", variant: "success" },
      spam: { label: "Spam", variant: "muted" },
    },
  }),
  notifyState: enumTextField(NOTIFY_STATES, {
    label: "Notification",
    options: NOTIFY_STATE_OPTIONS,
  }),
  deploymentId: textField({ label: "Site" }),
};

// On the row, in no list: what the opened message shows.
const SITE_MESSAGE_CARRIED = {
  /** `<deploymentId>/<messageId>` (`siteMessageRowId`): one id across every site's copy. */
  id: textField(),
  /** The intake's own id (`smsg-…`). */
  messageId: textField(),
  host: textField(),
  page: textField(),
  /** Set exactly when `verdict` is `spam`. */
  spamReason: nullable(enumTextField(VISITOR_SPAM_REASONS)),
  /** The provider's (or the network's) last error; null once sent. */
  notifyError: nullable(textField()),
  notifiedAt: nullable(dateField()),
  /** What Resend's webhook last said became of the notification; null: nothing yet. */
  notifyDelivery: nullable(enumTextField(MAIL_DELIVERIES)),
  /** One line of the provider's words for a delivery problem. */
  notifyDeliveryDetail: nullable(textField()),
};

/** How many messages one window of {@link siteMessagesInbox} holds at most. */
export const SITE_MESSAGES_INBOX_MAX_LIMIT = 200;

/**
 * A deployed site's contact-form messages, read from this computer's copy of
 * the site's `site_messages` (`apps/deploy/site-mirror`, the intake's
 * `site_messages` mirror set): a live window, newest first, cut on
 * `(createdAt, id)` and read as key-range pages — every message the box
 * holds, searched and filtered in SQL, with no cap past the paging. Served
 * external (the copy lives in a per-replica schema outside the change feed),
 * notified whenever a sync applies a page. Every read names one deployment
 * (`where: { deploymentId }`).
 */
export const siteMessagesInbox = liveCollection("deploy-site-messages.inbox", {
  fields: SITE_MESSAGE_FIELDS,
  carry: { fields: SITE_MESSAGE_CARRIED },
  id: "id",
  sortable: ["createdAt"],
  default: { orderBy: [["createdAt", "desc"]], limit: 50 },
  maxLimit: SITE_MESSAGES_INBOX_MAX_LIMIT,
  count: true,
});

/** One message: a row of {@link siteMessagesInbox}. */
export type SiteMessageRow =
  typeof siteMessagesInbox extends LiveRowsCollection<infer R> ? R : never;

/**
 * A message's row id: its deployment, then the intake's id. The `:rows` read
 * carries ids alone, so the id names which site's copy to read; within one
 * deployment it orders exactly as the message id does (one shared prefix).
 */
export function siteMessageRowId(
  deploymentId: string,
  messageId: string,
): string {
  return `${deploymentId}/${messageId}`;
}

/** The two halves of a {@link siteMessageRowId}; throws on anything else. */
export function parseSiteMessageRowId(id: string): {
  deploymentId: string;
  messageId: string;
} {
  const slash = id.indexOf("/");
  if (
    slash <= 0 ||
    slash === id.length - 1 ||
    id.indexOf("/", slash + 1) !== -1
  ) {
    throw new Error(
      `deploy-site-messages.inbox: "${id}" is not a <deploymentId>/<messageId> row id`,
    );
  }
  return { deploymentId: id.slice(0, slash), messageId: id.slice(slash + 1) };
}
