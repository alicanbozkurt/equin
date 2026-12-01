import { z } from "zod";
import { db } from "@plugins/database/server";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import { sendEmail } from "@plugins/integrations/plugins/resend/server";
import { readDeploySecret } from "@plugins/apps/plugins/deploy/plugins/deploy-secrets/server";
import { CONTACT_EMAIL } from "@plugins/apps/plugins/website/plugins/shell/core";
import { RESEND_API_KEY, siteMessageIdKind } from "../../core";
import { confirmSiteMessage } from "./confirm";
import { checkSiteMail } from "./mail-sends";
import { notifySiteMessage } from "./notify";
import { awakeTimeoutSignal } from "@plugins/packages/plugins/deadline/core";

/** Attempts before a send is recorded `failed` (graphile backs off between them). */
export const NOTIFY_MAX_ATTEMPTS = 5;
/** One Resend request's own deadline — what makes this a `seconds` job. */
const SEND_TIMEOUT_MS = 15_000;

/**
 * Emails one accepted message to the site's address, reply-to the visitor.
 * Keyed by message, so a re-enqueue collapses; serial, so the daily cap's count
 * is exact. Enqueued by the intake in the row's own transaction.
 */
export const siteMessagesNotifyJob = defineJob({
  name: "site-messages.notify",
  description:
    "Emails you each message a visitor sends through the site's contact form, so you can reply to them.",
  hold: "seconds",
  input: z.object({ messageId: siteMessageIdKind.schema }),
  event: z.never(),
  dedup: { key: (input) => input.messageId },
  serial: true,
  maxAttempts: NOTIFY_MAX_ATTEMPTS,
  async run({ input, ctx }) {
    await notifySiteMessage(db, input.messageId, {
      apiKey: await readDeploySecret(RESEND_API_KEY),
      to: CONTACT_EMAIL,
      send: (apiKey, email) =>
        sendEmail(apiKey, email, {
          signal: AbortSignal.any([
            ctx.signal,
            awakeTimeoutSignal(SEND_TIMEOUT_MS),
          ]),
        }),
      attempt: ctx.attempt,
      maxAttempts: NOTIFY_MAX_ATTEMPTS,
      now: new Date(),
    });
  },
});

/**
 * Emails the visitor a copy of one accepted message, so they know it arrived;
 * reply-to the site's address. Its own job (not a second send in the notify
 * one), so a retry of either email never resends the other. Keyed by message;
 * serial, so the caps' counts are exact. Enqueued with the notify job.
 */
export const siteMessagesConfirmJob = defineJob({
  name: "site-messages.confirm",
  description:
    "Emails each visitor a copy of the message they sent through the site's contact form, so they know it reached you.",
  hold: "seconds",
  input: z.object({ messageId: siteMessageIdKind.schema }),
  event: z.never(),
  dedup: { key: (input) => input.messageId },
  serial: true,
  maxAttempts: NOTIFY_MAX_ATTEMPTS,
  async run({ input, ctx }) {
    await confirmSiteMessage(db, input.messageId, {
      apiKey: await readDeploySecret(RESEND_API_KEY),
      contact: CONTACT_EMAIL,
      send: (apiKey, email) =>
        sendEmail(apiKey, email, {
          signal: AbortSignal.any([
            ctx.signal,
            awakeTimeoutSignal(SEND_TIMEOUT_MS),
          ]),
        }),
      attempt: ctx.attempt,
      maxAttempts: NOTIFY_MAX_ATTEMPTS,
      now: new Date(),
    });
  },
});

/** Attempts of one mail check before it is recorded `failed`. */
export const MAIL_CHECK_MAX_ATTEMPTS = 3;

/**
 * Every 4 hours, a marked email from the site to its own address
 * (`checkSiteMail`): the computer's Mail account looks for its arrival, and
 * Resend's webhook says what became of it. A schedule is the documented
 * exception to no-polling here: mail that fails to arrive sends no signal,
 * so only a check that should have arrived can show it. `perWorktree`, so it
 * runs on a deployed release (never main); without a key it records
 * `not-configured` and sends nothing.
 */
export const siteMessagesMailCheckJob = defineJob({
  name: "site-messages.mail-check",
  description:
    "Sends a marked check email from the site to its own address every few hours, so a break in the mail reaching you shows before a visitor's message is lost.",
  hold: "seconds",
  input: z.object({}),
  event: z.never(),
  dedup: "singleton",
  schedule: { cron: "0 */4 * * *", perWorktree: true },
  maxAttempts: MAIL_CHECK_MAX_ATTEMPTS,
  async run({ ctx }) {
    await checkSiteMail(db, {
      apiKey: await readDeploySecret(RESEND_API_KEY),
      to: CONTACT_EMAIL,
      send: (apiKey, email) =>
        sendEmail(apiKey, email, {
          signal: AbortSignal.any([
            ctx.signal,
            awakeTimeoutSignal(SEND_TIMEOUT_MS),
          ]),
        }),
      attempt: ctx.attempt,
      maxAttempts: MAIL_CHECK_MAX_ATTEMPTS,
      now: new Date(),
    });
  },
});
