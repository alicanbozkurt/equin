/** The lint rule: feature code states no inset. */
export const LINT_RULE = "surface-parts/no-spacing-in-feature";
/** Its stylesheet half, a check. */
export const CSS_RULE = "surface-parts:no-spacing-in-feature-css";
/** Both: the rules whose debt may only shrink. */
export const SPACING_RULES: ReadonlySet<string> = new Set([
  LINT_RULE,
  CSS_RULE,
]);
