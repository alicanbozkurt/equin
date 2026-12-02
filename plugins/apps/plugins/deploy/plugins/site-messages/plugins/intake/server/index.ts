import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { ExcludeFromChangeFeed } from "@plugins/network/plugins/live/plugins/change-feed/server";
import { IdKinds } from "@plugins/ids/server";
import { rawEndpointHandler } from "@plugins/infra/plugins/endpoints/server";
import {
  askMailCheckEndpoint,
  resendEventsEndpoint,
  sendSiteMessageEndpoint,
  siteMailSendIdKind,
  siteMessageIdKind,
} from "../core";
import {
  siteMessagesConfirmJob,
  siteMessagesMailCheckJob,
  siteMessagesNotifyJob,
} from "./internal/notify-job";
import {
  siteMailSendsRetention,
  siteMessagesSpamRetention,
} from "./internal/retention";
import { siteMessagesMirrorContributions } from "./internal/mirror";
import {
  handleAskMailCheck,
  handleResendEvents,
  handleSendSiteMessage,
} from "./internal/routes";
import { siteMailSends, siteMessages } from "./internal/tables";

// A demo's seed stores received messages through this.
export { insertReceivedSiteMessage } from "./internal/received";
// The deploy app's inbox reads the mirrored copy of site_messages with it;
// the mail-flow sink parses site_mail_sends rows with the other.
export { siteMailSends, siteMessages } from "./internal/tables";

export default {
  description:
    "Owns site_messages: the public POST /api/site-messages endpoint (body capped at 8 KB; honeypot, a send under three seconds or a bot user agent stored as spam and still answered sent; 3 per 10 minutes and 10 per day per salted IP hash, the IP never stored), the site-messages.notify job emailing each accepted message through Resend from the approved RESEND_API_KEY deploy secret (not-configured without one, at most 30 emails a day, the rest held and counted in the next), the site-messages.confirm job emailing the visitor a copy so they know it arrived (at most 30 a day and 3 a day per address), the 30-day spam sweep, and the site_messages mirror set the deploy app copies (ip_hash omitted). Owns site_mail_sends: one row per email the site sends to its own address (each notification, and the site-messages.mail-check job's marked check email every 4 hours, and one at once on the host-only POST /api/host-only/site-messages/mail-check the computer's Email row asks over SSH — refused while one is being sent, within 2 min of the newest and past 24 checks a day), tagged in Resend so the public POST /api/site-messages/resend-events webhook (Svix-signed with the optional RESEND_WEBHOOK_SECRET deploy secret, 503 without it) records whether each was delivered, delayed, bounced, complained of, suppressed or failed — on the notified message too; its own site_mail_sends mirror set and a 30-day sweep.",
  httpRoutes: {
    [sendSiteMessageEndpoint.route]: rawEndpointHandler(
      sendSiteMessageEndpoint,
      handleSendSiteMessage,
    ),
    [resendEventsEndpoint.route]: rawEndpointHandler(
      resendEventsEndpoint,
      handleResendEvents,
    ),
    [askMailCheckEndpoint.route]: rawEndpointHandler(
      askMailCheckEndpoint,
      handleAskMailCheck,
    ),
  },
  contributions: [
    IdKinds.Kind({ kind: siteMessageIdKind }),
    IdKinds.Kind({ kind: siteMailSendIdKind }),
    // Public traffic writes it; nothing renders it live here (the deploy
    // app's inbox reads its mirrored copy), so a change-feed trigger would be
    // pure notify churn driven by internet traffic.
    ExcludeFromChangeFeed({
      table: siteMessages,
      reason:
        "Written by the public contact form; no live-state resource reads it — the deploy app's inbox reads its mirrored copy (site-mirror), whose own change signal is the mirror's.",
    }),
    ExcludeFromChangeFeed({
      table: siteMailSends,
      reason:
        "Written by the box's email jobs and Resend's public webhook; no live-state resource reads it — the computer reads its mirrored copy through a sink (site-mirror), whose own change signal is the mirror's.",
    }),
    // The site_messages mirror set (the deploy app's site-mirror copies it,
    // without ip_hash) and the site_mail_sends one (read through a sink).
    ...siteMessagesMirrorContributions,
  ],
  register: [
    siteMessagesNotifyJob,
    siteMessagesConfirmJob,
    siteMessagesMailCheckJob,
    siteMessagesSpamRetention,
    siteMailSendsRetention,
  ],
} satisfies ServerPluginDefinition;
