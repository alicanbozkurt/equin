import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { KeepInFork } from "@plugins/database/plugins/admin/server";
import { _searchDocuments } from "../server/internal/tables";

export default {
  description:
    "Search engine, desktop half: search_documents declared copied into every worktree fork (nothing rebuilds the index on boot).",
  contributions: [
    KeepInFork({
      table: _searchDocuments,
      reason:
        "The search index over the kept pages: nothing rebuilds it on boot, so an empty copy would leave search empty in the fork.",
    }),
  ],
} satisfies MachinePluginDefinition;
