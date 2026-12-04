import { mapRow, useLive } from "@plugins/network/plugins/live/web";
import { foldResource } from "@plugins/network/plugins/live/plugins/live-state/web";
import type { IdReferentState } from "@plugins/ids/web";
import {
  paneTarget,
  type PaneTarget,
} from "@plugins/primitives/plugins/pane/web";
import { StatusDot } from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import { taskDetailPane } from "@plugins/tasks/plugins/task-detail/web";
import { taskRows } from "@plugins/tasks/plugins/tasks-core/core";
import { STATUS_META } from "@plugins/tasks/plugins/task-status/web";

/**
 * The task presenter's referent read: the task's title, led by its status dot
 * — the tone from the one status-display table (task-status), so the chip can
 * never drift from the badge the task list shows.
 */
export function useTaskReferent(taskId: string): IdReferentState {
  const result = mapRow(useLive(taskRows, { id: taskId }), (task) => task);
  return foldResource(result, {
    loading: (): IdReferentState => ({ status: "loading" }),
    error: (error): IdReferentState => ({ status: "failed", error }),
    ready: (task): IdReferentState =>
      task
        ? {
            status: "found",
            title: task.title,
            leading: <StatusDot tone={STATUS_META[task.status].tone} />,
          }
        : { status: "missing" },
  });
}

/** A task's detail pane. */
export function useTaskPane(taskId: string): PaneTarget {
  return paneTarget(taskDetailPane, { taskId });
}
