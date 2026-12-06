import type { z } from "zod";
import { textField } from "@plugins/fields/plugins/text/plugins/config/core";
import { defineExtensionShape } from "@plugins/infra/plugins/entity-extensions/core";
import { tasksEntityRef } from "@plugins/tasks/plugins/tasks-core/core";

// The app whose side chat a task is: the plugin id of the host that started it
// in its own `<AgentThread>` (`tasks.decisions.ask`, `hints.ask`,
// `apps.places.places-map`), stored in the `tasks_ext_thread_host`
// entity-extension table (1:1 per task), which `server/internal/tables.ts`
// builds from this shape. A row exists only for a side chat: an ordinary
// agent's task has none.
//
// It EXPOSES the host as `sideChatOf` to every list whose rows reach a task
// (the conversation lists — the Queue among them —, the task list). The field
// declares no default, so a task with no row reads NULL: `is empty` is "an
// ordinary agent", `is not empty` "a side chat", `is tasks.decisions.ask` the
// decision chats. No list is named here.
export const threadHostShape = defineExtensionShape({
  key: "taskId",
  fields: {
    sideChatOf: textField({ label: "Side chat of" }),
  },
  exposes: {
    parent: tasksEntityRef,
    name: "thread_host",
    fields: { sideChatOf: {} },
  },
});
export type ThreadHostRow = z.infer<typeof threadHostShape.schema>;
