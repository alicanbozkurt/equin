import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { ExcludeFromFork } from "@plugins/database/plugins/admin/server";
import { _conversationContextTable } from "../server/internal/tables";

export default {
  description:
    "Context usage, desktop half: the readings table left out of worktree forks (each fork's agents report their own).",
  contributions: [
    ExcludeFromFork({
      table: _conversationContextTable,
      reason:
        "Each conversation's last context reading, drawn only by its context ring: the fork's own agents write their own, and main's never report to the fork.",
    }),
  ],
} satisfies MachinePluginDefinition;
