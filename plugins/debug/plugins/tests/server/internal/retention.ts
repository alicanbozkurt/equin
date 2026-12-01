import { sql } from "drizzle-orm";
import { defineRetention } from "@plugins/infra/plugins/retention/server";
import { TEST_METRICS_KEPT_DAYS } from "../../core";
import {
  _testCaseTimings,
  _testFileDaily,
  _testFileResults,
  _testHealthSamples,
  _testRuns,
} from "./tables";

// The metrics' growth bounds: TEST_METRICS_KEPT_DAYS, the longest range the
// Health section and a file's duration chart read. `perWorktree`: every
// backend ingests into its own database, so each sweeps its own.

export const fileDailyRetention = defineRetention({
  table: _testFileDaily,
  column: "day",
  ttlDays: TEST_METRICS_KEPT_DAYS,
  perWorktree: true,
});

export const healthSampleRetention = defineRetention({
  table: _testHealthSamples,
  column: "at",
  ttlDays: TEST_METRICS_KEPT_DAYS,
  perWorktree: true,
});

// A file's case timings are replaced by each own run of it; a file no own run
// reached in the TTL (deleted, renamed, never run here again) loses its.
export const caseTimingRetention = defineRetention({
  table: _testCaseTimings,
  column: "ranAt",
  ttlDays: TEST_METRICS_KEPT_DAYS,
  perWorktree: true,
});

// A run is kept while a result of it is: results are capped per file, never
// by age (a stable file keeps its only verdict), and their readers join each
// to its run (failing-report's commit). Past the TTL, only a run none of
// whose results is left goes.
export const runRetention = defineRetention({
  table: _testRuns,
  column: "finishedAt",
  ttlDays: TEST_METRICS_KEPT_DAYS,
  perWorktree: true,
  where: sql`NOT EXISTS (SELECT 1 FROM ${_testFileResults} WHERE ${_testFileResults.opId} = ${_testRuns.opId})`,
});
