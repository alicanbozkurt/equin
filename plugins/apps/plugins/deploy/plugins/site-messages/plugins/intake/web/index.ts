import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { IdKinds } from "@plugins/ids/web";
import { siteMailSendIdKind, siteMessageIdKind } from "../core";

export { useSendSiteMessage } from "./internal/use-send-site-message";

export default {
  description:
    "useSendSiteMessage() — the contact form's send (sent or rate-limited); a site takes messages by importing this barrel, which pulls the intake's server half into its composition. Registers the site-message (smsg) and site-mail-send (msend) id kinds with the web id registry — the server barrel registers the same kinds.",
  contributions: [
    IdKinds.Kind({ kind: siteMessageIdKind }),
    IdKinds.Kind({ kind: siteMailSendIdKind }),
  ],
} satisfies PluginDefinition;
