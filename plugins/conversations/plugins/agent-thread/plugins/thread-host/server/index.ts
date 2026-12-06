import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { LiveColumns } from "@plugins/network/plugins/live/server";
import { TaskLaunchServer } from "@plugins/tasks/plugins/launch-options/server";
import { threadHostLaunchOption } from "../core";
import { tasksThreadHost } from "./internal/tables";
import { carryTaskThreadHost, setTaskThreadHost } from "./internal/mutations";

export { getTaskThreadHost } from "./internal/mutations";

export default {
  description:
    "Owns the tasks_ext_thread_host side-table: the app (its plugin id) whose side chat a task is, written at launch by the host-set thread-host launch option and exposed as the `sideChatOf` field (Side chat of) to every list whose rows reach a task (LiveColumns.Expose) — empty for an ordinary agent, so the Queue's default `is empty` filter keeps side chats out of it.",
  contributions: [
    TaskLaunchServer({
      def: threadHostLaunchOption,
      apply: ({ taskId }, host) => setTaskThreadHost(taskId, host),
      // NO `inherit`: a task an agent files from a side chat is an ordinary
      // task, not the host's side chat — the omission is the declaration.
      // A hand-off's successor is the same run continued: it carries.
      carry: carryTaskThreadHost,
    }),
    // The host, folded into every list whose rows reach a task.
    LiveColumns.Expose(tasksThreadHost),
  ],
} satisfies ServerPluginDefinition;
