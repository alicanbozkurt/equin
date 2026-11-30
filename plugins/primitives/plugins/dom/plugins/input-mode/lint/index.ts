import type { LintContribution } from "@plugins/framework/plugins/tooling/plugins/lint/core";
import noRawInputQuery from "./no-raw-input-query";

export default {
  name: "input-mode",
  rules: { "no-raw-input-query": noRawInputQuery },
  // A script, CLI or central process never runs in a page; research is prose.
  outOfScope: {
    "no-raw-input-query": [
      "script",
      "bin",
      "central",
      "provision",
      "cli",
      "research",
    ],
  },
} satisfies LintContribution;
