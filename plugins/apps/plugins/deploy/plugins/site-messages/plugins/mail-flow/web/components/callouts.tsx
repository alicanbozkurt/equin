import type { ReactNode } from "react";
import { useClockParam, useLive } from "@plugins/network/plugins/live/web";
import { foldResource } from "@plugins/network/plugins/live/plugins/live-state/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Cluster } from "@plugins/primitives/plugins/css/plugins/cluster/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { NewTabButton } from "@plugins/primitives/plugins/link-gesture/plugins/new-tab/web";
import { CheckAgain } from "./check-again";
import {
  SITE_MAIL_TODAY,
  siteMailFlowState,
  type SiteMailFlowState,
} from "../../core";

export type Site = Extract<SiteMailFlowState, { kind: "site" }>;

/** The flow state once known to describe a site; a callout draws nothing before. */
function useSite(): Site | null {
  return foldResource(
    useLive(siteMailFlowState, { today: useClockParam(SITE_MAIL_TODAY) }),
    {
      loading: () => null,
      error: () => null,
      ready: (state) => (state.kind === "site" ? state : null),
    },
  );
}

const domainOf = (contact: string) => contact.slice(contact.indexOf("@") + 1);

/** Cloudflare's dashboard, on one zone's page (the dashboard resolves the account). */
const dash = (domain: string, page: string) =>
  `https://dash.cloudflare.com/?to=/:account/${encodeURIComponent(domain)}/${page}`;

function Lines({
  children,
  fixes,
}: {
  children: ReactNode;
  fixes?: ReactNode;
}) {
  return (
    <Stack gap="sm">
      <Stack gap="xs">{children}</Stack>
      {fixes === undefined ? null : <Cluster gap="xs">{fixes}</Cluster>}
    </Stack>
  );
}

function Line({ children }: { children: ReactNode }) {
  return (
    <Text as="p" variant="caption">
      {children}
    </Text>
  );
}

function Open({ href, label }: { href: string; label: string }) {
  return (
    <NewTabButton href={href} variant="outline">
      {label}
    </NewTabButton>
  );
}

/** The site step: visitors who wrote and were not told. */
export function SiteCalloutView({ site }: { site: Site | null }) {
  if (site === null) return null;
  if (site.notify.problems + site.notify.delayed === 0) {
    return (
      <Lines fixes={<CheckAgain />}>
        <Line>
          <strong>The site stopped sending its mail check.</strong> The box may
          be down, its job queue stuck, or the link to it lost: open the site in
          Deploy.
        </Line>
      </Lines>
    );
  }
  return (
    <Lines>
      <Line>
        <strong>Visitors wrote through the site and you were not told.</strong>{" "}
        Their messages are kept: read them in Deploy → the site → Messages.
      </Line>
    </Lines>
  );
}

/** The Resend step: what Resend did with the newest send, and its fix. */
export function ResendCalloutView({ site }: { site: Site | null }) {
  const s = site?.latestSend;
  if (site == null || s == null) return null;
  if (s.sendState === "not-configured") {
    return (
      <Lines fixes={<CheckAgain />}>
        <Line>
          <strong>The site has no Resend key.</strong> Set and approve
          RESEND_API_KEY in Deploy → the site → Secrets, then deploy.
        </Line>
      </Lines>
    );
  }
  if (s.sendState === "failed") {
    return (
      <Lines
        fixes={
          <>
            <Open
              href="https://resend.com/api-keys"
              label="Open Resend API keys"
            />
            <CheckAgain />
          </>
        }
      >
        <Line>
          <strong>Resend refused the site's email.</strong> {s.sendError}
        </Line>
      </Lines>
    );
  }
  switch (s.delivery) {
    case "suppressed":
      return (
        <Lines
          fixes={
            <>
              <Open href="https://resend.com/emails" label="Open Resend" />
              <CheckAgain />
            </>
          }
        >
          <Line>
            <strong>Resend won't send to {site.contact} any more.</strong> It
            bounced once, so Resend put it on its suppression list: fixing the
            route alone won't bring notifications back. Remove the address from
            the suppression list in Resend.
          </Line>
        </Lines>
      );
    case "bounced":
    case "failed":
    case "complained":
      return (
        <Lines
          fixes={
            <>
              <Open href="https://resend.com/emails" label="Open Resend" />
              <CheckAgain />
            </>
          }
        >
          <Line>
            <strong>
              Mail to {site.contact}{" "}
              {s.delivery === "complained"
                ? "was reported as spam"
                : s.delivery === "failed"
                  ? "could not be sent"
                  : "bounced"}
              .
            </strong>{" "}
            {s.deliveryDetail}
          </Line>
          {s.delivery === "bounced" ? (
            <Line>
              After a bounce Resend suppresses the address: once the route is
              fixed, remove it from the suppression list.
            </Line>
          ) : null}
        </Lines>
      );
    case "delayed":
      return (
        <Lines
          fixes={
            <>
              <Open href="https://resend.com/emails" label="Open Resend" />
              <CheckAgain />
            </>
          }
        >
          <Line>
            <strong>The receiving server is turning mail away for now.</strong>{" "}
            Resend retries for up to 72 h; this turns red if the delay passes 2
            h.
          </Line>
        </Lines>
      );
    case "delivered":
    case null:
      return null;
  }
}

/** The MX step: where the domain's mail goes instead. */
export function MxCalloutView({ site }: { site: Site | null }) {
  const r = site?.routing;
  if (site == null || r == null || r.mx.kind !== "read") return null;
  const domain = domainOf(site.contact);
  const v = r.mx.verdict;
  return (
    <Lines
      fixes={
        <>
          <Open
            href={dash(domain, "dns/records")}
            label="Open Cloudflare DNS"
          />
          <CheckAgain />
        </>
      }
    >
      {v.kind === "cloudflare" ? (
        <Line>
          <strong>{domain}'s SPF record lacks Cloudflare's include.</strong> Add{" "}
          <code>include:_spf.mx.cloudflare.net</code> to it.
        </Line>
      ) : (
        <>
          <Line>
            <strong>
              {v.kind === "none"
                ? `${domain} has no MX record, so mail to it bounces.`
                : `Mail to @${domain} goes to ${v.others.join(", ")}, not Cloudflare Email Routing.`}
            </strong>{" "}
            Resend may count it delivered; nothing arrives.
          </Line>
          <Line>
            Expected <code>MX route1.mx.cloudflare.net</code> (+ route2,
            route3): Cloudflare's Email Routing page adds them.
          </Line>
        </>
      )}
    </Lines>
  );
}

/** The routing step: Cloudflare has nowhere to send the address. */
export function RoutingCalloutView({ site }: { site: Site | null }) {
  const r = site?.routing;
  if (site == null || r == null || r.cloudflare.kind !== "read") return null;
  const route = r.cloudflare.route;
  const domain = domainOf(site.contact);
  return (
    <Lines
      fixes={
        <>
          <Open
            href={dash(domain, "email/routing/routes")}
            label="Open Cloudflare Email Routing"
          />
          <CheckAgain />
        </>
      }
    >
      <Line>
        <strong>
          {route.kind === "nowhere" && route.why === "routing-disabled"
            ? `Email Routing is off for ${domain}.`
            : route.kind === "dropped"
              ? `Cloudflare drops mail to ${site.contact}.`
              : `Cloudflare has nowhere to send ${site.contact}.`}
        </strong>{" "}
        {route.kind === "nowhere" && route.why === "no-rule"
          ? "The catch-all rule is Disabled and no address rule matches, so the MX answers 550 — and Cloudflare logs no such refusal."
          : "Mail to it never reaches Gmail."}
      </Line>
    </Lines>
  );
}

/** The Gmail step: the mail check in Spam, or never seen. */
export function GmailCalloutView({ site }: { site: Site | null }) {
  if (site === null) return null;
  const domain = domainOf(site.contact);
  const spam = site.canaries.some((c) => c.arrival?.mailbox === "spam");
  if (spam) {
    return (
      <Lines
        fixes={
          <>
            <Open
              href="https://mail.google.com/mail/u/0/#settings/filters"
              label="Open Gmail filters"
            />
            <CheckAgain />
          </>
        }
      >
        <Line>
          <strong>Gmail files forwarded @{domain} mail as spam.</strong> Visitor
          notifications land there too.
        </Line>
        <Line>
          Create a filter <code>to:({domain})</code> → Never send it to Spam.
        </Line>
      </Lines>
    );
  }
  return (
    <Lines fixes={<CheckAgain />}>
      <Line>
        <strong>The mail check never arrived.</strong> If Resend says it was
        delivered, the server it reached took it and dropped it: check where the
        MX points and that a rule forwards {site.contact}.
      </Line>
    </Lines>
  );
}

export function SiteCallout() {
  return <SiteCalloutView site={useSite()} />;
}

export function ResendCallout() {
  return <ResendCalloutView site={useSite()} />;
}

export function MxCallout() {
  return <MxCalloutView site={useSite()} />;
}

export function RoutingCallout() {
  return <RoutingCalloutView site={useSite()} />;
}

export function GmailCallout() {
  return <GmailCalloutView site={useSite()} />;
}
