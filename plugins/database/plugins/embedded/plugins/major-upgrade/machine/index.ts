import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { oldDirRetentionJob } from "./internal/retention-job";
import { analyzeJob, analyzeWarmup } from "./internal/analyze-job";
import {
  clusterStatusServed,
  clusterStatusWatcher,
} from "./internal/cluster-status-served";

export {
  analyzeAfterUpgrade,
  checkUpgrade,
  planUpgrade,
  retryUpgrade,
  revertUpgrade,
  runUpgrade,
  sweepRetainedDirs,
  type CheckOutcome,
  type PlannedUpgrade,
  type ResolveSides,
  type RevertOutcome,
  type UpgradeOptions,
  type UpgradeOutcome,
} from "./internal/upgrade";
export {
  migratingReason,
  type UpgradeHost,
  type WindowOutcome,
} from "./internal/window";
export { gatewayControl, type ClusterControl } from "./internal/control";
export {
  resolveDeclaredSides,
  type ResolvedSides,
  type UpgradeSide,
} from "./internal/binaries";
export { declaredFixups } from "./internal/fixups";
export {
  readBlocked,
  readFailureMark,
  readStatus,
  upgradePaths,
  type UpgradePaths,
} from "./internal/files";
export { upgradeNoticeFor, type UpgradeNotice } from "./internal/notice";
export { runUnattended, type UnattendedOutcome } from "./internal/unattended";
export {
  bootUpgradeDue,
  releaseBootControl,
  releaseBundleSides,
  upgradeReleaseClusterAtBoot,
  type BootUpgradeDue,
  type ReleaseBundlePg,
} from "./internal/release-host";

export default {
  description:
    "The PostgreSQL major upgrader, desktop half: planUpgrade (the facts — the cluster's major against the declared one, the failure mark, both majors' tools, free space against the data size, whether the disk clones, the database count — and the pure plan), checkUpgrade (the live pg_upgrade --check, no downtime), runUpgrade (pre-check, then the window: backends and the cluster's services held through the gateway, the old cluster stopped, a parallel copy-on-write clone of its data dir upgraded with pg_upgrade --swap into data-pg<to>, the pointer swap, the new cluster started, every declared fixup run on every database in parallel, the backends restarted — any failure before that rolls back to the old cluster, which is never modified, marks the failure and files pg-major-upgrade-failed; an interrupted window is finished or retried once), retryUpgrade, revertUpgrade (back to the old cluster within 30 days, losing every write since), analyzeAfterUpgrade (run by main's backend after a window: major-upgrade.analyze, queued at boot while the status says the pass has not finished), runUnattended (what a trigger runs — main's convergence run, a release host's boot: finish earlier work, run a due upgrade, report a blocked one once per reason), and the daily major-upgrade.old-dir-retention job (main only) that deletes the old data dir once the revert window has passed.",
  contributions: [...clusterStatusServed.declare],
  register: [
    oldDirRetentionJob,
    analyzeJob,
    analyzeWarmup,
    clusterStatusWatcher,
  ],
} satisfies MachinePluginDefinition;
