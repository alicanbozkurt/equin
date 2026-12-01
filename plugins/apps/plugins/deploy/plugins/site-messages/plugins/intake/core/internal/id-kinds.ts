import { defineIdKind, type IdOf } from "@plugins/ids/core";

/** One message a visitor sent through a deployed site (`site_messages.id`). */
export const siteMessageIdKind = defineIdKind({
  prefix: "smsg",
  label: "Site message",
});

export type SiteMessageId = IdOf<typeof siteMessageIdKind>;

/**
 * One email the site sent to its own address (`site_mail_sends.id`): a
 * message's notification, or the scheduled mail check. Sent to Resend as the
 * `equin_send` tag, so a delivery event names its row.
 */
export const siteMailSendIdKind = defineIdKind({
  prefix: "msend",
  label: "Site mail send",
});

export type SiteMailSendId = IdOf<typeof siteMailSendIdKind>;
