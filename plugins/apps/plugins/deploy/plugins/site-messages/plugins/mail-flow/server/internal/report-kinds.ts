import { z } from "zod";
import { ReportKind, type ReportRow } from "@plugins/reports/server";

// Every critical state of the Email row's site-side steps also lands in the
// reports funnel, not only as a dot: the 2026-11-23…26 outage (mail to and
// from equin.ai broken ~2.5 days) alerted nowhere. Each kind is deduped on
// WHAT is wrong, so a standing problem is one row with a rising count, and its
// bell re-arms a few times a day while it stands.

const TAG = "[email]";

export const SITE_MAIL_DELIVERY_KIND = "site-mail-delivery";
export const SITE_MAIL_MISSING_KIND = "site-mail-canary-missing";
export const SITE_MAIL_ROUTING_KIND = "site-mail-routing";
const COOLDOWN_MS = 6 * 60 * 60 * 1000;

const FIX =
  "Open the health report's **Email** row: the path a mail takes (the site → " +
  "Resend → the MX record → Cloudflare Email Routing → Gmail → the Mail app), " +
  "with the diagnosis and its fix on the step that caused it.";

// ── A send to the site's own address did not reach it ────────────────────

export const SiteMailDeliveryPayloadSchema = z.object({
  deploymentId: z.string(),
  sendId: z.string(),
  purpose: z.enum(["notify", "canary"]),
  contact: z.string(),
  /** Resend's delivery verdict, or `refused` when Resend refused the send itself. */
  problem: z.enum(["bounced", "complained", "suppressed", "failed", "refused"]),
  detail: z.string().nullable(),
  at: z.string(),
});
export type SiteMailDeliveryPayload = z.infer<
  typeof SiteMailDeliveryPayloadSchema
>;

const PROBLEM_WORDS: Record<SiteMailDeliveryPayload["problem"], string> = {
  bounced: "bounced",
  complained: "was reported as spam",
  suppressed: "was not sent: the address is on Resend's suppression list",
  failed: "could not be sent",
  refused: "was refused by Resend",
};

export function siteMailDeliverySummary(d: SiteMailDeliveryPayload): string {
  const what =
    d.purpose === "notify" ? "A visitor notification" : "The mail check";
  return `${TAG} ${what} to ${d.contact} ${PROBLEM_WORDS[d.problem]}`;
}

export const siteMailDeliveryKind = ReportKind({
  kind: SITE_MAIL_DELIVERY_KIND,
  schema: SiteMailDeliveryPayloadSchema,
  fingerprint: (d: SiteMailDeliveryPayload) =>
    `site-mail-delivery:${d.deploymentId}:${d.problem}`,
  meta: {
    tag: TAG,
    notif: "Mail to the site's address did not arrive",
    variant: "error",
    category: "error",
    notifCooldownMs: COOLDOWN_MS,
  },
  renderTask: (row: ReportRow) => {
    const d = SiteMailDeliveryPayloadSchema.parse(row.data);
    return {
      title: siteMailDeliverySummary(d),
      description: [
        `**${siteMailDeliverySummary(d)}** (${d.at}, send \`${d.sendId}\`).`,
        "",
        d.detail === null ? "" : `Resend's words: ${d.detail}`,
        "",
        d.purpose === "notify"
          ? "A visitor wrote through the site and you were not told: read it in Deploy → the site → Messages."
          : "Every later notification shares this fate until it is fixed.",
        "",
        FIX,
      ].join("\n"),
    };
  },
});

// ── The mail check never arrived ─────────────────────────────────────────

export const SiteMailMissingPayloadSchema = z.object({
  deploymentId: z.string(),
  sendId: z.string(),
  contact: z.string(),
  account: z.string(),
  sentAt: z.string(),
  /** Resend's delivery verdict when the deadline passed (null: no event). */
  delivery: z.string().nullable(),
});
export type SiteMailMissingPayload = z.infer<
  typeof SiteMailMissingPayloadSchema
>;

export function siteMailMissingSummary(d: SiteMailMissingPayload): string {
  return `${TAG} The mail check sent to ${d.contact} never reached ${d.account}`;
}

export const siteMailMissingKind = ReportKind({
  kind: SITE_MAIL_MISSING_KIND,
  schema: SiteMailMissingPayloadSchema,
  fingerprint: (d: SiteMailMissingPayload) =>
    `site-mail-canary-missing:${d.deploymentId}`,
  meta: {
    tag: TAG,
    notif: "Mail to the site's address is not arriving",
    variant: "error",
    category: "error",
    notifCooldownMs: COOLDOWN_MS,
  },
  renderTask: (row: ReportRow) => {
    const d = SiteMailMissingPayloadSchema.parse(row.data);
    return {
      title: siteMailMissingSummary(d),
      description: [
        `**${siteMailMissingSummary(d)}**: sent ${d.sentAt}, not in the Inbox or Spam 15 minutes later` +
          (d.delivery === "delivered"
            ? " — Resend says the receiving server accepted it, so something after the MX dropped it."
            : "."),
        "",
        FIX,
      ].join("\n"),
    };
  },
});

// ── The domain's MX or forwarding rule sends the mail nowhere ────────────

export const SiteMailRoutingPayloadSchema = z.object({
  domain: z.string(),
  contact: z.string(),
  problem: z.enum([
    "mx-elsewhere",
    "mx-none",
    "routing-disabled",
    "no-rule",
    "dropped",
  ]),
  detail: z.string(),
});
export type SiteMailRoutingPayload = z.infer<
  typeof SiteMailRoutingPayloadSchema
>;

export function siteMailRoutingSummary(d: SiteMailRoutingPayload): string {
  return `${TAG} ${d.detail}`;
}

export const siteMailRoutingKind = ReportKind({
  kind: SITE_MAIL_ROUTING_KIND,
  schema: SiteMailRoutingPayloadSchema,
  fingerprint: (d: SiteMailRoutingPayload) =>
    `site-mail-routing:${d.domain}:${d.problem}`,
  meta: {
    tag: TAG,
    notif: "Mail to the site's domain goes nowhere",
    variant: "error",
    category: "error",
    notifCooldownMs: COOLDOWN_MS,
  },
  renderTask: (row: ReportRow) => {
    const d = SiteMailRoutingPayloadSchema.parse(row.data);
    return {
      title: siteMailRoutingSummary(d),
      description: [
        `**${d.detail}.** Mail to ${d.contact} — the site's own notifications included — is refused or lost.`,
        "",
        FIX,
      ].join("\n"),
    };
  },
});
