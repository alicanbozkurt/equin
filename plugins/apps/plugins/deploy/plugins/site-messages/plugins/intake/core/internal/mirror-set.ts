/**
 * The site-messages mirror set's id: what the deploy app copies from a
 * deployed site's box (`apps/deploy/site-mirror`) to read its inbox locally.
 * `site_messages` without `ip_hash`; the salt never leaves the box.
 */
export const SITE_MESSAGES_MIRROR_SET_ID = "site_messages";

/**
 * The site-mail-sends mirror set's id: every email the site sent to its own
 * address (notifications and mail checks) with what Resend's webhook said of
 * it, read on the computer through a sink (`apps/deploy/site-messages/mail-flow`).
 */
export const SITE_MAIL_SENDS_MIRROR_SET_ID = "site_mail_sends";
