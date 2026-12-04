import { z } from "zod";
import { getConfig } from "@plugins/config_v2/server";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import { defineWarmup } from "@plugins/infra/plugins/warmup/server";
import { isMain } from "@plugins/infra/plugins/runtime-identity/core";
import {
  getTaskTrack,
  listSidequestTasks,
} from "@plugins/tasks/plugins/task-track/server";
import { taskTriageConfig } from "../../shared/config";
import { requestTriage } from "./dispatch";
import { tasksTriage } from "./tables";

// The most untriaged ready sidequests one backfill asks for. Tasks already
// triaged are filtered out in the query, so the window holds only real work.
const BACKFILL_WINDOW = 500;

/**
 * Queue a read of `taskId` unless it has one already — main only, while
 * `triageSidequests` is on. A task already triaged (or in flight) is left
 * alone (`force: false`).
 */
async function autoTriage(taskId: string): Promise<void> {
  if (!isMain() || !getConfig(taskTriageConfig).triageSidequests) return;
  await requestTriage(taskId, { force: false });
}

/**
 * A task may have become a ready sidequest — it became one (`tasks.trackChanged`
 * to sidequest) or a sidequest became ready (`tasks.statusChanged` to new).
 * Queues its read if it has none. The status event fires for every task (each
 * one is created `new`), so a task on the main track is skipped here: a task
 * filed as a sidequest is caught by its own `trackChanged`.
 */
export const autoTriageOnTaskJob = defineJob({
  name: "task-triage.auto-on-task",
  description:
    "Queues a triage read of a sidequest that became ready and has none yet.",
  hold: "instant",
  input: z.object({}),
  event: z.object({ taskId: z.string() }).passthrough(),
  dedup: "none",
  run: async ({ event }) => {
    if (event === undefined) return;
    if ((await getTaskTrack(event.taskId)) !== "sidequest") return;
    await autoTriage(event.taskId);
  },
});

/**
 * Queues a read of every ready sidequest without one — the backlog from before
 * automatic triage was on, and whatever became ready while no backend ran.
 * One read finds them (no triage row); a boot with nothing new does no more.
 * It once walked every ready sidequest (320 on main, all triaged) with three
 * serial point reads each, one on tasks_v: 10–15 s of database work per boot
 * to queue nothing (report-1796063767-ccbjwr).
 */
export const autoTriageBackfillJob = defineJob({
  name: "task-triage.auto-backfill",
  description:
    "Queues a triage read of every ready sidequest that has none yet.",
  hold: "instant",
  input: z.object({}).default({}),
  event: z.never(),
  dedup: "singleton",
  run: async () => {
    const tasks = await listSidequestTasks({
      statuses: ["new"],
      limit: BACKFILL_WINDOW,
      withoutRowIn: tasksTriage.table.taskId,
    });
    for (const task of tasks) await autoTriage(task.id);
  },
});

// A declared warm-up rather than an `onReady` enqueue: deferred past
// serving-ready and throttled. Main only — a worktree's sidequests are main's,
// forked.
export const autoTriageBackfillWarmup = defineWarmup({
  name: "task-triage.auto-backfill",
  description:
    "Queues at startup a triage read of each ready sidequest that has none.",
  scope: "host",
  run: async () => {
    if (!isMain()) return;
    await autoTriageBackfillJob.enqueue({});
  },
});

// Process state: whether automatic triage was on at the last look, so turning
// it on (not every config write) queues the backfill.
let wasOn: boolean | null = null;

/**
 * Turned on, automatic triage reads whatever the backlog holds unread. Call at
 * boot and on every config change; only an off → on edge queues the backfill
 * (boot is the warm-up's).
 */
export function backfillWhenAutoTriageTurnsOn(): void {
  const on = getConfig(taskTriageConfig).triageSidequests;
  if (on && wasOn === false && isMain()) {
    void autoTriageBackfillJob.enqueue({});
  }
  wasOn = on;
}
