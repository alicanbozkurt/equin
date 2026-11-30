import { z } from "zod";
import { liveCollection, liveValue } from "@plugins/network/plugins/live/core";
import { wholeList } from "@plugins/packages/plugins/list-bound/core";
import { dateField } from "@plugins/fields/plugins/date/plugins/config/core";
import { jsonField } from "@plugins/fields/plugins/json/plugins/config/core";
import { textField } from "@plugins/fields/plugins/text/plugins/config/core";
import { defineExtensionShape } from "@plugins/infra/plugins/entity-extensions/core";
import { tasksEntityRef } from "@plugins/tasks/plugins/tasks-core/core";
import { AutomationEntrySchema } from "./entry";

/**
 * Every registered automation. External and bounded by the declared set (the
 * process holds the registry); pushed when an automation files a task or one
 * of its tasks opens or closes, since `openTaskId` moves then.
 */
export const automationsCatalog = liveValue("automations.catalog", {
  schema: wholeList(AutomationEntrySchema, {
    reason:
      "every registered automation — declared in code, bounded by the composition",
  }),
  // Served by the machine half: the automations it lists are config-bound
  // (until the config split), so a reader under an in-browser server gets
  // `unavailable`.
  needsMachine: { feature: "Automations" },
});

// Where a task came from: one row per task an automation filed, in the
// `tasks_ext_origin` side-table. A row is the proof; a task with none was
// filed and started by a person (or an agent acting for one). `sourceKeys`
// are the sources a filing covered (the updater ids a dependency upgrade
// batched); `filedAt` is when it was filed — for a task adopted from before
// origins were recorded, the task's own creation time.
//
// It EXPOSES the automation to every list whose rows reach a task (`exposes` —
// the task list), under the id `origin` (`as`: what saved views name): the
// automation that filed it, NULL for a task with no row (the field declares
// no default) — by hand, the "None" bucket. Its options are the live
// catalog's (presented by this plugin's web half). No list is named here.
export const taskOriginShape = defineExtensionShape({
  key: "taskId",
  fields: {
    automationId: textField({ label: "Automation" }),
    sourceKeys: jsonField({
      schema: wholeList(z.string(), {
        reason: "the sources one filed task covers — one batch's",
      }),
      default: [],
    }),
    filedAt: dateField(),
  },
  exposes: {
    parent: tasksEntityRef,
    name: "origin",
    fields: { automationId: { as: "origin" } },
  },
});
export const AutomationTaskRowSchema = taskOriginShape.schema;
export type AutomationTaskRow = z.infer<typeof AutomationTaskRowSchema>;

/**
 * The tasks automations filed, newest first — an automation's HISTORY:
 * `useLive(automationTasks, { where: { automationId } })`; one task's origin is
 * `useLive(automationTasks, { id: taskId })` (`found: false` ⇒ not an automation's).
 * A list of tasks reads the exposed `origin` field instead (see
 * `taskOriginShape`), never this window as a set.
 */
export const automationTasks = liveCollection("automations.tasks", {
  from: taskOriginShape,
  pick: ["automationId"],
  id: "taskId",
  sortable: ["filedAt"],
  default: { orderBy: [["filedAt", "desc"]], limit: 50 },
  maxLimit: 2000,
  // Served by the machine half, like the catalog it is a history of: the
  // automations are the computer's (their registry and jobs), so a reader
  // under an in-browser server gets `unavailable`.
  needsMachine: { feature: "Automations" },
});
