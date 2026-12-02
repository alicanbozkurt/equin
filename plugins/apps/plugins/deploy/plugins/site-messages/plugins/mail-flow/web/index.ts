import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { EmailFlow } from "@plugins/apps/plugins/mail/plugins/health/web";
import {
  GmailCallout,
  MxCallout,
  ResendCallout,
  RoutingCallout,
  SiteCallout,
} from "./components/callouts";
import { MailCheckLead } from "./components/lead";
import { SITE_MAIL_DOMAIN } from "../core";
import {
  useGmailHop,
  useMxHop,
  useResendHop,
  useRoutingHop,
  useSiteHop,
} from "./internal/use-site-mail-hops";

export default {
  description:
    "The site-side steps of the health report's Email row, from site-mail-flow.state and the Mail account's status: the site (visitor notifications not delivered or waiting, the mail check gone stale), Resend (the newest send refused, bounced, suppressed, complained, failed or delayed — red after 2 h — or accepted with no delivery events set up), the MX record (Cloudflare's, elsewhere, none, SPF without Cloudflare's include), Cloudflare Email Routing (forwarded, dropped, nowhere; unknown while not connected or refused) and Gmail (the newest settled mail check in the Inbox with its round trip, in Spam, missing after 15 min — unknown, never green, while the Mail app cannot look or the check never left Resend), each step's callout naming the fix (Resend, Cloudflare DNS / Email Routing, a Gmail filter) beside Check again, and the lead line (the mail check every 4 h, its newest send and sighting, Check again). Check again re-checks the routing and asks the site's box for a mail check now; while that check runs the steps it answers pend ('Checking again…') instead of showing the old verdict, and one that never comes back within 3 min is said on the site step. One timer re-reads the steps at the next deadline.",
  contributions: [
    EmailFlow.Lead({ id: "site-mail-check", Line: MailCheckLead }),
    EmailFlow.Hop({
      hop: "site",
      name: SITE_MAIL_DOMAIN,
      useHop: useSiteHop,
      Callout: SiteCallout,
    }),
    EmailFlow.Hop({
      hop: "resend",
      name: "Resend",
      useHop: useResendHop,
      Callout: ResendCallout,
    }),
    EmailFlow.Hop({
      hop: "mx",
      name: "MX record",
      useHop: useMxHop,
      Callout: MxCallout,
    }),
    EmailFlow.Hop({
      hop: "routing",
      name: "Cloudflare Email Routing",
      useHop: useRoutingHop,
      Callout: RoutingCallout,
    }),
    EmailFlow.Hop({
      hop: "gmail",
      name: "Gmail",
      useHop: useGmailHop,
      Callout: GmailCallout,
    }),
  ],
} satisfies PluginDefinition;
