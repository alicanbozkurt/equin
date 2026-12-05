import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { KeepInFork } from "@plugins/database/plugins/admin/server";
import { _pageBlockDocs } from "../server/internal/tables";

export default {
  description:
    "Page collaboration, desktop half: page_block_docs declared copied into every worktree fork (the documents pages are edited from).",
  contributions: [
    KeepInFork({
      table: _pageBlockDocs,
      reason:
        "The collaborative document of each page block, the source its text is edited from.",
    }),
  ],
} satisfies MachinePluginDefinition;
