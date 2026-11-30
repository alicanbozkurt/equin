import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { sessionHandoffCapability } from "./internal/capability";
import { handoffTool } from "./internal/tool";

export default {
  description:
    "The handoff MCP tool, granted by session.handoff (every supervisor's root): closes the conversation through exit_clean's path (push-and-exit's requestCleanExit — refused while an exit precondition fails; open decisions carry over), settling its task, after recording the caller's note for the task that continues the work (tasks/orchestration/handoff's recordHandoff, which launches that successor once the task has ended). Refused before closing when nothing can continue the task (an owned mandate no successor claims).",
  contributions: [sessionHandoffCapability],
  register: [handoffTool],
} satisfies ServerPluginDefinition;
