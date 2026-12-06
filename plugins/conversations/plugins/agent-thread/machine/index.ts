import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { handleEndThread } from "./internal/end-thread";
import { endThread as endThreadEndpoint } from "../shared/endpoints";

export { endThread } from "./internal/end-thread";
export type { ThreadEnding } from "./internal/end-thread";

export default {
  description:
    "Agent thread, desktop-only half: POST /api/conversations/:id/end-thread (needsMachine) and endThread(conversation), the one way a thread ends — the task settled as exit_clean settles it (a scratch run has nothing to land: the attempt records a finished run, the task reads done, a reply resumes it), then the conversation closed and its agent stopped.",
  httpRoutes: {
    [endThreadEndpoint.route]: handleEndThread,
  },
} satisfies MachinePluginDefinition;
