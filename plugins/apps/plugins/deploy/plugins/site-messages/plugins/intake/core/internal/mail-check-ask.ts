import { z } from "zod";
import { defineEndpoint } from "@plugins/infra/plugins/endpoints/core";
import type { HOST_ONLY_PREFIX } from "@plugins/apps/plugins/deploy/plugins/analytics/plugins/host-only/core";

/**
 * A mail check asked for sooner than this after the newest one is refused:
 * the newest one is the answer (most arrive in seconds).
 */
export const MAIL_CHECK_ASK_COOLDOWN_MS = 2 * 60 * 1000;

/**
 * At most this many mail checks of any kind in 24 h before an ask is
 * refused: the 6 scheduled ones plus 18 asked. Resend's free plan sends 100 a
 * day, shared with the visitor notifications this check exists to protect.
 * The schedule itself is never refused.
 */
export const MAIL_CHECKS_PER_DAY_MAX = 24;

/**
 * A check still `pending` this long after it was created is not being sent:
 * its run died mid-send (the next run's first attempt marks it skipped). It
 * no longer refuses an ask as in flight. The job's 3 attempts of a 15 s send
 * with graphile's backoff end well within it.
 */
export const MAIL_CHECK_PENDING_MAX_MS = 10 * 60 * 1000;

/**
 * What the box did with an ask for a mail check now.
 *
 * - `started` — the mail-check job is enqueued; its send reaches the
 *   computer through the mirror like the scheduled ones. `at` is the box's
 *   clock when it decided: the asked check is the first one created at or
 *   after it (the same clock — no skew to guess across).
 * - `in-flight` — a check is being sent right now (`since`: its creation).
 * - `cooldown` — the newest check is younger than
 *   {@link MAIL_CHECK_ASK_COOLDOWN_MS}; asking again is accepted from `until`.
 * - `daily-cap` — {@link MAIL_CHECKS_PER_DAY_MAX} checks in the last 24 h;
 *   accepted again from `until`.
 */
export const MailCheckAskAnswerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("started"), at: z.string() }),
  z.object({ kind: z.literal("in-flight"), since: z.string() }),
  z.object({ kind: z.literal("cooldown"), until: z.string() }),
  z.object({ kind: z.literal("daily-cap"), until: z.string() }),
]);
export type MailCheckAskAnswer = z.infer<typeof MailCheckAskAnswerSchema>;

/**
 * Send a mail check now, on the box: what the computer's Email row asks
 * after a fix, so the fix is confirmed in a minute instead of at the next
 * 4-hourly check. Host-only (the computer curls it over SSH).
 */
export const askMailCheckEndpoint = defineEndpoint({
  route:
    "POST /api/host-only/site-messages/mail-check" satisfies `POST ${typeof HOST_ONLY_PREFIX}${string}`,
  response: MailCheckAskAnswerSchema,
  internal: {
    why: "curled on the box over SSH by the computer's Email row (Check again)",
  },
});
