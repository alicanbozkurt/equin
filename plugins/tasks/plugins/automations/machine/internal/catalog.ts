import { serveValue } from "@plugins/network/plugins/live/machine";
import { tasksView } from "@plugins/tasks/plugins/tasks-core/server";
import {
  automationsCatalog,
  cadenceWords,
  PUSH_POLICY_VARIABLE,
  type AutomationEntry,
  type AutomationSettings,
  type AutomationTrigger,
} from "../../core";
import { onCatalogChanged } from "../../server/internal/catalog-changed";
import { openAutomationTaskIds } from "../../server/internal/origin";
import {
  registeredAutomations,
  type AutomationSpec,
} from "../../server/internal/registry";
import {
  automationCron,
  automationSettings,
} from "../../server/internal/settings";
import { tasksOrigin } from "../../server/internal/tables";

function triggerOf(
  spec: AutomationSpec,
  jobName: string,
  settings: AutomationSettings,
): AutomationTrigger {
  const { cron, error } = automationCron(spec);
  const eventLabel =
    "eventLabel" in spec.triggers ? spec.triggers.eventLabel : null;
  return {
    kinds: [...spec.triggers.kinds],
    current: settings.trigger,
    words:
      settings.trigger === "event"
        ? (eventLabel ?? "On its event")
        : cadenceWords(settings.schedule),
    eventLabel,
    jobName,
    cron,
    scheduleError: error,
  };
}

async function loadCatalog(): Promise<AutomationEntry[]> {
  const open = await openAutomationTaskIds();
  return registeredAutomations().map(({ spec, jobName }) => {
    const settings = automationSettings(spec);
    return {
      id: spec.id,
      label: spec.label,
      icon: spec.icon,
      description: spec.description,
      enabled: settings.enabled,
      trigger: triggerOf(spec, jobName, settings),
      sources: spec.sources?.() ?? [],
      promptVariables: [...spec.promptVariables, PUSH_POLICY_VARIABLE],
      categoryId: spec.categoryId,
      openTaskId: open.get(spec.id) ?? null,
    };
  });
}

/**
 * The catalog, pushed. External: the declarations are process state, and the
 * installed schedule moves when an automation's config
 * changes — every such change in `server/` raises `catalogChanged`, which the
 * subscription here turns into a recompute. `openTaskId` reads the origin
 * table, declared `reads`, so the change feed recomputes the catalog on any
 * write to it. It also reads each task's derived `status` from `tasks_v`,
 * declared `notified`: through the feed, that view would recompute the catalog
 * on every write to the tasks tree (any conversation's turn), and the catalog
 * reads only whether a filing is closed (`catalogStatusMoved`). The
 * status-change job (`automations.task-status`) raises `catalogChanged` for
 * exactly the transitions that move it.
 * Bounded by the declared set.
 */
export const automationsCatalogServed = serveValue(automationsCatalog, {
  source: "external",
  changes: "notified",
  reads: {
    tables: [tasksOrigin.table],
    reason:
      "The catalog is one singleton listing every automation: its open task joins the origin table, so a write to any row of it may change any entry.",
    notified: {
      relations: [tasksView],
      reason:
        "Only each task's derived status, which tasks.statusChanged announces: the automations.task-status job raises catalogChanged() for a transition that moves the catalog's reading (catalogStatusMoved) of a task an automation filed.",
    },
  },
  loader: loadCatalog,
  whileSubscribed: (_params, notify) => onCatalogChanged(notify),
  throttleMs: 1000,
});
