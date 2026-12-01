import type { ReactElement } from "react";
import type { BoardSpec } from "@plugins/primitives/plugins/metrics/core";
import { BoardView } from "@plugins/primitives/plugins/metrics/web";
import { Inset } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import {
  flakeRateMetric,
  pushGateWallMetric,
  runFailureRateMetric,
  runsMetric,
  staleShareMetric,
  suiteWallMetric,
} from "../../core";

// The suite's health over time: how long it takes (the push gate, a full
// run), how often runs fail (split by who ran them: an agent's runs test its
// own edits, the test runner's say whether main is broken), and how much of
// the checkout's verdict is flaky or stale.
const HEALTH: BoardSpec = {
  params: {},
  sections: [
    {
      id: "speed",
      title: "Wall time",
      focus: {
        items: [
          { metric: pushGateWallMetric.id },
          { metric: suiteWallMetric.id },
        ],
      },
      cards: [],
    },
    {
      id: "runs",
      title: "Runs",
      focus: {
        items: [
          { metric: runFailureRateMetric.id, split: "origin" },
          { metric: runsMetric.id, split: "origin" },
        ],
      },
      cards: [],
    },
    {
      id: "verdicts",
      title: "Verdicts",
      focus: {
        items: [
          { metric: flakeRateMetric.id },
          { metric: staleShareMetric.id },
        ],
      },
      cards: [],
    },
  ],
};

/** Debug → Test health: the `tests` metrics over a chosen range. */
export function TestHealth(): ReactElement {
  return (
    <Inset pad="md">
      <BoardView spec={HEALTH} storageKey="debug.tests.health" viewId="main" />
    </Inset>
  );
}
