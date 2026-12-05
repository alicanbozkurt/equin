import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { KeepInFork } from "@plugins/database/plugins/admin/server";
import { _blocks } from "../server/internal/tables";

export default {
  description:
    "Page editor, desktop half: page_blocks declared copied into every worktree fork (the pages agents read and edit).",
  contributions: [
    KeepInFork({
      table: _blocks,
      reason:
        "The pages themselves, human-authored: agents read and edit them.",
    }),
  ],
} satisfies MachinePluginDefinition;
