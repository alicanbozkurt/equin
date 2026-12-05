import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { ExcludeFromFork } from "@plugins/database/plugins/admin/server";
import { _pageInstructionsDeliveries } from "../server/internal/tables";

export default {
  description:
    "Page instructions, desktop half: the delivery log left out of worktree forks (a missing row only hands instructions again once).",
  contributions: [
    ExcludeFromFork({
      table: _pageInstructionsDeliveries,
      reason:
        "Which conversations were handed which page instructions: a missing row only hands them again once, never skips them.",
    }),
  ],
} satisfies MachinePluginDefinition;
