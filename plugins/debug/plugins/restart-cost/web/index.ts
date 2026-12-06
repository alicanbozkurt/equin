import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Reports } from "@plugins/reports/web";
import { RestartCostSummary } from "./components/restart-cost-summary";

export default {
  description:
    "Restart-cost report renderer: a one-line Debug → Reports summary for the restart-cost kind.",
  contributions: [
    Reports.KindView({ match: "restart-cost", component: RestartCostSummary }),
  ],
} satisfies PluginDefinition;
