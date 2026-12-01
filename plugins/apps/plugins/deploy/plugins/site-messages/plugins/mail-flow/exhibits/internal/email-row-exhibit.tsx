import type { ComponentType } from "react";
import { Surface } from "@plugins/primitives/plugins/css/plugins/surface/web";
import { HealthLineView } from "@plugins/shell/plugins/health-report/web";
import { useDateFormatter } from "@plugins/fields/plugins/date/plugins/format/web";
import { EmailFlowView } from "@plugins/apps/plugins/mail/plugins/health/web";
import {
  emailFlow,
  type EmailHopEntry,
  type EmailHopId,
} from "@plugins/apps/plugins/mail/plugins/health/core";
import {
  MailAppCalloutView,
  mailAppHop,
  mailHealthOf,
} from "@plugins/apps/plugins/mail/plugins/cache/web";
import { SITE_MAIL_DOMAIN, siteMailHops } from "../../core";
import {
  GmailCalloutView,
  MxCalloutView,
  ResendCalloutView,
  RoutingCalloutView,
  SiteCalloutView,
  type Site,
} from "../../web/components/callouts";
import { MailCheckLeadView } from "../../web/components/lead";
import { clockOf } from "../../web/internal/use-site-mail-hops";
import { factsOf, NOW, type EmailState } from "./states";

const NAMES: Record<EmailHopId, string> = {
  site: SITE_MAIL_DOMAIN,
  resend: "Resend",
  mx: "MX record",
  routing: "Cloudflare Email Routing",
  gmail: "Gmail",
  mailapp: "Mail app",
};

/**
 * The Email row in one of the prototype's states, expanded, drawn from the
 * same parts the live row uses — every step's verdict from its owner's pure
 * function on that state's facts, every callout its owner's view. Inert.
 */
export function EmailRowExhibit({ state }: { state: EmailState }) {
  const fmt = useDateFormatter();
  const f = factsOf(state);
  const site = f.site.kind === "site" ? (f.site as Site) : null;
  const { hops, lead } = siteMailHops(f.site, f.mail, NOW, clockOf(fmt, NOW));
  const mail = mailAppHop(
    mailHealthOf(f.account, fmt),
    f.account.kind === "none" ? null : f.account.address,
  );
  const entries: EmailHopEntry[] = [
    ...(Object.keys(hops) as (keyof typeof hops)[]).map((hop) => ({
      hop,
      name: NAMES[hop],
      status: hops[hop],
    })),
    { hop: "mailapp", name: NAMES.mailapp, status: mail },
  ];
  const flow = emailFlow(entries);
  const callouts = new Map<EmailHopId, ComponentType>([
    ["site", () => <SiteCalloutView site={site} />],
    ["resend", () => <ResendCalloutView site={site} />],
    ["mx", () => <MxCalloutView site={site} />],
    ["routing", () => <RoutingCalloutView site={site} />],
    ["gmail", () => <GmailCalloutView site={site} />],
    ["mailapp", () => <MailAppCalloutView status={f.account} />],
  ]);
  const leads =
    lead === null ? [] : [<MailCheckLeadView key="lead" lead={lead} />];
  return (
    <div inert>
      <Surface level="overlay" className="rounded-xl border p-xs">
        <HealthLineView
          status={flow.status}
          title="Email"
          detail={() => (
            <EmailFlowView flow={flow} callouts={callouts} leads={leads} />
          )}
          defaultOpen
        />
      </Surface>
    </div>
  );
}
