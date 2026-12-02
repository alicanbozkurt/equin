export {
  cloneSpaceNeeded,
  copySpaceNeeded,
  formatBytes,
  planMajorUpgrade,
  type CopyMode,
  type PlanFacts,
  type UpgradePlan,
} from "./internal/plan";
export { describeDowntime, estimateWindowSeconds } from "./internal/estimate";
export {
  COMMIT_STEP,
  FailureMarkSchema,
  isBeforeCommit,
  MAX_WINDOW_ATTEMPTS,
  OLD_DIR_RETENTION_MS,
  recoveryFor,
  UPGRADE_STEPS,
  UpgradeBlockedSchema,
  UpgradeStatusSchema,
  type FailureMark,
  type UpgradeBlocked,
  type Recovery,
  type UpgradeStatus,
  type UpgradeStep,
} from "./internal/records";
export {
  defineMajorUpgradeFixup,
  fixupsFor,
  isMajorUpgradeFixup,
  type FixupSession,
  type MajorUpgradeFixup,
} from "./internal/fixup";
export {
  describeUpgradeFailure,
  PG_MAJOR_UPGRADE_FAILED_KIND,
  pgMajorUpgradeFailedReport,
  PgMajorUpgradeFailedSchema,
  type PgMajorUpgradeFailed,
} from "./internal/report";
export {
  clusterStatus,
  ClusterStatusSchema,
  type ClusterStatus,
} from "./internal/cluster-status";
