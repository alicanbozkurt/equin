import { lintRuleCreator } from "@plugins/framework/plugins/tooling/plugins/lint/core";
import type { TSESTree } from "@typescript-eslint/utils";

const createRule = lintRuleCreator(import.meta.url);

/** The safe-area env() insets (top, right, bottom, left), in a class, a style or a template. */
const SAFE_AREA = /safe-area-inset-/;

/** The text of a string literal or a template (its static parts). */
function textOf(node: TSESTree.Node): string | undefined {
  if (node.type === "Literal" && typeof node.value === "string")
    return node.value;
  if (node.type === "TemplateLiteral")
    return node.quasis.map((q) => q.value.cooked ?? q.value.raw).join("${}");
  return undefined;
}

const HOME = "@plugins/primitives/plugins/dom/plugins/viewport-insets/web";

/**
 * No flaw: the browser hands every script `visualViewport` and every style
 * `env()`, so no API can stop them being read. The rule keeps the insets in
 * one plugin, so the keyboard and the safe areas stay one bottom inset (and
 * the simulated keyboard reaches every reader).
 */
export default createRule({
  name: "no-raw-viewport-inset",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow reading visualViewport or the safe-area env() insets outside primitives/dom/viewport-insets.",
    },
    schema: [],
    messages: {
      visualViewport:
        "A raw visualViewport read is a second, disagreeing idea of the on-screen keyboard (and misses the simulated one). " +
        `Read \`useKeyboardInset()\` from ${HOME}, or lay out with \`--keyboard-inset\` / \`--inset-bottom\` / \`KeyboardDock\`.`,
      safeArea:
        "A raw safe-area env() inset ignores the keyboard sharing the bottom edge. " +
        "Use the viewport insets' variables: `--safe-top` / `--safe-right` / `--safe-left`, and `--inset-bottom` (a fixed element at the bottom) or `--dock-bottom` (a bar at the bottom of the frame, `KeyboardDock`).",
    },
  },
  defaultOptions: [],
  create(context) {
    const check = (node: TSESTree.Literal | TSESTree.TemplateLiteral): void => {
      const text = textOf(node);
      if (text !== undefined && SAFE_AREA.test(text))
        context.report({ node, messageId: "safeArea" });
    };
    return {
      Literal: check,
      TemplateLiteral: check,
      MemberExpression(node) {
        if (
          !node.computed &&
          node.property.type === "Identifier" &&
          node.property.name === "visualViewport"
        )
          context.report({ node, messageId: "visualViewport" });
      },
      Identifier(node) {
        // A bare `visualViewport` global (not a property, not a declaration).
        if (node.name !== "visualViewport") return;
        const parent = node.parent;
        if (parent?.type === "MemberExpression" && parent.property === node)
          return;
        // Destructured from a value (`const { visualViewport } = window`):
        // a read like any other.
        if (
          parent?.type === "Property" &&
          parent.parent.type === "ObjectPattern" &&
          parent.value === node
        )
          return context.report({ node, messageId: "visualViewport" });
        if (
          parent?.type === "Property" ||
          parent?.type === "VariableDeclarator" ||
          parent?.type === "TSPropertySignature"
        )
          return;
        context.report({ node, messageId: "visualViewport" });
      },
    };
  },
});
