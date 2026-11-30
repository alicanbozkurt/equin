import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { IdKinds } from "@plugins/ids/web";
import { siteSubscriberIdKind } from "../core";

export { useSubscribe } from "./internal/use-subscribe";

export default {
  description:
    "useSubscribe() — a signup field's send (subscribed or rate-limited); a site takes signups by importing this barrel, which pulls the intake's server half into its composition. Registers the site-subscriber id kind (sub) with the web id registry — the server barrel registers the same kind.",
  contributions: [IdKinds.Kind({ kind: siteSubscriberIdKind })],
} satisfies PluginDefinition;
