import noCpuSpinner from "./no-cpu-spinner";
import noNetworkidle from "./no-networkidle";

export default {
  name: "e2e-harness",
  rules: {
    "no-networkidle": noNetworkidle,
    // A CPU load is startCpuLoad (e2e/cpu-load.ts), never a hand-written spinner.
    "no-cpu-spinner": noCpuSpinner,
  },
  /**
   * Enforced in e2e files, which contributed rules are otherwise off in (see
   * lint/core/non-app-globs.ts). `no-networkidle` fires on e2e files ONLY (the
   * rule checks the path itself): it catches a wait that times out on every
   * run, and its remedy lives in the harness's own `e2e` barrel, which every
   * e2e file may import. `no-cpu-spinner` fires in e2e scripts above all —
   * that is where load generators live — and everywhere else but tests.
   */
  enforceEverywhere: ["no-networkidle", "no-cpu-spinner"],
  // A test may spin a thread on purpose (a stall it asserts on); research
  // and generated files run nothing.
  outOfScope: { "no-cpu-spinner": ["test", "research", "generated"] },
};
