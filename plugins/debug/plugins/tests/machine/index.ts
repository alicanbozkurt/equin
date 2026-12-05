import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import {
  ExcludeFromFork,
  KeepInFork,
} from "@plugins/database/plugins/admin/server";
import {
  _testCaseTimings,
  _testFileDaily,
  _testFileResults,
  _testFileStatus,
} from "../server/internal/tables";
import { runTestsNow } from "../core";
import {
  checkoutDigestsJob,
  digestGenerationServed,
  digestsOnMainAdvance,
} from "./internal/checkout-digests";
import {
  ingestCatchUpWarmup,
  startIngest,
  stopIngest,
  testRunRecordsWatcher,
} from "./internal/ingest";
import { handleRunNow, runNowJob } from "./internal/run-now";

export { requestCheckoutDigests } from "./internal/checkout-digests";
export { ingestRunRecordsNow } from "./internal/ingest";

export default {
  description:
    "Debug → Tests, desktop-only half: ingests the host-global test-run records into this backend's tables (a watch on the records dir, and a catch-up pass after boot as a warm-up), keeps the checkout's test digests current while the page is open (the tests.checkout-digests supervised job, asked on subscribe and on every advance of main, behind the tests.digest-generation value; requestCheckoutDigests is also how main's test runner follows main's head), and runs Run now's `./equin test` as the tests.run-now supervised job.",
  httpRoutes: {
    [runTestsNow.route]: handleRunNow,
  },
  register: [
    testRunRecordsWatcher,
    checkoutDigestsJob,
    runNowJob,
    digestsOnMainAdvance,
    ingestCatchUpWarmup,
  ],
  contributions: [
    ExcludeFromFork({
      table: _testCaseTimings,
      reason:
        "Each file's slowest cases from this checkout's own latest run: main's rows describe main's runs, and the fork's own runs replace them.",
    }),
    KeepInFork({
      table: _testFileResults,
      reason:
        "The ingest skips runs the database already holds: without main's results a fork's first boot re-ingests every record of the host-global test-runs directory (~6.5k files, ~300 MB), and results older than its 14-day pruning could not come back.",
    }),
    KeepInFork({
      table: _testFileStatus,
      reason:
        "Derived from the kept results and recomputed only for files whose digest moved, so an empty copy would leave unchanged files blank on the fork's Tests page.",
    }),
    KeepInFork({
      table: _testFileDaily,
      reason:
        "Written by the same ingest as the kept runs: emptied beside them it would stay empty for good.",
    }),
    ...digestGenerationServed.declare,
  ],
  onReady: startIngest,
  onShutdown: stopIngest,
} satisfies MachinePluginDefinition;
