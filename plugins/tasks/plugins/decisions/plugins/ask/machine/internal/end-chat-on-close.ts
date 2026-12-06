import { z } from "zod";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import { findSubjectTask } from "@plugins/tasks/plugins/task-subject/server";
import { listConversationsForDisplay } from "@plugins/tasks/plugins/tasks-core/server";
import { endThread } from "@plugins/conversations/plugins/agent-thread/machine";
import { DECISION_ASK_SUBJECT_KIND } from "../../core";

/**
 * A decision closed: its side chat is over too. Ends every conversation of
 * the decision's chat task still open (not `done`) through agent-thread's
 * `endThread` — the same settlement as the thread's × (the agent stops, the
 * task reads `done`, the link stays; a reply resumes it). A decision with no
 * chat does nothing; so does a reopen (no event) — the chat resumes when the
 * user replies.
 *
 * Bound to `decision.closed` with the decision id taken from the event, keyed
 * on it: a close and its retry are one run.
 */
export const endChatOnDecisionClosedJob = defineJob({
  name: "tasks.decisions.ask.end-chat-on-close",
  description:
    "Ends a decision's side chat once the decision is closed: its open conversations closed, its task done.",
  // seconds: a git standing read and an agent stop per open conversation (one, in practice).
  hold: "seconds",
  input: z.object({ decisionId: z.string() }),
  event: z.never(),
  dedup: { key: ({ decisionId }) => decisionId },
  maxAttempts: 3,
  run: async ({ input: { decisionId } }) => {
    const taskId = await findSubjectTask({
      kind: DECISION_ASK_SUBJECT_KIND,
      id: decisionId,
    });
    if (taskId === null) return;
    const conversations = await listConversationsForDisplay([taskId]);
    for (const conversation of conversations)
      if (conversation.status !== "done")
        await endThread(conversation, {
          by: "host",
          why: "its decision closed",
        });
  },
});
