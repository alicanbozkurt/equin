import {
  defineMetric,
  defineMetricSource,
} from "@plugins/primitives/plugins/metrics/core";

// The test suite's health over time, as metrics (`primitives/metrics`): drawn
// by Debug → Tests' Health section, served by this plugin's server half from
// `test_runs` (runs) and `test_health_samples` (the status counts over time).
// Kept TEST_METRICS_KEPT_DAYS days.

export const testsMetricSource = defineMetricSource({
  id: "tests",
  label: "Tests",
});

const byOrigin = [{ id: "origin", label: "Run by" }] as const;

/** Median wall time of a full-suite run (`./equin test` with no paths). */
export const suiteWallMetric = defineMetric(testsMetricSource, {
  id: "suite-wall",
  label: "Full suite",
  description:
    "Median wall time of a full `./equin test` run (no paths), from its start — digests and waiting for a host slot included — to its verdict.",
  unit: "seconds",
  polarity: "down",
  measure: "rate",
  splits: byOrigin,
});

/** Median wall time of the push test gate's runs. */
export const pushGateWallMetric = defineMetric(testsMetricSource, {
  id: "push-gate-wall",
  label: "Push gate",
  description:
    "Median wall time of the test runs `./equin push` makes before a change lands (the change's affected tests, and a run at main's base when one is needed).",
  unit: "seconds",
  polarity: "down",
  measure: "rate",
});

/** How many runs were harvested. */
export const runsMetric = defineMetric(testsMetricSource, {
  id: "runs",
  label: "Runs",
  description: "Harvested `./equin test` runs.",
  unit: "count",
  polarity: "neutral",
  measure: "flow",
  splits: byOrigin,
});

/** The share of runs in which a file failed or did not load. */
export const runFailureRateMetric = defineMetric(testsMetricSource, {
  id: "run-failure-rate",
  label: "Runs failing",
  description:
    "Share of runs in which a test file failed or did not load. An agent's runs test its unlanded edits; the test runner's (main's own) say whether main is broken.",
  unit: "percent",
  polarity: "down",
  measure: "rate",
  splits: byOrigin,
});

/** Flaky files among the files with a verdict on their current code. */
export const flakeRateMetric = defineMetric(testsMetricSource, {
  id: "flake-rate",
  label: "Flaky",
  description:
    "Share of the checkout's test files with a verdict on their current code that both passed and failed on it.",
  unit: "percent",
  polarity: "down",
  measure: "level",
});

/** Stale files among every test file of the checkout. */
export const staleShareMetric = defineMetric(testsMetricSource, {
  id: "stale-share",
  label: "Stale",
  description:
    "Share of the checkout's test files whose current code has no result yet (they ran before, on other code).",
  unit: "percent",
  polarity: "down",
  measure: "level",
});
