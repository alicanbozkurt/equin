import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { serviceLogDetachedKind } from "./internal/service-log-detached-kind";

export default {
  description:
    "The service-log-detached report kind — filed by the gateway's watchdog through the report outbox when a supervised service's output cannot be relayed into its log: the daemon does not write into its log sink (started by an older gateway, onto a pipe no new relay can read), or the relay failed by itself. Carries why, since when the log was last written and its last lines.",
  contributions: [serviceLogDetachedKind],
} satisfies ServerPluginDefinition;
