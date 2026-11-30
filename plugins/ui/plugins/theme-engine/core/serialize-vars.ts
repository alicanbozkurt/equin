// Pure serialization of a token group's resolved values into the
// light-and-dark CSS text painted per group. One function for both painters
// — the browser's ThemeInjector and the server that renders the first frame's
// CSS into the HTML (see paint.ts) — so the browser adopts the server's
// elements without rewriting them: the no-flash first frame depends on that
// identity.

import {
  ROOT_SCHEME_SELECTORS,
  type SchemeSelectors,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/core";
import { touchRule } from "@plugins/primitives/plugins/dom/plugins/input-mode/core";

type VarsDescriptor = {
  vars: Record<string, string>;
  /** The schema, for the tokens' `touch` values; absent paints none. */
  schema?: Record<string, { touch?: string }>;
};

/** Serialize a value map into `  --css-var: value;` lines, skipping unknown keys. */
export function buildVarsBlock(
  descriptor: VarsDescriptor,
  values: Record<string, string>,
): string {
  return Object.entries(values)
    .map(([key, value]) => {
      const cssVar = descriptor.vars[key];
      if (!cssVar) return null;
      return `  ${cssVar}: ${value};`;
    })
    .filter(Boolean)
    .join("\n");
}

/**
 * The full `<light>{…}<dark>{…}` block for one token group, given resolved values.
 *
 * `selectors` defaults to the desktop's base pair — `:root` and every colour
 * scheme carrier, in its scheme (ui-kit's `ROOT_SCHEME_SELECTORS`). Scoped
 * callers pass a `[data-theme-scope]` pair instead (`themeScopeSelectors`).
 */
export function renderGroupBlock(
  descriptor: VarsDescriptor,
  light: Record<string, string>,
  dark: Record<string, string>,
  selectors: SchemeSelectors = ROOT_SCHEME_SELECTORS,
): string {
  const darkRule = `${selectors.dark} {\n${buildVarsBlock(descriptor, dark)}\n}`;
  const block = `${selectors.light} {\n${buildVarsBlock(descriptor, light)}\n}\n${
    selectors.darkScope === undefined
      ? darkRule
      : `${selectors.darkScope} {\n${darkRule}\n}`
  }`;
  const touch = touchBlock(descriptor, light, selectors);
  return touch === undefined ? block : `${block}\n${touch}`;
}

/**
 * The block's touch values: every token it declares that has a `touch` value,
 * re-declared `!important` on the same elements while the page is touch. The
 * light selector alone, since a touch value is the same in both schemes and
 * the dark half's elements are among the light half's. `!important` because
 * the touch value wins over every theme (`TokenGroupField.touch`): over a
 * scoped block on the same element whatever its weight or order, and over a
 * carrier's re-declaration of the base tokens. Each block repeats it for the
 * tokens IT declares, so a scope setting its own control height is overridden
 * there too, and a scope that leaves one out inherits the touch value.
 */
function touchBlock(
  descriptor: VarsDescriptor,
  declared: Record<string, string>,
  selectors: SchemeSelectors,
): string | undefined {
  const schema = descriptor.schema;
  if (schema === undefined) return undefined;
  const lines: string[] = [];
  for (const key of Object.keys(declared)) {
    const touch = schema[key]?.touch;
    const cssVar = descriptor.vars[key];
    if (touch === undefined || cssVar === undefined) continue;
    lines.push(`  ${cssVar}: ${touch} !important;`);
  }
  if (lines.length === 0) return undefined;
  return touchRule(selectors.light, lines.join("\n"));
}
