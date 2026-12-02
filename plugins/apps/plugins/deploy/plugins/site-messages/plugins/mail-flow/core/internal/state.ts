import { z } from "zod";
import { clockParam, liveValue } from "@plugins/network/plugins/live/core";
import { defineEndpoint } from "@plugins/infra/plugins/endpoints/core";
import { HOST_QUERY_FAILURE_ARMS } from "@plugins/apps/plugins/deploy/plugins/host-query/core";
import {
  MailCheckAskAnswerSchema,
  MailDeliverySchema,
  NotifyStateSchema,
  SiteMailPurposeSchema,
} from "@plugins/apps/plugins/deploy/plugins/site-messages/plugins/intake/core";
import { CONTACT_EMAIL } from "@plugins/apps/plugins/website/plugins/shell/core";

/** The domain the site's mail goes to (its contact address's): the Email row's first step. */
export const SITE_MAIL_DOMAIN = CONTACT_EMAIL.slice(
  CONTACT_EMAIL.indexOf("@") + 1,
);

/** How long a mail check may take to arrive before it counts as missing. */
export const CANARY_DEADLINE_MS = 15 * 60 * 1000;
/** How often the site sends one (`site-messages.mail-check`, `0 *\/4 * * *`). */
export const CANARY_EVERY_MS = 4 * 60 * 60 * 1000;
/**
 * No new mail check for this long means the site stopped sending them (the
 * box down, its job not running): the round trip is no longer vouched for.
 */
export const CANARY_STALE_MS = CANARY_EVERY_MS + 45 * 60 * 1000;
/** A delivery Resend still retries after this long is no longer a hiccup. */
export const DELAYED_ALARM_MS = 2 * 60 * 60 * 1000;
/** The days the site step counts visitor notifications over, today included. */
export const NOTIFY_WINDOW_DAYS = 7;

/**
 * Today, the reader's local day (`YYYY-MM-DD`): the notification window ends
 * on it. A clock param — the reader fills it (`useClockParam`) and re-pins it
 * at midnight, so the window moves with the day, never with a later write.
 */
export const SITE_MAIL_TODAY = clockParam.day();

const Iso = z.string();

/** One email the site sent to its own address, as this computer last learned it. */
export const MailSendSchema = z.object({
  id: z.string(),
  purpose: SiteMailPurposeSchema,
  createdAt: Iso,
  sendState: NotifyStateSchema,
  sendError: z.string().nullable(),
  sentAt: Iso.nullable(),
  delivery: MailDeliverySchema.nullable(),
  deliveryDetail: z.string().nullable(),
  deliveryAt: Iso.nullable(),
});
export type MailSend = z.infer<typeof MailSendSchema>;

/** Where a mail check landed in the Mail account, and when the Mail app saw it. */
export const CanaryArrivalSchema = z.object({
  mailbox: z.enum(["inbox", "spam"]),
  seenAt: Iso,
});
export type CanaryArrival = z.infer<typeof CanaryArrivalSchema>;

export const CanarySchema = MailSendSchema.extend({
  arrival: CanaryArrivalSchema.nullable(),
});
export type Canary = z.infer<typeof CanarySchema>;

/**
 * The newest mail check asked for from here (Check again) that a box
 * accepted: when (this computer's clock), and the check that answers it —
 * that deployment's first created at or after the box accepted (the box's
 * clock), null until it reaches here.
 */
export const MailCheckAskSchema = z.object({
  askedAt: Iso,
  check: CanarySchema.nullable(),
});
export type MailCheckAsk = z.infer<typeof MailCheckAskSchema>;

/** A domain publishes a handful of MX hosts; more is cut when read (`checkMailRouting`). */
export const MX_HOSTS_MAX = 20;

const MxVerdictSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("cloudflare"),
    hosts: z.array(z.string()).max(MX_HOSTS_MAX),
  }),
  z.object({
    kind: z.literal("elsewhere"),
    hosts: z.array(z.string()).max(MX_HOSTS_MAX),
    others: z.array(z.string()).max(MX_HOSTS_MAX),
  }),
  z.object({ kind: z.literal("none") }),
]);

/** The domain's MX, as DNS answered this computer. */
export const MxReadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("read"), verdict: MxVerdictSchema }),
  z.object({ kind: z.literal("failed"), message: z.string() }),
]);
export type MxRead = z.infer<typeof MxReadSchema>;

const By = z.enum(["rule", "catch-all"]);
const EmailRouteSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("forward"),
    by: By,
    to: z.array(z.string()).max(10),
  }),
  z.object({ kind: z.literal("dropped"), by: By }),
  z.object({ kind: z.literal("worker"), by: By }),
  z.object({
    kind: z.literal("nowhere"),
    why: z.enum(["routing-disabled", "no-rule"]),
  }),
]);

/** What Cloudflare Email Routing does with the contact address, as its API answered. */
export const CloudflareReadSchema = z.discriminatedUnion("kind", [
  /** No Cloudflare account in Settings → Accounts. */
  z.object({ kind: z.literal("not-connected") }),
  /** The token reads no zone for the domain. */
  z.object({ kind: z.literal("no-zone"), zones: z.array(z.string()).max(50) }),
  /** Cloudflare refused a read (a missing permission), in its words. */
  z.object({ kind: z.literal("refused"), message: z.string() }),
  z.object({
    kind: z.literal("read"),
    zoneId: z.string(),
    enabled: z.boolean(),
    status: z.string(),
    route: EmailRouteSchema,
  }),
]);
export type CloudflareRead = z.infer<typeof CloudflareReadSchema>;

/** The routing facts of the contact address's domain, checked on this computer. */
export const MailRoutingSchema = z.object({
  domain: z.string(),
  checkedAt: Iso,
  mx: MxReadSchema,
  /** Whether SPF includes Cloudflare's; null when the TXT lookup failed. */
  spf: z.boolean().nullable(),
  cloudflare: CloudflareReadSchema,
});
export type MailRouting = z.infer<typeof MailRoutingSchema>;

/** The visitor notifications of the last week, as their sends went. */
export const NotifySummarySchema = z.object({
  /** Delivered, or accepted with no delivery event (yet). */
  ok: z.number().int(),
  /** Refused, bounced, complained, suppressed or failed: not notified. */
  problems: z.number().int(),
  /** The oldest of those, so the impact says since when. */
  problemsSince: Iso.nullable(),
  /** Still retried by Resend. */
  delayed: z.number().int(),
  delayedSince: Iso.nullable(),
});
export type NotifySummary = z.infer<typeof NotifySummarySchema>;

/**
 * Everything the Email row's site-side steps read, as one small value.
 *
 * - `none` — no deployed site sends mail to this computer's knowledge (no
 *   send learned, no routing checked): the steps are absent.
 * - `site` — the newest mail checks (each with its arrival), the newest send
 *   of any kind that left the box (the Resend step), the week's visitor
 *   notifications, whether any send ever got a delivery event (Resend's
 *   webhook set up), the routing facts (null: not checked yet), and the
 *   newest mail check asked for from here (Check again; null: never).
 */
export const SiteMailFlowStateSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({
    kind: z.literal("site"),
    contact: z.string(),
    canaries: z.array(CanarySchema).max(3),
    latestSend: MailSendSchema.nullable(),
    notify: NotifySummarySchema,
    deliveryEvents: z.boolean(),
    routing: MailRoutingSchema.nullable(),
    ask: MailCheckAskSchema.nullable(),
  }),
]);
export type SiteMailFlowState = z.infer<typeof SiteMailFlowStateSchema>;

/**
 * The Email row's site-side facts. Pushed: re-read on every write of the
 * sends, arrivals or routing tables. Time passing (a mail check's deadline)
 * needs no write: the reader arms one timer to the next change.
 */
export const siteMailFlowState = liveValue("site-mail-flow.state", {
  params: { today: SITE_MAIL_TODAY },
  schema: SiteMailFlowStateSchema,
});

/**
 * How long a check asked for (Check again) may take to show up before the
 * row stops waiting for it and says the site didn't send it: the box enqueues
 * it at once, and its row reaches here on the box link's doorbell within
 * seconds (a pull at most every 15 s).
 */
export const ASK_SHOW_UP_MS = 3 * 60 * 1000;

/** What one deployment's box answered an ask for a mail check now. */
export const SiteCheckAnswerSchema = z.discriminatedUnion("kind", [
  ...MailCheckAskAnswerSchema.options,
  ...HOST_QUERY_FAILURE_ARMS,
  /** The deployment is gone. */
  z.object({ kind: z.literal("not-found") }),
]);
export type SiteCheckAnswer = z.infer<typeof SiteCheckAnswerSchema>;

/** The most deployments one ask reaches (a handful exist). */
export const ASK_DEPLOYMENTS_MAX = 20;

/**
 * - `no-site` — no deployment sent mail to this computer's knowledge, so
 *   there is no box to ask (the routing is checked again all the same).
 * - `asked` — each sending deployment's box's answer.
 */
export const CheckSiteMailAnswerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("no-site") }),
  z.object({
    kind: z.literal("asked"),
    sites: z
      .array(
        z.object({ deploymentId: z.string(), answer: SiteCheckAnswerSchema }),
      )
      .max(ASK_DEPLOYMENTS_MAX),
  }),
]);
export type CheckSiteMailAnswer = z.infer<typeof CheckSiteMailAnswerSchema>;

/**
 * Check the whole path again now: the contact domain's MX and Email Routing,
 * and a new mail check from every deployed site that sends mail (asked of its
 * box over SSH, bounded there) — so a fix is confirmed in a minute instead
 * of at the next 4-hourly check.
 */
export const checkSiteMailEndpoint = defineEndpoint({
  route: "POST /api/site-mail-flow/check",
  response: CheckSiteMailAnswerSchema,
});
