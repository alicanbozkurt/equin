import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { closeTaskTool } from "./internal/tool";

export default {
  description:
    "The close_task MCP tool, for a supervisor (tasks.manage): closes a finished worker of its own tree through exit_clean's path (push-and-exit's requestCleanExit — same preconditions, same settlement), so a worker that reported but never exited is one call to clear. It acts on the task's latest conversation only, and is refused, nothing written, while another conversation of the task is open, the worker is not idle since its hand-back (outcome-report's idleAfterHandBack: busy, waiting on something, or the user spoke to it since), or its attempt's work has not landed (attempt-work's standing). Ownership is tasks' (taskOwnerAnswer).",
  register: [closeTaskTool],
} satisfies ServerPluginDefinition;
