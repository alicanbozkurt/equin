import noRawMutationObserver from "./no-raw-mutation-observer";
import type { LintContribution } from "@plugins/framework/plugins/tooling/plugins/lint/core";

export default {
  name: "mutation-observer-safety",
  rules: {
    "no-raw-mutation-observer": noRawMutationObserver,
  },
} satisfies LintContribution;
