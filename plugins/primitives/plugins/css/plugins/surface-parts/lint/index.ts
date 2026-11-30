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
 */
export default {
  name: "surface-parts",
  rules: {},
  // A class rule is a FACTORY: it takes the one shared class-token walk from
  // `buildLintConfig`. See lint/core/class-token-walk.ts.
  classRules: {
    "no-spacing-in-feature": noSpacingInFeature,
  },
} satisfies LintContribution;
