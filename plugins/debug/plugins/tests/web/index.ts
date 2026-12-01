import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Pane } from "@plugins/primitives/plugins/pane/web";
import { DebugApp } from "@plugins/apps/plugins/debug/plugins/shell/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { ConfigV2 } from "@plugins/config_v2/web";
import { testRunnerConfig } from "../core";
import { testFilePane, testHealthPane, testsPane } from "./panes";
import {
  investigateFailedCases,
  investigateFailedRuns,
  investigateFailingFiles,
} from "./internal/investigate";

export default {
  description:
    "Debug → Tests: every test file of this checkout with its last known status — harvested from the `./equin test` runs agents already do, matched to the current code by digest — as summary cards (the status filter) over a plugin tree coloured by worst status, and a detail pane per file (last run, failing cases, why flaky, duration over time, slowest cases, recent runs, Run now, Investigate); and Debug → Test health, the `tests` metrics over time (push-gate and full-suite wall time, runs and their failure rate by who ran them, flake rate, stale share).",
  contributions: [
    ConfigV2.WebRegister({ descriptor: testRunnerConfig }),
    Pane.Register({ pane: testsPane }),
    investigateFailingFiles,
    investigateFailedRuns,
    investigateFailedCases,
    Pane.Register({ pane: testFilePane }),
    Pane.Register({ pane: testHealthPane }),
    DebugApp.Sidebar({
      id: "test-health",
      title: "Test health",
      icon: symbol("monitoring"),
      opens: { pane: testHealthPane, params: {} },
    }),
    DebugApp.Sidebar({
      id: "tests",
      title: "Tests",
      icon: symbol("science"),
      opens: { pane: testsPane, params: {} },
    }),
  ],
  slots: {
    tests: testsPane,
    testFile: testFilePane,
    testHealth: testHealthPane,
  },
} satisfies PluginDefinition;
