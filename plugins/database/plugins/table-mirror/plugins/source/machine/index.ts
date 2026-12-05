import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { ExcludeFromFork } from "@plugins/database/plugins/admin/server";
import { tableMirrorLog } from "../server/internal/tables";

export default {
  description:
    "Table-mirror source, desktop half: table_mirror_log left out of worktree forks (a fork is never pulled from).",
  contributions: [
    ExcludeFromFork({
      table: tableMirrorLog,
      reason:
        "The change log a box's replicas read: a fork is never pulled from, and its own replicas (left out too) start again from a full copy.",
    }),
  ],
} satisfies MachinePluginDefinition;
