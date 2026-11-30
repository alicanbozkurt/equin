import { getConversation } from "@plugins/tasks/plugins/tasks-core/server";
import { roleOfConversation } from "@plugins/tasks/plugins/supervisor-roles/server";
import { recordHandoff } from "@plugins/tasks/plugins/supervisor-roles/plugins/sessions/server";
import { Handoff } from "@plugins/conversations/plugins/conversation-view/plugins/push-and-exit/plugins/handoff/server";

/**
 * A supervisor role's session hands off to the role's NEXT session — a new
 * root task the role owns, launched once this one settles — rather than to a
 * fresh conversation on the same task: the note waits in
 * supervisor_session_handoffs for the role's next launch.
 */
export const roleSessionSuccessor = Handoff.Successor({
  id: "supervisor-role",
  async claim(conversationId) {
    const role = await roleOfConversation(conversationId);
    if (role === null) return null;
    const conversation = await getConversation(conversationId);
    if (conversation?.taskId !== role.rootTaskId)
      throw new Error(
        `Only the session's root conversation (on ${role.rootTaskId}) hands the role off.`,
      );
    return {
      record: (input) =>
        recordHandoff({
          fromTaskId: role.rootTaskId,
          roleId: role.roleId,
          handoff: input.handoff,
          moveOpenTasks: input.moveOpenTasks,
          model: input.model,
        }),
    };
  },
});
