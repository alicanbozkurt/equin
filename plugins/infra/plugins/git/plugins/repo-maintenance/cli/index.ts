import { defineCliCommand } from "@plugins/framework/plugins/cli/core";

/**
 * The body of the hourly `git-maintenance.run` job (this plugin's `server/`),
 * which runs it as its supervised child's argv. A command rather than a `run`
 * body so the file and git work stays in the CLI's closure, never the serving
 * backend's.
 *
 * `detachable`: a supervised child is spawned detached, and the orphan guard
 * would otherwise exit it the moment it found no invoking shell.
 */
export default defineCliCommand<[], Record<string, never>>({
  name: "git-maintenance",
  description:
    "Maintain the shared repo's object store: clear a maintenance lock a killed run left, then git's concurrency-safe commit-graph, loose-objects and incremental-repack tasks at background priority (what the hourly git-maintenance.run job runs)",
  detachable: true,
  run: () => import("./run"),
});
