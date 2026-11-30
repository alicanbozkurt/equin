import type { LintContribution } from "@plugins/framework/plugins/tooling/plugins/lint/core";
import noRawViewportInset from "./no-raw-viewport-inset";

export default {
  name: "viewport-insets",
  rules: { "no-raw-viewport-inset": noRawViewportInset },
  // A script, CLI or central process never lays out a page; research is prose.
  outOfScope: {
    "no-raw-viewport-inset": [
      "script",
      "bin",
      "central",
      "provision",
      "cli",
      "research",
    ],
  },
} satisfies LintContribution;
