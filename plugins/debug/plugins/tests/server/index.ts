import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { TaskCategory } from "@plugins/tasks/plugins/task-category/server";
import { ConfigV2 } from "@plugins/config_v2/server";
import { TESTS_CATEGORY_ID, testRunnerConfig } from "../core";
import { resultsCapJob } from "./internal/cap-job";
import { testDigestsSettled, testRunsIngested } from "./internal/tables-events";
import {
  testCaseFailuresServed,
  testCaseTimingsServed,
  testFileDaysServed,
  testFileRunsServed,
  testFileStatusServed,
} from "./internal/resources";
import { testsMetricsSource } from "./internal/metrics";
import {
  caseTimingRetention,
  fileDailyRetention,
  healthSampleRetention,
  runRetention,
} from "./internal/retention";

export {
  _testCaseFailures,
  _testCaseTimings,
  _testCheckoutDigests,
  _testFileDaily,
  _testHealthSamples,
  _testDigestGeneration,
  _testFileResults,
  _testFileStatus,
  _testRuns,
} from "./internal/tables";
export { recomputeFileStatus } from "./internal/recompute";
export {
  _testDigestsSettledTriggers,
  _testRunsIngestedTriggers,
  testDigestsSettled,
  testRunsIngested,
} from "./internal/tables-events";
export { ingestedOpIds, ingestRunRecord } from "./internal/ingest-record";
export {
  onTestMetricsChanged,
  testMetricsChanged,
} from "./internal/metrics-changed";
export type { DbExec } from "./internal/db-exec";

export default {
  description:
    "Debug → Tests, portable half: the harvested test verdicts (test_runs, test_file_results, test_case_failures), the checkout's test digests and their generation, the derived test_file_status (recomputeFileStatus, its only writer), the collections the page reads, the daily tests.results-cap job, the test metrics (test_file_daily — each file's runs and durations per UTC day; test_case_timings — each file's slowest cases from this checkout's own latest run; test_health_samples — the status counts over time; the `tests` metric source: suite and push-gate wall time, runs, failure rate, flake rate, stale share; all kept 90 days), the tests.digestsSettled event (a digest computation ended), the tests.runsIngested event (an ingest pass took in runs with failures), the Tests task category Investigate files under, and the switch of main's test runner (Settings → Config, off by default).",
  register: [
    resultsCapJob,
    testDigestsSettled,
    testRunsIngested,
    fileDailyRetention,
    caseTimingRetention,
    healthSampleRetention,
    runRetention,
  ],
  contributions: [
    ...testFileStatusServed.declare,
    ...testFileRunsServed.declare,
    ...testCaseFailuresServed.declare,
    ...testFileDaysServed.declare,
    ...testCaseTimingsServed.declare,
    testsMetricsSource,
    TaskCategory({ id: TESTS_CATEGORY_ID, label: "Tests", order: 20 }),
    ConfigV2.Register({ descriptor: testRunnerConfig }),
  ],
} satisfies ServerPluginDefinition;
