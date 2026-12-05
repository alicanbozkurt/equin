import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { KeepInFork } from "@plugins/database/plugins/admin/server";
import { _conversationTurns } from "../server/internal/tables";
import { turnUnverifiedKind } from "./internal/report-kinds";

export default {
  description:
    "The turn ledger, desktop-only half: the retired turn-unverified report kind (nothing files it; kept registered while old rows remain).",
  contributions: [
    KeepInFork({
      table: _conversationTurns,
      reason:
        "The turns of the inherited conversations, which their views and an agent reading a transcript draw from.",
    }),
    turnUnverifiedKind,
  ],
} satisfies MachinePluginDefinition;
