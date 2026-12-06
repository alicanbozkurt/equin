import { HttpError } from "@plugins/infra/plugins/endpoints/core";
import { implementMachine } from "@plugins/infra/plugins/endpoints/machine";
import { deleteConversation } from "@plugins/conversations/server";
import {
  getConversation,
  markConversationClosed,
  type Conversation,
} from "@plugins/tasks/plugins/tasks-core/server";
import { settleTaskOnExit } from "@plugins/conversations/plugins/conversation-view/plugins/drop-and-exit/server";
import { endThread as endThreadEndpoint } from "../../shared/endpoints";

/**
 * End a thread's conversation: the user (its ×) or its host (the decision it
 * was about closed) is finished with it. Settles the task with `exit_clean`'s
 * policy (drop-and-exit's `settleTaskOnExit`): a thread's scratch run has
 * nothing to land, so its attempt records a finished run and the task reads
 * `done` — never dropped, the task stays linked to its host, and a reply
 * resumes it (`in_progress` again). Then closes the conversation and stops its
 * agent: the drop-and-exit handler's shape with the other settlement.
 */
export async function endThread(conversation: Conversation): Promise<void> {
  const { mainSha } = await settleTaskOnExit(conversation, "exit-clean");
  // The ledger pull covers the `main` the settlement just read from git.
  await markConversationClosed(conversation.id, { mainSha });
  await deleteConversation(conversation.id);
}

export const handleEndThread = implementMachine(
  endThreadEndpoint,
  async ({ params }) => {
    const conversation = await getConversation(params.id);
    if (!conversation) throw new HttpError(404, "Conversation not found");
    await endThread(conversation);
    return { ok: true as const };
  },
);
