import {
  registerPluginTokens,
  type PluginHalfLoaders,
} from "@plugins/framework/plugins/server-core/core/testing";
import { isJobToken } from "../internal/registry";

/**
 * Register the jobs the plugin halves `halves` names register, for a headless
 * suite whose code enqueues them (`job.enqueue` refuses a job no register
 * phase registered) — read from each half's own `register` list, as a booted
 * host's register phase reads it, never a hand-picked `someJob.register()`.
 * Only the job tokens (a supervised job's kind and task with it): a plugin's
 * other registrations stay out of the shared test process.
 *
 *   await registerPluginJobs({
 *     "page/plugins/inline-date": () => import("@plugins/page/plugins/inline-date/server"),
 *   });
 *
 * Each half is named with its barrel's literal `import()` (`PluginHalfLoaders`)
 * so the suite's import closure — its test digest — holds exactly those barrels.
 *
 * Idempotent across the suites of one process.
 */
export function registerPluginJobs(halves: PluginHalfLoaders): Promise<void> {
  return registerPluginTokens(halves, isJobToken);
}
