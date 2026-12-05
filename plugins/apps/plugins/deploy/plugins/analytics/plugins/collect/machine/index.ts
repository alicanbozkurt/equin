import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { KeepInFork } from "@plugins/database/plugins/admin/server";
import { analyticsDaily } from "../server/internal/tables";

export default {
  description:
    "Analytics collect, desktop half: analytics_daily declared copied into every worktree fork (daily totals cannot be rebuilt once visits expire).",
  contributions: [
    KeepInFork({
      table: analyticsDaily,
      reason:
        "Daily totals kept for good while raw visits expire after 90 days, so they cannot be rebuilt; the analytics dashboard reads them.",
    }),
  ],
} satisfies MachinePluginDefinition;
