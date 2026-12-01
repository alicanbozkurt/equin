import { z } from "zod";

// What Cloudflare Email Routing is, as data a judge can read: its MX hosts,
// its SPF include, its rules — and the pure judgements over them, shared by
// the deploy CLI (`deploy check-edge --mx cloudflare`) and the health
// report's Email row (`apps/deploy/site-messages/mail-flow`).

/** Cloudflare Email Routing's MX hosts: `route1/2/3.mx.cloudflare.net`. */
const ROUTING_MX = /^route\d+\.mx\.cloudflare\.net\.?$/i;

/** The SPF mechanism Cloudflare Email Routing asks the domain to publish. */
export const CLOUDFLARE_SPF_INCLUDE = "include:_spf.mx.cloudflare.net";

/** Whether one MX host is Cloudflare Email Routing's. */
export function isCloudflareEmailRoutingMx(host: string): boolean {
  return ROUTING_MX.test(host.trim());
}

/** One MX record, as DNS answers it. */
export interface MxRecord {
  exchange: string;
  priority: number;
}

/**
 * Where a domain's MX records send its mail, judged against Cloudflare Email
 * Routing:
 * - `cloudflare` — every MX host is Cloudflare's;
 * - `elsewhere` — at least one is not (`others`): a sender may pick it, and
 *   mail sent there never reaches the forwarding rules (2026-11-23: the MX
 *   still named Namecheap's forwarder after the nameserver move);
 * - `none` — no MX at all: mail to the domain bounces.
 */
export type MxVerdict =
  | { kind: "cloudflare"; hosts: string[] }
  | { kind: "elsewhere"; hosts: string[]; others: string[] }
  | { kind: "none" };

export function judgeMx(records: readonly MxRecord[]): MxVerdict {
  if (records.length === 0) return { kind: "none" };
  const hosts = [...records]
    .sort(
      (a, b) => a.priority - b.priority || a.exchange.localeCompare(b.exchange),
    )
    .map((r) => r.exchange.replace(/\.$/, "").toLowerCase());
  const others = hosts.filter((h) => !isCloudflareEmailRoutingMx(h));
  return others.length === 0
    ? { kind: "cloudflare", hosts }
    : { kind: "elsewhere", hosts, others };
}

/**
 * Whether the domain's SPF record includes Cloudflare Email Routing's. `txt`
 * is DNS's answer: each record as its chunks.
 */
export function spfIncludesCloudflare(
  txt: readonly (readonly string[])[],
): boolean {
  return txt
    .map((chunks) => chunks.join(""))
    .filter((r) => r.toLowerCase().startsWith("v=spf1"))
    .some((r) => r.toLowerCase().split(/\s+/).includes(CLOUDFLARE_SPF_INCLUDE));
}

const MatcherSchema = z.object({
  type: z.string(),
  field: z.string().optional(),
  value: z.string().optional(),
});
const ActionSchema = z.object({
  type: z.string(),
  value: z.array(z.string()).optional(),
});

/** One Email Routing rule (an address rule, or the catch-all), as the API answers it. */
export const EmailRoutingRuleSchema = z.object({
  name: z.string().optional(),
  enabled: z.boolean(),
  matchers: z.array(MatcherSchema),
  actions: z.array(ActionSchema),
});
export type EmailRoutingRule = z.infer<typeof EmailRoutingRuleSchema>;

/** The zone's Email Routing settings: on or off, and Cloudflare's own status. */
export const EmailRoutingSettingsSchema = z.object({
  enabled: z.boolean(),
  /** `ready | unconfigured | misconfigured | misconfigured/locked | unlocked`. */
  status: z.string(),
});
export type EmailRoutingSettings = z.infer<typeof EmailRoutingSettingsSchema>;

/** A zone's Email Routing as one read: settings, address rules, catch-all. */
export interface EmailRouting {
  settings: EmailRoutingSettings;
  rules: EmailRoutingRule[];
  catchAll: EmailRoutingRule;
}

/**
 * What Email Routing does with mail to one address:
 * - `forward` — an enabled rule forwards it (`by`: `rule` for an address
 *   rule, `catch-all` for the catch-all) to `to`;
 * - `dropped` / `worker` — an enabled rule drops it or hands it to a Worker;
 * - `nowhere` — Email Routing is off, or no enabled rule matches it and the
 *   catch-all is disabled: the MX answers 550 (2026-11-25: the catch-all was
 *   left Disabled after the switch). Cloudflare does not log these refusals.
 */
export type EmailRoute =
  | { kind: "forward"; by: "rule" | "catch-all"; to: string[] }
  | { kind: "dropped"; by: "rule" | "catch-all" }
  | { kind: "worker"; by: "rule" | "catch-all" }
  | { kind: "nowhere"; why: "routing-disabled" | "no-rule" };

function actionRoute(
  rule: EmailRoutingRule,
  by: "rule" | "catch-all",
): EmailRoute {
  const action = rule.actions[0];
  if (action?.type === "forward")
    return { kind: "forward", by, to: action.value ?? [] };
  if (action?.type === "worker") return { kind: "worker", by };
  return { kind: "dropped", by };
}

export function routeFor(address: string, routing: EmailRouting): EmailRoute {
  if (!routing.settings.enabled)
    return { kind: "nowhere", why: "routing-disabled" };
  const want = address.toLowerCase();
  const rule = routing.rules.find(
    (r) =>
      r.enabled &&
      r.matchers.some(
        (m) =>
          m.type === "literal" &&
          m.field === "to" &&
          m.value?.toLowerCase() === want,
      ),
  );
  if (rule !== undefined) return actionRoute(rule, "rule");
  if (routing.catchAll.enabled)
    return actionRoute(routing.catchAll, "catch-all");
  return { kind: "nowhere", why: "no-rule" };
}
