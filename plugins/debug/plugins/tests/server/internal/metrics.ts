import { sql, type SQL } from "drizzle-orm";
import { db, type Db } from "@plugins/database/server";
import {
  MetricsServer,
  serveMetric,
  sqlFlow,
  sqlLevel,
  type MetricImpl,
  type SqlSplit,
} from "@plugins/primitives/plugins/metrics/server";
import {
  flakeRateMetric,
  pushGateWallMetric,
  runFailureRateMetric,
  runsMetric,
  staleShareMetric,
  suiteWallMetric,
  TEST_ORIGIN_LABELS,
  TEST_ORIGINS,
  testsMetricSource,
} from "../../core";
import { onTestMetricsChanged } from "./metrics-changed";
import { _testHealthSamples, _testRuns } from "./tables";

const runs = sql`${_testRuns}`;
const runAt = sql`${_testRuns.finishedAt}`;
/** A run's wall time in seconds: from its start (before digests and the host slot) to its verdict. */
const wallSeconds = sql`EXTRACT(EPOCH FROM ${_testRuns.finishedAt} - ${_testRuns.startedAt})`;
const medianWall = sql`percentile_cont(0.5) WITHIN GROUP (ORDER BY ${wallSeconds})`;

const originSplit: SqlSplit = {
  expr: sql`${_testRuns.origin}`,
  label: sql`CASE ${_testRuns.origin} ${sql.join(
    TEST_ORIGINS.map((o) => sql`WHEN ${o} THEN ${TEST_ORIGIN_LABELS[o]}`),
    sql` `,
  )} END`,
};

// Each sample holds its counts from its instant until the next sample's.
const samples = sql`(SELECT ${_testHealthSamples.at} AS at, lead(${_testHealthSamples.at}) OVER (ORDER BY ${_testHealthSamples.at}) AS next_at, ${_testHealthSamples.files} AS files, ${_testHealthSamples.passing} AS passing, ${_testHealthSamples.failing} AS failing, ${_testHealthSamples.flaky} AS flaky, ${_testHealthSamples.stale} AS stale FROM ${_testHealthSamples}) s`;
const sampled = (dbx: Db, agg: SQL) =>
  sqlLevel({
    db: dbx,
    from: samples,
    start: sql`s.at`,
    // At an interval end that is exactly a sample's instant, the earlier
    // sample still reads (end >= e) and the new one not yet (start < e).
    end: sql`s.next_at`,
    agg,
    // Before the first sample the status over time is not known.
    empty: null,
  });

/** The `tests` source's metrics, evaluated on `dbx` (a test's throwaway database). */
export function testsMetrics(dbx: Db): MetricImpl[] {
  return [
    serveMetric(suiteWallMetric, {
      evaluate: sqlFlow({
        db: dbx,
        from: runs,
        time: runAt,
        agg: medianWall,
        where: sql`${_testRuns.scope} = 'all'`,
        splits: { origin: originSplit },
        empty: null,
      }),
    }),
    serveMetric(pushGateWallMetric, {
      evaluate: sqlFlow({
        db: dbx,
        from: runs,
        time: runAt,
        agg: medianWall,
        where: sql`${_testRuns.origin} = 'push'`,
        empty: null,
      }),
    }),
    serveMetric(runsMetric, {
      evaluate: sqlFlow({
        db: dbx,
        from: runs,
        time: runAt,
        agg: sql`count(*)`,
        splits: { origin: originSplit },
      }),
    }),
    serveMetric(runFailureRateMetric, {
      evaluate: sqlFlow({
        db: dbx,
        from: runs,
        time: runAt,
        agg: sql`avg(CASE WHEN ${_testRuns.failedCount} > 0 THEN 1.0 ELSE 0.0 END)`,
        splits: { origin: originSplit },
        empty: null,
      }),
    }),
    serveMetric(flakeRateMetric, {
      // Of the files with a verdict on their current code.
      evaluate: sampled(
        dbx,
        sql`max(s.flaky::float8 / NULLIF(s.passing + s.failing + s.flaky, 0))`,
      ),
    }),
    serveMetric(staleShareMetric, {
      evaluate: sampled(dbx, sql`max(s.stale::float8 / NULLIF(s.files, 0))`),
    }),
  ];
}

export const testsMetricsSource = MetricsServer.Source({
  source: testsMetricSource,
  metrics: testsMetrics(db),
  reads: {
    relations: [_testRuns, _testHealthSamples],
    reason:
      "each ingested run record writes test_runs, a status recompute that moved the counts writes test_health_samples; each writer calls testMetricsChanged() after its commit",
  },
  changes: (bump) => onTestMetricsChanged(bump),
});
