# tests

Debug → Tests: every test file of this checkout with its last known status.
Design: `research/2026-11-11-global-test-status-page.md`.

## Verdicts are harvested, never run for the page

`./equin test` (framework/cli/test) digests the files it runs before the op
(`test/plugins/digest`) and, as the run's leader, writes one record per run to
the host-global `test-runs` dir. Every backend ingests that dir (`machine/`
`ingest.ts`: a watch, plus a catch-up pass after boot as the
`tests.ingest-catch-up` warm-up — after the tabs' restart replay; a pass skips opIds its database
already holds; a malformed record is reported once, an unknown `v` is left for
a newer reader). `./equin push` runs the tests its change affects through
the same command (`framework/cli/push/plugins/test-gate`), so its runs are
harvested like any other.

## Status = the results on the file's CURRENT digest

A result is keyed by (path, digest). The checkout's own digests
(`test_checkout_digests`) come from `./equin test-digest`, run as the
`tests.checkout-digests` supervised job, and the child answers `unchanged`
when the tree hash is the stored one:

- while the page is open: the `tests.digest-generation` value's
  `whileSubscribed` asks on subscribe and on every advance of main;
- on main, when its test runner is turned on (`plugins/idle-runner`, off by
  default): at every boot and advance, so main's verdicts follow its head.

The status rule is `deriveStatus` (core, pure); `recomputeFileStatus`
(server) is the ONLY writer of `test_file_status`, run after each ingested
record (its files) and each new digest set (the files whose digest moved, or
that came or went).

- **One row, one code.** The row's last result (`lastOutcome`, origin, op,
  cases, duration) is the newest result on the CURRENT digest — what the
  status is derived from — and only for a `stale` file the newest at any
  digest. Never a newer run of other code beside it (a row once read
  "failing" from main's run next to "passed" from an agent's run of its own
  change).
- **Own runs** (`ownPassed` / `ownFailed`): of the current-digest results,
  the ones this checkout's own runs recorded — `slug` = this backend's
  namespace, the one definition of "main's own run" (failing-report's judge
  uses the same). Main's runner selection reads them: one own failure is
  confirmed by ONE more run, and a failure only another checkout saw on this
  very code is verified here.
- An ingest pass that took in runs with failures emits `tests.runsIngested`
  (the runner's next selection).

- Not known yet is a state: until the first digests land the page shows the
  computing state, never an empty tree.
- `test_file_results` is capped to the newest 32 per file daily
  (`tests.results-cap`), never TTL'd: a stable file keeps its only verdict.
  The results on the file's current digest are kept apart (up to 32 more):
  agents' runs of their own edits would otherwise push out the verdict on
  this checkout's code, the file would read `stale`, and main's runner would
  re-run code that never changed.

## Metrics

Kept 90 days (`TEST_METRICS_KEPT_DAYS`, `defineRetention`); every backend's
own database. No reporting reads them yet — they are for the page and for
agents (`query_db`, `database: "equin"` for main).

| table | one row | written by |
|---|---|---|
| `test_runs` | a harvested run: `origin` (agent / run-now / idle = main's test runner / push = the push gate), `scope` (`all` = full suite, `paths`, null before v2 records), `started_at` → `finished_at` (wall time, digests and the host-slot wait included), `failed_count` | ingest. Past 90 days only a run no kept result points at goes (results are capped, never aged). |
| `test_file_daily` | one file, one UTC `day`: `runs`, `passed`, `failed`; `min_ms` / `max_ms` / `sum_ms` over the PASSING runs (a failing run stops early) | ingest, every origin |
| `test_case_timings` | one case of a file: `duration_ms`, `outcome`, `ran_at` — the file's 20 slowest cases from THIS checkout's own latest run of it (on main: main's code) | ingest, own runs only; replaced per file |
| `test_health_samples` | the checkout's status counts (`files`, `passing`, `failing`, `flaky`, `stale`, `never`) from `at` until the next sample | `recomputeFileStatus`, only when the counts changed |

The `tests` metric source (`core/internal/metrics.ts`, served in
`server/internal/metrics.ts`) draws Debug → Test health: `suite-wall` and
`push-gate-wall` (median seconds), `runs` and `run-failure-rate` (by origin),
`flake-rate` (flaky / files with a verdict) and `stale-share` (stale / files),
the last two read from the sample open at each bucket's end. A file's detail
pane draws its `test_file_daily` (fastest and mean per UTC day) and its
`test_case_timings`. Each writer fires `testMetricsChanged()` after its commit
(the source's `changes`).

Ready queries:

```sql
-- Slowest files this week (fastest passing run, so a loaded host doesn't count)
SELECT path, min(min_ms) AS fastest_ms, sum(runs) AS runs
FROM test_file_daily WHERE day >= now() - interval '7 days'
GROUP BY path ORDER BY fastest_ms DESC NULLS LAST LIMIT 20;

-- One file's speed per day
SELECT day::date, runs, passed, min_ms, sum_ms / NULLIF(passed, 0) AS mean_ms
FROM test_file_daily WHERE path = '<path>' ORDER BY day;

-- Slowest cases anywhere (this checkout's own latest runs)
SELECT path, case_id, duration_ms FROM test_case_timings
ORDER BY duration_ms DESC LIMIT 20;

-- Push-gate and full-suite wall time per day (median seconds)
SELECT finished_at::date AS day, origin, scope, count(*),
  percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM finished_at - started_at)) AS median_s
FROM test_runs WHERE origin = 'push' OR scope = 'all'
GROUP BY 1, 2, 3 ORDER BY 1;

-- Share of runs failing, per day and origin
SELECT finished_at::date AS day, origin, avg((failed_count > 0)::int) AS failing
FROM test_runs GROUP BY 1, 2 ORDER BY 1, 2;
```

## Run now / Investigate

Run now / Run stale / Run all post `tests.run-now`, which starts the
`tests.run-now` supervised job: an ordinary `./equin test <paths…>` with
`EQUIN_TEST_ORIGIN=run-now`. Its verdicts arrive like any run's, through its
record. Progress is not shown per file (JUnit exists only at the end): the
toast says how many files were started. Investigate (failing / flaky only)
files a task about the `test-file` subject under the Tests category.

<!-- AUTOGENERATED:BEGIN — do not edit; regenerated by `./equin build` -->

## Plugin reference

- Description: Debug → Tests: every test file of this checkout with its last known status — harvested from the `./equin test` runs agents already do, matched to the current code by digest — as summary cards (the status filter) over a plugin tree coloured by worst status, and a detail pane per file (last run, failing cases, why flaky, duration over time, slowest cases, recent runs, Run now, Investigate); and Debug → Test health, the `tests` metrics over time (push-gate and full-suite wall time, runs and their failure rate by who ran them, flake rate, stale share). Debug → Tests, portable half: the harvested test verdicts (test_runs, test_file_results, test_case_failures), the checkout's test digests and their generation, the derived test_file_status (recomputeFileStatus, its only writer), the collections the page reads, the daily tests.results-cap job, the test metrics (test_file_daily — each file's runs and durations per UTC day; test_case_timings — each file's slowest cases from this checkout's own latest run; test_health_samples — the status counts over time; the `tests` metric source: suite and push-gate wall time, runs, failure rate, flake rate, stale share; all kept 90 days), the tests.digestsSettled event (a digest computation ended), the tests.runsIngested event (an ingest pass took in runs with failures), the Tests task category Investigate files under, and the switch of main's test runner (Settings → Config, off by default).
- Web:
  - Slots:
    - `tests.actions`
    - `test-file.actions`
    - `test-health.actions`
  - Slot contributors:
    - `tests.actions` ← `primitives.pane`
    - `test-file.actions` ← `primitives.pane`
    - `test-health.actions` ← `primitives.pane`
  - Contributes:
    - `ConfigV2.WebRegister` "test-runner"
    - `Pane.Register` "debug-test-file"
    - `Pane.Register` "debug-test-health"
    - `Pane.Register` "debug-tests"
    - `DataViewSlots.CollectionItemAction` "tests.file-status:investigate" → `CollectionInvestigate`
    - `DataViewSlots.CollectionItemAction` "tests.file-runs:investigate" → `CollectionInvestigate`
    - `DataViewSlots.CollectionItemAction` "tests.case-timings:investigate" → `CollectionInvestigate`
    - `DebugApp.Sidebar` "Test health"
    - `DebugApp.Sidebar` "Tests"
  - Uses: 48 symbols — full list in [REFERENCE.md](./REFERENCE.md)
    - `primitives/pane` ×7
    - `primitives/data-view` ×6
    - `primitives/css/status-dot` ×3
    - `config_v2` ×2
    - `network/live/live-state` ×2
    - `network/live` ×2
    - `primitives/css/spacing` ×2
    - `primitives/launch/investigate` ×2
    - `primitives/metrics/chart-kit` ×2
    - `apps/debug/shell.DebugApp`
    - `config_v2/config-link.ConfigGearButton`
    - `fields/date/format.useDateFormatter`
    - `infra/endpoints.useEndpointMutation`
    - `primitives/css/badge.Badge`
    - `primitives/css/card.Card`
    - `primitives/css/clip.Clip`
    - `primitives/css/fill.Fill`
    - `primitives/css/grid.Grid`
    - `primitives/css/inline.Inline`
    - `primitives/css/line.Line`
    - `primitives/css/placeholder.Placeholder`
    - `primitives/css/surface-parts.Part`
    - `primitives/css/text.Text`
    - `primitives/css/ui-kit.Button`
    - `primitives/loading.Loading`
    - `primitives/metrics.BoardView`
    - `primitives/rank.Rank`
    - `primitives/relative-time.RelativeTime`
    - `shell/notifications.useToast`
- Server:
  - Contributes:
    - `resource.declare` "tests.case-failures"
    - `resource.declare` "tests.case-failures:rows"
    - `resource.declare` "tests.case-timings"
    - `resource.declare` "tests.case-timings:groups"
    - `resource.declare` "tests.case-timings:rows"
    - `resource.declare` "tests.digest-generation"
    - `resource.declare` "tests.file-days"
    - `resource.declare` "tests.file-days:groups"
    - `resource.declare` "tests.file-days:rows"
    - `resource.declare` "tests.file-runs"
    - `resource.declare` "tests.file-runs:groups"
    - `resource.declare` "tests.file-runs:rows"
    - `resource.declare` "tests.file-status"
    - `resource.declare` "tests.file-status:rows"
    - `metrics.source` "tests"
    - `taskCategory` "tests"
    - `ConfigV2.Register` "test-runner"
  - Uses:
    - `config_v2.ConfigV2`
    - `database.db`
    - `database.Db`
    - `infra/entities.defineEntity`
    - `infra/events.defineTriggerEvent`
    - `infra/jobs.defineJob`
    - `infra/retention.defineRetention`
    - `network/live.serveCollection`
    - `primitives/metrics.MetricImpl`
    - `primitives/metrics.MetricsServer`
    - `primitives/metrics.serveMetric`
    - `primitives/metrics.sqlFlow`
    - `primitives/metrics.sqlLevel`
    - `primitives/metrics.SqlSplit`
    - `tasks/task-category.TaskCategory`
  - DB schema:
    - `plugins/debug/plugins/tests/server/internal/tables-events.ts`
    - `plugins/debug/plugins/tests/server/internal/tables.ts`
  - Exports (types): `DbExec`
  - Exports (values):
    - `_testCaseFailures`
    - `_testCaseTimings`
    - `_testCheckoutDigests`
    - `_testDigestGeneration`
    - `_testDigestsSettledTriggers`
    - `_testFileDaily`
    - `_testFileResults`
    - `_testFileStatus`
    - `_testHealthSamples`
    - `_testRuns`
    - `_testRunsIngestedTriggers`
    - `ingestedOpIds`
    - `ingestRunRecord`
    - `onTestMetricsChanged`
    - `recomputeFileStatus`
    - `testDigestsSettled`
    - `testMetricsChanged`
    - `testRunsIngested`
  - Register:
    - `defineJob('tests.results-cap')`
    - `defineTriggerEvent('tests.digestsSettled')`
    - `defineTriggerEvent('tests.runsIngested')`
    - `defineJob('retention.test_file_daily')`
    - `defineJob('retention.test_case_timings')`
    - `defineJob('retention.test_health_samples')`
    - `defineJob('retention.test_runs')`
  - Resources:
    - `tests.case-failures` (keyed)
    - `tests.case-failures:rows` (keyed, point)
    - `tests.case-timings` (keyed, window)
    - `tests.case-timings:groups` (push)
    - `tests.case-timings:rows` (keyed, point)
    - `tests.digest-generation` (push)
    - `tests.file-days` (keyed, window)
    - `tests.file-days:groups` (push)
    - `tests.file-days:rows` (keyed, point)
    - `tests.file-runs` (keyed, window)
    - `tests.file-runs:groups` (push)
    - `tests.file-runs:rows` (keyed, point)
    - `tests.file-status` (keyed)
    - `tests.file-status:rows` (keyed, point)
- Machine:
  - Uses: `infra/endpoints.implementMachine`
  - Exports (values):
    - `ingestRunRecordsNow`
    - `requestCheckoutDigests`
  - Register:
    - `defineFileWatcher('tests.run-records')`
    - `defineSupervisedJob('tests.checkout-digests')`
    - `defineSupervisedJob('tests.run-now')`
    - `defineRefReaction('tests.checkout-digests (refs/heads/main)')`
    - `defineWarmup('tests.ingest-catch-up')`
  - Routes: `POST /api/debug/tests/run-now`
- Core:
  - Uses:
    - `config_v2.defineConfig`
    - `fields.FieldsRecord`
    - `fields.nullable`
    - `fields/bool/config.boolField`
    - `fields/date/config.dateField`
    - `fields/duration/config.durationField`
    - `fields/int/config.intField`
    - `fields/json/config.jsonField`
    - `fields/text/config.enumTextField`
    - `fields/text/config.textField`
    - `ids.externalIdField`
    - `infra/endpoints.defineEndpoint`
    - `infra/entities.entityRef`
    - `network/live.liveCollection`
    - `network/live.LiveRowsCollection`
    - `network/live.liveValue`
    - `packages/list-bound.cappedList`
    - `primitives/metrics.defineMetric`
    - `primitives/metrics.defineMetricSource`
  - Exports (types):
    - `DigestGeneration`
    - `DigestGenerationState`
    - `StatusHistoryEntry`
    - `StatusInput`
    - `TestCaseFailureRow`
    - `TestCaseOutcome`
    - `TestCaseTimingRow`
    - `TestFileDayRow`
    - `TestFileRunRow`
    - `TestFileStatusRow`
    - `TestOrigin`
    - `TestOutcome`
    - `TestRunner`
    - `TestRunScope`
    - `TestStatus`
  - Exports (values):
    - `deriveStatus`
    - `DIGEST_GENERATION_STATES`
    - `DigestGenerationSchema`
    - `flakeRateMetric`
    - `pushGateWallMetric`
    - `RESULTS_KEPT_PER_FILE`
    - `RUN_NOW_MAX_PATHS`
    - `runFailureRateMetric`
    - `runsMetric`
    - `runTestsNow`
    - `staleShareMetric`
    - `STATUS_HISTORY_MAX`
    - `StatusHistoryEntrySchema`
    - `suiteWallMetric`
    - `TEST_CASE_OUTCOMES`
    - `TEST_DIGEST_GENERATION_ID`
    - `TEST_METRICS_KEPT_DAYS`
    - `TEST_ORIGIN_LABELS`
    - `TEST_ORIGINS`
    - `TEST_OUTCOMES`
    - `TEST_RUN_SCOPES`
    - `TEST_RUNNERS`
    - `TEST_STATUS_SEVERITY`
    - `TEST_STATUSES`
    - `testCaseFailureFields`
    - `testCaseFailures`
    - `testCaseFailuresEntityRef`
    - `testCaseTimingFields`
    - `testCaseTimings`
    - `testCaseTimingsEntityRef`
    - `testCheckoutDigestFields`
    - `testCheckoutDigestsEntityRef`
    - `testDigestGeneration`
    - `testDigestGenerationEntityRef`
    - `testDigestGenerationFields`
    - `testFileDailyEntityRef`
    - `testFileDailyFields`
    - `testFileDays`
    - `testFileResultFields`
    - `testFileResultsEntityRef`
    - `testFileRuns`
    - `testFileStatus`
    - `testFileStatusEntityRef`
    - `testFileStatusFields`
    - `testFileSubject`
    - `testHealthSampleFields`
    - `testHealthSamplesEntityRef`
    - `testRunFields`
    - `testRunnerConfig`
    - `testRunsEntityRef`
    - `TESTS_CATEGORY_ID`
    - `testsMetricSource`
    - `worstStatus`
- Cross-plugin:
  - Uses tokens:
    - `ui/tokens/color-palette --muted`
    - `ui/tokens/shape --radius`
    - `ui/tokens/shape --spacing`
  - Imported by:
    - `debug/tests/failing-report`
    - `debug/tests/idle-runner`
- Exemptions:
  - Exempts itself from: `ids:pk-declared` — `server/internal/tables-events.ts` (debt)
- Sub-plugins:
  - **`failing-report`** — Test-failing report kind's Debug → Reports summary view: one line naming the test file that started failing on main, and the commits it last passed and first failed at. The test-failing report kind…
  - **`idle-runner`** — Main's test runner (off unless turned on in Settings → Config, main only): after each push it runs the test files whose verdict on main's current code is owed — the files the push changed (stale…

<!-- AUTOGENERATED:END -->
