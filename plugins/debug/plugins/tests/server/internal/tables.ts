import { index } from "drizzle-orm/pg-core";
import { defineEntity } from "@plugins/infra/plugins/entities/server";
import {
  testCaseFailuresEntityRef,
  testCaseTimingsEntityRef,
  testFileDailyEntityRef,
  testHealthSamplesEntityRef,
  testCheckoutDigestsEntityRef,
  testDigestGenerationEntityRef,
  testFileResultsEntityRef,
  testFileStatusEntityRef,
  testRunsEntityRef,
} from "../../core";

// The test-status page's tables. Harvested facts (runs, results, failures) are
// written once by the ingest; the checkout digests and their generation row by
// the checkout-digests job; `test_file_status` is DERIVED from both, written
// only by `recomputeFileStatus`.

const testRuns = defineEntity(testRunsEntityRef, { primaryKey: "opId" });
export const _testRuns = testRuns.table;

const testFileResults = defineEntity(testFileResultsEntityRef, {
  primaryKey: "id",
  indexes: (t) => [
    // The status recompute reads one file's results; the cap job and Recent
    // runs read them newest first. A file holds at most 64 results (the cap),
    // so a digest is filtered among them, never by an index of its own: a
    // (path, digest) one was the table's largest index (21 of 106 MB in a
    // fork, 47 MB on main) and served 14 scans in its lifetime.
    index("test_file_results_path_finished_idx").on(
      t.path,
      t.finishedAt.desc(),
    ),
    index("test_file_results_op_idx").on(t.opId),
  ],
});
export const _testFileResults = testFileResults.table;

const testCaseFailures = defineEntity(testCaseFailuresEntityRef, {
  primaryKey: "id",
  indexes: (t) => [index("test_case_failures_op_path_idx").on(t.opId, t.path)],
});
export const _testCaseFailures = testCaseFailures.table;

const testCheckoutDigests = defineEntity(testCheckoutDigestsEntityRef, {
  primaryKey: "path",
});
export const _testCheckoutDigests = testCheckoutDigests.table;

const testDigestGeneration = defineEntity(testDigestGenerationEntityRef, {
  primaryKey: "id",
});
export const _testDigestGeneration = testDigestGeneration.table;

const testFileStatus = defineEntity(testFileStatusEntityRef, {
  primaryKey: "path",
  // A row derived before the own counts existed has none: 0 until the file's
  // next recompute (its digest moves, or a run of it is ingested).
  columns: { ownPassed: { default: 0 }, ownFailed: { default: 0 } },
});
export const _testFileStatus = testFileStatus.table;

// The metrics' tables (Debug → Tests' Health section and a file's speed over
// time). Written by the ingest (`test_file_daily`, `test_case_timings`) and
// the status recompute (`test_health_samples`).

const testFileDaily = defineEntity(testFileDailyEntityRef, {
  primaryKey: "id",
  indexes: (t) => [
    // A file's days, newest first (its duration chart).
    index("test_file_daily_path_day_idx").on(t.path, t.day.desc()),
    index("test_file_daily_day_idx").on(t.day),
  ],
});
export const _testFileDaily = testFileDaily.table;

const testCaseTimings = defineEntity(testCaseTimingsEntityRef, {
  primaryKey: "id",
  indexes: (t) => [index("test_case_timings_path_idx").on(t.path)],
});
export const _testCaseTimings = testCaseTimings.table;

const testHealthSamples = defineEntity(testHealthSamplesEntityRef, {
  primaryKey: "id",
  indexes: (t) => [index("test_health_samples_at_idx").on(t.at.desc())],
});
export const _testHealthSamples = testHealthSamples.table;
