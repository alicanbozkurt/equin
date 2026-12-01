# Test metrics: file speed over time, per-case durations, health overview

## Context

Asked by the user (task-1796084147-12bhdf) after "do we have a good test monitoring
system?". Debug → Tests (`plugins/debug/plugins/tests`) already harvests every
`./equin test` run into Postgres and derives a per-file status, but:

- a file's duration is only its last run (plus ≤32 raw results, mixed origins) — no trend;
- case durations are parsed from JUnit and dropped (`junit.ts:151`, used only as a
  per-file fallback) — no way to see which case of a slow file is slow;
- nothing shows suite / push-gate wall time, failure rate, flake rate or stale share
  over time; answering needed hand-written SQL.
- push-gate runs are recorded as `agent` (`gate.ts:84` sets no origin).

Scope: metrics + charts, findable by agents through `query_db` + docs (user's choice).
**No reporting / alerting.**

Measured volume (main, 2026-12-01): ~50k file results/day, ~480k cases/day,
`test_file_results` 156k rows / 189 MB (capped 32 per file), `test_runs` 7.5k rows
(never pruned). Storing every case of every run is out.

## Design

### 0. Run record v2 (`framework/cli/test/plugins/record`)

Bump `TEST_RUN_RECORD_VERSION` to 2 — the designed forward-compat path: backends on
older code skip an unknown `v` silently (`ingest.ts:95`), whereas a new enum value
in v1 would be flagged *malformed* by every older worktree backend.

v2 adds:
- `origin` gains `"push"` (`TEST_ORIGINS` duplicate in `tests/core/internal/entities.ts`,
  `ORIGIN_LABEL`, env-keys doc).
- `scope: "all" | "paths"` — `"all"` when the command got no paths (`run.ts:587`).
  This is what "suite wall time" means; a targeted run is not a suite.
- per file `slowCases: cappedList({ caseId, durationMs, outcome }, 20)` — the file's
  20 slowest cases, plus `caseCount` already there. Bounded record size (a full run
  ≈ 3.4k files × ≤20), and "which case is slow" only needs the top.

Ingest reads v1 and v2: a v1 record maps to `scope: null` (not known — never
guessed) and no case timings.

Writers:
- `junit.ts`: collect `{ file, caseId, ms, outcome }` per `<testcase>` (bun and
  vitest both emit `time` per case — verified with bun 1.4.5); `file-results.ts`
  keeps the top 20 per file.
- `harvest.ts`: `scope` from the run's path list.
- push gate `gate.ts runTests`: `TEST_ORIGIN: "push"` (both the change's run and
  `runAtCommit`'s base run). A gate that *joins* an in-flight run keeps that run's
  origin — documented.

### 1. File speed over time — `test_file_daily`

New table keyed `(path, day)` (UTC date): `runs, passed, failed, minMs, maxMs,
sumMs`. Upserted in `ingestRunRecord`'s transaction, one row per file result,
all origins. Chart **min** (load-robust: the host's best run that day) and mean.
~3k rows/day; kept 90 days (`defineRetention`, infra/retention).

UTC days (not the viewer's zone): the table is a rollup written at ingest, which
cannot know the viewer's zone; labelled "UTC" on the chart.

Web: file detail gets a "Duration over time" `TimeChart kind="line"` (chart-kit)
above Recent runs, from a new live collection `tests.file-daily`
(`serveCollection`, scoped `where: { path }`, `maxLimit` 180).

### 2. Per-case durations — `test_case_timings`

Keyed `(path, caseId)`: `durationMs, outcome, opId, digest, at`. Replaced per file
(delete that file's rows + insert its slowCases) on ingest, **only for this
checkout's own runs** (`slug === runtimeNamespace()`, the existing "own run"
definition). On main that is main's code (idle runner, run-now); in a worktree, its
agent's runs. ≈ 3.4k files × ≤20 rows; churn ≈ main's own runs only (~30k rows/day).

Why not all origins: agents' runs are of their unlanded edits; a case's timing from
someone's WIP would overwrite main's.

Web: file detail gets a "Slowest cases" DataView (case, duration, outcome, when),
from a live collection `tests.case-timings` scoped by path. The tree's file rows
keep their duration column.

### 3. Health overview — metrics primitive

First real consumer of `plugins/primitives/plugins/metrics`. A `tests` metric
source (core, data) served from `tests/server` via `MetricsServer.Source`,
`changes` = the existing `testRunsIngested` / digest events (no polling):

| metric | measure | definition | split |
|---|---|---|---|
| `tests.suite-wall` | rate | median `finishedAt − startedAt` of `test_runs` with `scope = 'all'` | origin |
| `tests.push-gate-wall` | rate | median wall of `origin = 'push'` runs | — |
| `tests.runs` | flow | count of runs | origin |
| `tests.run-failure-rate` | rate | runs with `failedCount > 0` / runs | origin |
| `tests.flake-rate` | level | flaky files / files with a verdict, at bucket end | — |
| `tests.stale-share` | level | stale files / all test files, at bucket end | — |

Run metrics: `sqlFlow` over `test_runs` (agg `percentile_cont(0.5)`, `avg(...)`),
`empty: null` for medians/ratios. Before this ships, `scope`/`push` exist only for
new runs: older buckets read null (gap), not 0.

Flake / stale need the status over time, which isn't kept: new table
`test_health_samples(at, files, passing, failing, flaky, stale, never)`, one row
written by `recomputeFileStatus` **only when the counts changed** (change-driven,
no schedule). Kept 90 days (`defineRetention`). Evaluated as "latest sample ≤ bucket end" (small custom evaluate;
`sqlLevel` counts live rows, it doesn't read a sampled value).

`test_runs` (today never pruned, 7.5k rows) also gets a 90-day `defineRetention` — the run metrics read at most 90 days, and ingest dedupe only needs the 14 days run records live on disk.

Web: a Health section at the top of Debug → Tests: `MetricTile`s (suite wall,
push-gate wall, failure rate, flake rate, stale share) + `MetricCard`s for the
selected one, with `RangeBar` (7d default).

### 4. Docs for agents

`tests/CLAUDE.md`: a "Metrics" section — each table, what a row means, and 4–5
ready queries (slowest files this week by min, a file's trend, slowest cases,
push-gate wall by day, failure rate by origin). One line in the `debug` skill
pointing at it.

## Files

- `plugins/framework/plugins/cli/plugins/test/plugins/record/core/internal/run-record.ts` — v2 schema
- `plugins/framework/plugins/cli/plugins/test/core/internal/junit.ts`, `file-results.ts` — case timings
- `plugins/framework/plugins/cli/plugins/test/cli/harvest.ts`, `run.ts` — scope
- `plugins/framework/plugins/cli/plugins/push/plugins/test-gate/cli/internal/gate.ts` — origin push
- `plugins/debug/plugins/tests/core/internal/{entities,resources,metrics}.ts` — fields, collections, metric source
- `plugins/debug/plugins/tests/server/internal/{tables,ingest-record,recompute,cap-job,metrics}.ts`
- `plugins/debug/plugins/tests/machine/internal/ingest.ts` — v1 + v2
- `plugins/debug/plugins/tests/web/components/{tests-view,file-detail}.tsx` (+ a health section component)
- `plugins/debug/plugins/tests/CLAUDE.md`, `.claude/skills/debug/SKILL.md`

Reuse: `cappedList` (`packages/list-bound`), `serveCollection`, chart-kit `TimeChart`,
`MetricTile`/`MetricCard`/`RangeBar`, `sqlFlow`, `executeRows`, existing
`runtimeNamespace()` own-run rule, `defineRetention` (infra/retention).

## Verification

- Unit: `junit.test.ts` (case times for bun + vitest fixtures), `file-results.test.ts`
  (top-20 cut), ingest of v1 and v2 records, `status.db.test.ts` (sample only on
  change), daily upsert + case replacement, retention declarations, metric evaluators
  (`served.test.ts` pattern) incl. null for uncovered buckets.
- `./equin build`, then in this worktree run `./equin test <a few files>` and
  `./equin test` with no paths once if the host allows; check rows via `query_db`;
  open Debug → Tests on this build: Health tiles, a file's duration chart and
  slowest cases. `register_before_after` for the page.
- Run the docs' example queries against this worktree DB.

## Not in scope

Reporting/alerts (slowdown, persistent flakiness), per-case history over time, a
generic metrics MCP tool.
