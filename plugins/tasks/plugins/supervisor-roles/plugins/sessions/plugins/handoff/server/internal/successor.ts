import {
  isSessionRoot,
  supervisorOfTask,
  getSupervisorRole,
} from "@plugins/tasks/plugins/supervisor-roles/server";
import { openRoleSession } from "@plugins/tasks/plugins/supervisor-roles/plugins/sessions/server";
import { Handoff } from "@plugins/tasks/plugins/orchestration/plugins/handoff/server";

/**
 * A supervisor role's session hands off to the role's NEXT session — a new
 * root task the role owns, with the role's prompt and its one-live-session
 * rule — rather than to the default continuation: `openRoleSession` takes
 * the pending note, as any launch of the role does.
 */
export const roleSessionSuccessor = Handoff.Successor({
  id: "supervisor-role",
  async claim(fromTaskId) {
    if (!(await isSessionRoot(fromTaskId))) return null;
    const roleId = await supervisorOfTask(fromTaskId);
    if (roleId === null)
      throw new Error(
        `Task ${fromTaskId} states the supervisor-role mandate but no supervisor role owns it (tasks_ext_supervisor).`,
      );
    return {
      async open(_fromTaskId, model) {
        const role = await getSupervisorRole(roleId);
        if (!role) throw new Error(`No supervisor role "${roleId}".`);
        await openRoleSession(role, model);
      },
    };
  },
});
