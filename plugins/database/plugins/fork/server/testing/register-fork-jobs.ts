import { registerPluginJobs } from "@plugins/infra/plugins/jobs/server/testing";

/** Register the jobs this plugin's `register` list declares (`registerPluginJobs`). */
export function registerForkJobs(): Promise<void> {
  return registerPluginJobs({
    "database/plugins/fork": () => import("../index"),
  });
}
