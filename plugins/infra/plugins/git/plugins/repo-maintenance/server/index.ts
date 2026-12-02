import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { repoMaintenanceJob } from "./internal/maintenance-job";

export default {
  description:
    "The hourly git-maintenance.run job (main only): runs `./equin git-maintenance` as a supervised child — the shared repo's object-store upkeep (commit-graph, loose objects packed, small packs consolidated), which git's own auto-maintenance is turned off for.",
  register: [repoMaintenanceJob],
} satisfies ServerPluginDefinition;
