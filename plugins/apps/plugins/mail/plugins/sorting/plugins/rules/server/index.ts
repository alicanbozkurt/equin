import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { MailSorting } from "@plugins/apps/plugins/mail/plugins/sorting/server";
import { MAIL_BUILT_IN_RULES } from "../core";

export default {
  description:
    "Mail sorting's built-in sender rules, as MailSorting.Rule data: well-known senders (GitHub and npm to Code, social networks to Social, banks to Money, ticketing to Going out, Google's sign-in alerts to Account & security, …) sorted at stage 1 with no model call; those expecting a fact (a code, a booking, a delivery, an alert) still go through stage 2.",
  contributions: MAIL_BUILT_IN_RULES.map((rule) => MailSorting.Rule(rule)),
} satisfies ServerPluginDefinition;
