import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { ExcludeFromFork } from "@plugins/database/plugins/admin/server";
import { _entityVersions } from "../server/internal/tables";

export default {
  description:
    "Version history, desktop half: entity_versions left out of worktree forks (past states, mostly page snapshots; a fork records its own from its first edit and does not have main's).",
  contributions: [
    ExcludeFromFork({
      table: _entityVersions,
      reason:
        "Past states of pages and decisions, mostly page snapshots (~80 MB on main): a fork starts with no history and records its own from its first edit. A trade, not a free drop: a reopened decision's earlier outcome lives only here, so a fork does not have it, and page restore cannot be reproduced on main's history in a fork.",
    }),
  ],
} satisfies MachinePluginDefinition;
