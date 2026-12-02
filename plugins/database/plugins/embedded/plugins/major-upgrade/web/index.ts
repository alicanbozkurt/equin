import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { HealthReport } from "@plugins/shell/plugins/health-report/web";
import { useClusterHealth } from "./internal/use-cluster-health";

export default {
  description:
    "The health report's Database cluster row: the embedded cluster's PostgreSQL major, info and pulsing while a major upgrade's window is open (its step), attention after a failed or blocked upgrade (why, and the --retry / --check to run), info for 30 days after an upgrade (the old major's data kept until …, pulsing while the statistics pass runs) or while an upgrade is pending, ok otherwise.",
  contributions: [
    HealthReport.Row({
      kind: "status",
      id: "database-cluster",
      title: "Database cluster",
      useStatus: useClusterHealth,
    }),
  ],
} satisfies PluginDefinition;
