import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { ExcludeFromFork } from "@plugins/database/plugins/admin/server";
import { _watchInbox } from "../server/internal/tables";
import { Trigger } from "@plugins/infra/plugins/events/server";
import {
  conversationCreated,
  conversationStatusChanged,
  taskCreated,
  taskMandateChanged,
  taskRefiled,
  taskStatusChanged,
} from "@plugins/tasks/plugins/tasks-core/server";
import {
  watchChildrenCapability,
  watchTreeCapability,
} from "./internal/capability";
import {
  watchDeliverJob,
  watchIngestJob,
  watchManagersReconcileJob,
  watchManagersReconcileWarmup,
  watchOnConversationCreatedJob,
  watchOnConversationStatusJob,
  watchOnMandateChangedJob,
  watchOnTaskFiledJob,
  watchOnTaskStatusJob,
  watchQuietJob,
} from "./internal/jobs";

export { watchSource } from "./internal/source";

export default {
  description:
    "Watch, desktop-only half — where agents run: watchSource() (a WatchSource paired with the trigger feeding watch.ingest, which routes each event to the nearest live watch above its task, never the actor's own); watch.quiet (one `quiet` event when a watched subtree stops having busy agents or launchable armed tasks, re-checked on task and conversation status changes); watch.deliver (a watch's events merged into ONE `event` turn with the tree digest for an idle agent watcher, or one batch for a WatchHandler); the watch.tree take-over (an agent starting on a mandate root granting watch.tree, or already running on a task whose mandate changes to one, becomes the one watching the whole tree); the manager refresh on a task created or re-filed; and the watch.children / watch.tree capabilities' describe.",
  contributions: [
    ExcludeFromFork({
      table: _watchInbox,
      reason:
        "Watch events already routed on main: a fork must not deliver main's events to main's agents, and nothing else reads them.",
    }),
    watchChildrenCapability,
    watchTreeCapability,
    Trigger({
      on: conversationCreated,
      do: watchOnConversationCreatedJob,
      with: {},
      oneShot: false,
    }),
    Trigger({
      on: taskStatusChanged,
      do: watchOnTaskStatusJob,
      with: {},
      oneShot: false,
    }),
    Trigger({
      on: taskCreated,
      do: watchOnTaskFiledJob,
      with: {},
      oneShot: false,
    }),
    Trigger({
      on: taskRefiled,
      do: watchOnTaskFiledJob,
      with: {},
      oneShot: false,
    }),
    Trigger({
      on: taskMandateChanged,
      do: watchOnMandateChangedJob,
      with: {},
      oneShot: false,
    }),
    Trigger({
      on: conversationStatusChanged,
      do: watchOnConversationStatusJob,
      with: {},
      oneShot: false,
    }),
  ],
  register: [
    watchIngestJob,
    watchQuietJob,
    watchDeliverJob,
    watchOnTaskStatusJob,
    watchOnTaskFiledJob,
    watchOnConversationStatusJob,
    watchOnConversationCreatedJob,
    watchOnMandateChangedJob,
    watchManagersReconcileJob,
    watchManagersReconcileWarmup,
  ],
} satisfies MachinePluginDefinition;
