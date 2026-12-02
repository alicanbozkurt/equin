import noDetachedRun from "./no-detached-run";
import type { LintContribution } from "@plugins/framework/plugins/tooling/plugins/lint/core";

export default {
  name: "coalesce",
  rules: {
    // A coalesced run that is its own root entry is declared (`rootEntry`),
    // never detached by hand inside `run`.
    "no-detached-run": noDetachedRun,
  },
} satisfies LintContribution;
