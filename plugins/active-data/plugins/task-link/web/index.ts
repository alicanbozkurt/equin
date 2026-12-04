import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { idChip } from "@plugins/active-data/plugins/id-chip/web";
import { taskIdKind } from "@plugins/tasks/plugins/task-ids/core";
import { TASK_CHIP_SURFACES } from "../core";
import { useTaskPane, useTaskReferent } from "./internal/presenter";

export default {
  description:
    "Renders raw `task-<id>` strings inline as clickable chips (the task's status dot and title) that open the task detail pane, and presents the task id kind (title + open) to the id registry. Models emit the bare id, no tag wrapping needed.",
  contributions: [
    ...idChip({
      presenter: {
        kind: taskIdKind,
        useReferent: useTaskReferent,
        usePane: useTaskPane,
      },
      surfaces: TASK_CHIP_SURFACES,
    }),
  ],
} satisfies PluginDefinition;
