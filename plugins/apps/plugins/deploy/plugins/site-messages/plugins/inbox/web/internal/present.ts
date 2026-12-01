import {
  NOTIFY_DELIVERY_OPTIONS,
  NOTIFY_STATE_OPTIONS,
  type SiteMessageRow,
} from "../../core";
import type { BadgeVariant } from "@plugins/primitives/plugins/css/plugins/badge/web";
import type { VisitorSpamReason } from "@plugins/apps/plugins/deploy/plugins/visitor-guard/core";

export const SPAM_REASON_LABEL: Record<VisitorSpamReason, string> = {
  honeypot: "filled the hidden field a person never sees",
  "too-fast": "sent less than three seconds after the form opened",
  "bot-user-agent": "sent by a crawler or an HTTP library",
};

/** A reply to the visitor, from the user's own mail client. */
export function replyHref(replyTo: string): string {
  return `mailto:${replyTo}?subject=${encodeURIComponent("Re: your message")}`;
}

/** A message's first line: what a list row shows of it. */
export function firstLine(message: string): string {
  return message.split("\n")[0]!;
}

/** A chip's words and tone. */
export interface BadgeChip {
  label: string;
  variant: BadgeVariant;
}

/**
 * A message's notification chip: its state, or — once sent and Resend's
 * webhook said what became of it — its delivery ("Email bounced" rather than
 * a plain "Emailed").
 */
export function notifyChip(
  m: Pick<SiteMessageRow, "notifyState" | "notifyDelivery">,
): BadgeChip {
  return m.notifyState === "sent" && m.notifyDelivery !== null
    ? NOTIFY_DELIVERY_OPTIONS[m.notifyDelivery]
    : NOTIFY_STATE_OPTIONS[m.notifyState];
}
