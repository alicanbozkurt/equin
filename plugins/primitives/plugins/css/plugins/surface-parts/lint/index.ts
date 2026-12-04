import noPartPaneInFeature from "./no-part-pane-in-feature";
import noSpacingInFeature from "./no-spacing-in-feature";
import type { LintContribution } from "@plugins/framework/plugins/tooling/plugins/lint/core";

/**
 * Lint barrel for surface parts. The root `eslint.config.ts` auto-discovers
 * this default export and registers the rule repo-wide as `error`.
 *
 * `no-spacing-in-feature`: feature code states no inset. `plugins/primitives`
 * and `plugins/ui` exempt themselves (they own spacing); an app that is not
 * migrated carries one debt entry for its directory, and
 * `surface-parts:debt-only-shrinks` refuses a new one.
 *
 * `no-part-pane-in-feature`: a pane on the parts is `<PaneChrome layout>`,
 * which renders the `Part.Pane`. Only `PaneChrome` and stages with no pane
 * (exhibits) write one, each under a `sanctioned` exemption.
 */
export default {
  name: "surface-parts",
  rules: {
    "no-part-pane-in-feature": noPartPaneInFeature,
  },
  // A class rule is a FACTORY: it takes the one shared class-token walk from
  // `buildLintConfig`. See lint/core/class-token-walk.ts.
  classRules: {
    "no-spacing-in-feature": noSpacingInFeature,
  },
} satisfies LintContribution;
