import noCpuSpinner from "./no-cpu-spinner";
import noNetworkidle from "./no-networkidle";
import noRequestInterception from "./no-request-interception";

export default {
  name: "e2e-harness",
  rules: {
    "no-networkidle": noNetworkidle,
    // A CPU load is startCpuLoad (e2e/cpu-load.ts), never a hand-written spinner.
    "no-cpu-spinner": noCpuSpinner,
    // An e2e script never fakes an app request's failure: it files real
    // reports. Forced reads (live-state/e2e) stage a read's states instead.
    "no-request-interception": noRequestInterception,
  },
  /**
   * Enforced in e2e files, which contributed rules are otherwise off in (see
   * lint/core/non-app-globs.ts). `no-networkidle` fires on e2e files ONLY (the
   * rule checks the path itself): it catches a wait that times out on every
   * run, and its remedy lives in the harness's own `e2e` barrel, which every
   * e2e file may import. `no-cpu-spinner` fires in e2e scripts above all —
   * that is where load generators live — and everywhere else but tests.
   * `no-request-interception` fires on e2e files only (by path, as
   * `no-networkidle`): an intercepted app request files real reports on the
   * deploy the script opens, and its remedy (`forceLiveRead` /
   * `armLiveRead`) is live-state's `e2e` barrel, which e2e files may import.
   */
  enforceEverywhere: [
    "no-networkidle",
    "no-cpu-spinner",
    "no-request-interception",
  ],
  // Every legitimate interception (a non-app URL, a real failure under test)
  // is permanent; an app request faked for a picture is migrated, never
  // tracked as debt.
  noDebt: ["no-request-interception"],
  // A test may spin a thread on purpose (a stall it asserts on); research
  // and generated files run nothing.
  outOfScope: { "no-cpu-spinner": ["test", "research", "generated"] },
};
