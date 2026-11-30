import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { Trigger } from "@plugins/infra/plugins/events/server";
import { taskStatusChanged } from "@plugins/tasks/plugins/tasks-core/server";
import { automationTaskStatusJob } from "./internal/attention";
import { watchAutomationConfigs } from "./internal/watch";
import { LiveColumns } from "@plugins/network/plugins/live/server";
import { tasksOrigin } from "./internal/tables";
import { refireWatchHandler } from "./internal/refire-watch";
import { automationMandates } from "./internal/mandates";

// What an automation's plugin uses: `defineAutomation` declares one (mount it
// in `register`). Readers use the core live values; nothing names an
// automation.
export { defineAutomation } from "./internal/define";
export { automationConfigRegistration } from "./internal/config-registration";
export type { Automation } from "./internal/define";
export type { AutomationDetectCtx, AutomationSpec } from "./internal/registry";
export type { AutomationFiling } from "./internal/origin";
// The origin side-table, for a read that joins it (the supervisors spend
// breakdown classifies an automation's tasks by it).
export { tasksOrigin } from "./internal/tables";

export default {
  description:
    "Automations registry: defineAutomation declares something that files a task and launches its agent on its own, and owns its job (automation.<id>) — its config document (defineAutomationConfig: enabled, push policy, model, excluded sources, trigger — a schedule re-installed live on change, or an event whose bursts settle into one run — and the prompt template), the one-open-task dedupe (and, for an automation whose `watch` is refire, the automations.refire code watcher on each filed task, running it again as soon as that task settles), the filled prompt, the filing (task + category + tasks_ext_origin row in one transaction) and the armed launch. Exposes the filing automation to every list whose rows reach a task (the `origin` field), and notifies the bell when an automated task needs its person. The automations.catalog value and the automations.tasks collection (the origin side-table, an automation's history) are the machine half's.",
  contributions: [
    // Which automation filed a task, folded into every list
    // whose rows reach a task (the `origin` field).
    LiveColumns.Expose(tasksOrigin),
    refireWatchHandler,
    // Each automation's named mandate, `automation:<id>`.
    automationMandates,
    Trigger({
      on: taskStatusChanged,
      do: automationTaskStatusJob,
      with: {},
      oneShot: false,
    }),
  ],
  register: [automationTaskStatusJob],
  onAllReady: () => {
    watchAutomationConfigs();
  },
} satisfies ServerPluginDefinition;
