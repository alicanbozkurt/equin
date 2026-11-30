import { z } from "zod";
import { Mcp } from "@plugins/infra/plugins/mcp/server";
import {
  assertChoiceLaunchable,
  ModelChoiceSchema,
} from "@plugins/conversations/plugins/model-provider/core";
import { getModelCatalog } from "@plugins/conversations/plugins/model-provider/plugins/catalog/server";
import { requestCleanExit } from "@plugins/conversations/plugins/conversation-view/plugins/push-and-exit/server";
import {
  getConversation,
  getTask,
} from "@plugins/tasks/plugins/tasks-core/server";
import { granted } from "@plugins/tasks/plugins/orchestration/plugins/mandate/server";
import { asPluginId } from "@plugins/framework/plugins/plugin-id/core";
import { sessionHandoff } from "@plugins/conversations/plugins/conversation-view/plugins/push-and-exit/plugins/capabilities/core";
import { claimOf, type HandoffInput } from "./successor";
import { inPlaceBrief } from "./brief";

function text(t: string) {
  return { content: [{ type: "text" as const, text: t }] };
}

export const handoffTool = Mcp.tool({
  name: "handoff",
  when: granted(sessionHandoff),
  description: `Hand your work over to a fresh conversation and close this one — like \`exit_clean\`, but the work carries on. Use it when this conversation has grown long (its context is full of finished work) and there is still work to watch. Unlike \`compact_context\` (a summary, in this same conversation), the next conversation starts empty, with its system prompt rebuilt, and knows only what you write.

Once this turn ends, this conversation closes and the next one launches:
- On a supervisor role's session, the role's next session (a new task), with the role's own prompt then your \`handoff\`. Your open decisions move to it; your tasks stay in this session's tree unless you pass \`move_open_tasks: true\` — only when the user asked for it.
- Otherwise, a fresh conversation on this same task, with the task's prompt then your \`handoff\`. Everything stays in place: its tree, its decisions, its workers (their reports go to the new conversation). \`move_open_tasks\` does not apply.

Write \`handoff\` for a reader who knows the task but none of this conversation: what is in flight and why, what you are waiting on, decisions taken and their reasons, what to do next. Never restate the task's or the role's prompt.

Refused — nothing changes, the conversation stays open — while something must be settled before an exit (as for \`exit_clean\`, except decisions waiting on the user, which carry over); the refusal says what to do, then call it again.`,
  inputSchema: {
    handoff: z
      .string()
      .trim()
      .min(1)
      .describe("What the next conversation needs to know, as markdown."),
    move_open_tasks: z
      .boolean()
      .optional()
      .describe(
        "A supervisor role's session only: move your session's open tasks under the new session. Only when the user asked for it; absent = false.",
      ),
    model: ModelChoiceSchema.optional().describe(
      "The model the next conversation launches with; absent = the default.",
    ),
  },
  async handler(args, { conversationId }) {
    if (args.model !== undefined)
      assertChoiceLaunchable(args.model, getModelCatalog());
    const input: HandoffInput = {
      handoff: args.handoff,
      moveOpenTasks: args.move_open_tasks ?? false,
      model: args.model ?? null,
    };
    const claim = await claimOf(conversationId);
    let refusals: string[];
    if (claim !== null) {
      refusals = await requestCleanExit(conversationId, {
        // What this conversation holds goes to its successor.
        handedOver: true,
        beforeClose: () => claim.record(input),
      });
    } else {
      if (input.moveOpenTasks)
        throw new Error(
          "move_open_tasks does not apply here: the next conversation continues this same task, so its tasks are already in its tree.",
        );
      const conversation = await getConversation(conversationId);
      if (!conversation) throw new Error(`No conversation ${conversationId}.`);
      const task = await getTask(conversation.taskId);
      if (!task) throw new Error(`No task ${conversation.taskId}.`);
      refusals = await requestCleanExit(conversationId, {
        handedOver: true,
        continueInPlace: {
          prompt: inPlaceBrief(task.description, conversationId, input.handoff),
          model: input.model ?? undefined,
          launchedFrom: asPluginId(
            "conversations.conversation-view.push-and-exit.handoff",
          ),
        },
      });
    }
    if (refusals.length > 0)
      return text(
        `Refused: settle this first, then call handoff again.\n\n${refusals.join("\n\n")}`,
      );
    return text(
      "Handed off: this conversation closes once this turn ends, and the next one launches then with your handoff. End your turn now.",
    );
  },
});
