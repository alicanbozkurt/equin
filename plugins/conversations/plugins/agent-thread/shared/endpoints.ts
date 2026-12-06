import { z } from "zod";
import { defineEndpoint } from "@plugins/infra/plugins/endpoints/core";

/**
 * End a thread: close its conversation and settle its task as a finished run
 * (`exit_clean`'s settlement — nothing to land, so the task reads `done`; a
 * reply resumes it). Predicted for the conversation half only (as every
 * close: tasks-core's `writeConversationClose`); the task's settlement is the
 * server's, read from its push.
 */
export const endThread = defineEndpoint({
  route: "POST /api/conversations/:id/end-thread",
  response: z.object({ ok: z.literal(true) }),
  needsMachine: { feature: "Ending an agent thread" },
});
