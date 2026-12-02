import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { pgMajorUpgradeFailedKind } from "./internal/report-kind";

export default {
  description:
    "The pg-major-upgrade-failed report kind: filed through the report outbox by whatever ran the PostgreSQL major upgrader when its window failed and rolled back (still on the old major, or down when the rollback could not start it) or the upgrade is blocked.",
  contributions: [pgMajorUpgradeFailedKind],
} satisfies ServerPluginDefinition;
