import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { sessionHandoffCapability } from "./internal/capability";
import { handoffTool } from "./internal/tool";

export { Handoff } from "./internal/successor";
export type {
  HandoffClaim,
  HandoffInput,
  HandoffSuccessorEntry,
} from "./internal/successor";

export default {
  description:
    "The handoff MCP tool, granted by session.handoff (every supervisor's root): closes the conversation through exit_clean's path (push-and-exit's requestCleanExit — refused while an exit precondition fails; open decisions carry over) and hands its work to a fresh conversation with the caller's note. Where the next conversation runs is a successor's (Handoff.Successor — at most one claims a conversation: a supervisor role launches its next session as a new task); with none, it continues in place — a fresh conversation on the same task and attempt, the task's prompt then the note as its first turn, the task never settled in between, so its tree, decisions and workers stay where they are.",
  contributions: [sessionHandoffCapability],
  register: [handoffTool],
} satisfies ServerPluginDefinition;
