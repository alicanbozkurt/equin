import { lintRuleCreator } from "@plugins/framework/plugins/tooling/plugins/lint/core";
import type { TSESTree } from "@typescript-eslint/utils";

const createRule = lintRuleCreator(import.meta.url);

/** A pointer / hover media feature: `(pointer:`, `(any-hover:`, `@media(hover:none)`. */
const INPUT_FEATURE = /\(\s*(?:any-)?(?:pointer|hover)\s*:/;
/** A viewport-size media feature: `(max-width: …)`, `(min-height: …)`, `(width < …)`. */
const SIZE_FEATURE =
  /\(\s*(?:(?:min|max)-)?(?:device-)?(?:width|height)\s*[:<>=]/;
/** A container query names a box's own size — what a component should read. */
const CONTAINER_QUERY = /@container\b/;

/** The text of a string literal or a template (its static parts). */
function textOf(node: TSESTree.Node): string | undefined {
  if (node.type === "Literal" && typeof node.value === "string")
    return node.value;
  if (node.type === "TemplateLiteral")
    return node.quasis.map((q) => q.value.cooked ?? q.value.raw).join("${}");
  return undefined;
}

const HOME = "@plugins/primitives/plugins/dom/plugins/input-mode/web";

/**
 * No flaw: a media query is a string, so no API can stop one being written.
 * The rule keeps the two answers — how the user points, how much room the
 * window has — in one plugin, so a forced Touch mode and the phone breakpoint
 * reach every caller.
 */
export default createRule({
  name: "no-raw-input-query",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow pointer / hover and viewport-size media queries written as strings outside primitives/dom/input-mode.",
    },
    schema: [],
    messages: {
      input:
        "A raw pointer / hover media query misses Touch mode (forced on to test a laptop, on in the phone window) and lets each feature define touch its own way. " +
        `Read \`useIsTouch()\` from ${HOME}, or style with the \`touch:\` variant.`,
      size:
        "A raw viewport-size media query picks its own phone breakpoint. " +
        `For the whole window, read \`useIsPhone()\` from ${HOME} or style with \`phone:\`; ` +
        "for a component sizing itself, read its own box (a container query, element-size's useElementSize).",
    },
  },
  defaultOptions: [],
  create(context) {
    const check = (node: TSESTree.Literal | TSESTree.TemplateLiteral): void => {
      const text = textOf(node);
      if (text === undefined) return;
      if (INPUT_FEATURE.test(text)) {
        context.report({ node, messageId: "input" });
      } else if (SIZE_FEATURE.test(text) && !CONTAINER_QUERY.test(text)) {
        context.report({ node, messageId: "size" });
      }
    };
    return { Literal: check, TemplateLiteral: check };
  },
});
