import type { ReactElement } from "react";
import { useLive } from "@plugins/network/plugins/live/web";
import { matchResource } from "@plugins/network/plugins/live/plugins/live-state/web";
import {
  DataView,
  defineDataView,
  fieldOverrides,
  liveDataSource,
} from "@plugins/primitives/plugins/data-view/web";
import {
  ChartState,
  TimeChart,
} from "@plugins/primitives/plugins/metrics/plugins/chart-kit/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { useDateFormatter } from "@plugins/fields/plugins/date/plugins/format/web";
import {
  TEST_METRICS_KEPT_DAYS,
  testCaseTimings,
  testFileDays,
  type TestCaseTimingRow,
  type TestFileDayRow,
} from "../../core";
import { fileSpeedSeries } from "../internal/file-speed";

/**
 * One file's speed over its recorded UTC days: the fastest passing run of
 * each day (what the file costs, least moved by a loaded host) and their
 * mean. A day without a passing run is a gap.
 */
export function FileSpeed({ path }: { path: string }): ReactElement {
  const days = useLive(testFileDays, {
    where: { path },
    limit: TEST_METRICS_KEPT_DAYS,
  });
  return (
    <Stack gap="xs">
      <Text variant="subheading">Duration over time</Text>
      <Text tone="muted" variant="caption">
        Passing runs per UTC day, every checkout&apos;s — the last{" "}
        {TEST_METRICS_KEPT_DAYS} days.
      </Text>
      {matchResource(days, {
        loading: () => <ChartState state="loading" height={CHART_HEIGHT} />,
        error: (err) => (
          <ChartState
            state="error"
            message={err.message}
            height={CHART_HEIGHT}
          />
        ),
        ready: (rows) => <SpeedChart path={path} rows={rows} />,
      })}
    </Stack>
  );
}

const CHART_HEIGHT = 180;

function SpeedChart({
  path,
  rows,
}: {
  path: string;
  rows: readonly TestFileDayRow[];
}): ReactElement {
  const fmt = useDateFormatter();
  const series = fileSpeedSeries(rows, new Date());
  if (series.days.length === 0)
    return (
      <ChartState
        state="empty"
        message="No run of this file recorded since day records began."
        height={CHART_HEIGHT}
      />
    );
  return (
    <TimeChart
      label={`Duration of ${path} per UTC day`}
      kind="line"
      unit="seconds"
      height={CHART_HEIGHT}
      buckets={series.days.map((d, i) => ({
        short: fmt.date(d, { timeZone: "UTC" }),
        label: `${fmt.weekday(d, "short", "UTC")}, ${fmt.date(d, { timeZone: "UTC" })} (UTC)`,
        partial: i === series.days.length - 1,
      }))}
      series={[
        { key: "fastest", label: "Fastest", values: series.fastest },
        { key: "mean", label: "Mean", values: series.mean },
      ]}
    />
  );
}

const CASES_VIEW = defineDataView("debug.tests.case-timings");

const casesSource = liveDataSource(testCaseTimings, {
  surface: CASES_VIEW,
  searchable: ["caseId"],
  unscoped: {
    reason:
      "one file's slowest cases, at most 20: custom columns would sort and filter nothing worth a scope",
  },
});

const caseOverrides = fieldOverrides(testCaseTimings, {
  path: { visible: false },
});

/**
 * One file's slowest cases, from this checkout's own latest run of it (on
 * main: main's code). An agent's run of its edits never replaces them.
 */
export function SlowestCases({ path }: { path: string }): ReactElement {
  return (
    <Stack gap="xs">
      <Text variant="subheading">Slowest cases</Text>
      <Text tone="muted" variant="caption">
        From this checkout&apos;s own latest run of the file.
      </Text>
      <DataView<TestCaseTimingRow>
        overrides={caseOverrides}
        recipe="ledger"
        // The duration leads: what the list is for, and a case's long title
        // would push a trailing one out of a narrow detail pane.
        place={{ durationMs: "lead", outcome: "trail" }}
        views={["table"]}
        defaultView="slowest"
        emptyState={
          <>
            No case timing yet: this checkout has not run the file since they
            were recorded.
          </>
        }
        source={casesSource.scoped({ where: { path } })}
      />
    </Stack>
  );
}
