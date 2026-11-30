import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Reports } from "@plugins/reports/web";
import { ServiceLogDetachedSummary } from "./components/service-log-detached-summary";

export default {
  description:
    "Service-log-detached report renderer: a one-line Debug → Reports summary for the service-log-detached kind (service, why its output is not relayed, when its log was last written).",
  contributions: [
    Reports.KindView({
      match: "service-log-detached",
      component: ServiceLogDetachedSummary,
    }),
  ],
} satisfies PluginDefinition;
