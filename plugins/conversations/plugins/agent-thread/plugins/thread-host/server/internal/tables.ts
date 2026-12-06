import { _tasks } from "@plugins/tasks/plugins/tasks-core/server";
import { defineExtension } from "@plugins/infra/plugins/entity-extensions/server";
import { threadHostShape } from "../../core";

// Per-task side-chat host. A row ⇔ the task is an app's side chat (see the
// shape); an ordinary agent's task has none, so no `createTask` call site
// needs to know side chats exist.
export const tasksThreadHost = defineExtension(
  _tasks,
  "thread_host",
  threadHostShape,
);
// Re-exported so drizzle-kit discovers the underlying pgTable.
export const _tasksThreadHostExt = tasksThreadHost.table;
