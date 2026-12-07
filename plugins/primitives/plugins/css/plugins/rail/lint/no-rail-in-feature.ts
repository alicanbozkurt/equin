import { lintRuleCreator } from "@plugins/framework/plugins/tooling/plugins/lint/core";
import type { TSESTree } from "@typescript-eslint/utils";
import type { LintToolkit } from "@plugins/framework/plugins/tooling/plugins/lint/core";

const createRule = lintRuleCreator(import.meta.url);

/**
 * The rail is private to primitives
 * (research/2026-12-05-global-edge-spacing-census.md, decision D17).
 *
 * A `rail-*` class opens, follows or escapes a region. Which of the three is
 * right depends on what the boxes around it did, and a wrong one is silent:
 * an inset applied twice, a box overhanging its parent. So the classes are
 * written by the shared primitives (`plugins/primitives`, `plugins/ui`, which
 * exempt themselves) and by nothing else: feature code states a surface
 * (`<PaneChrome layout>`, `Part.Panel`, `Part.Card`) and the surface owns the
 * edge.
 *
 * Refused outside those two umbrellas:
 *
 *   - any `rail-*` class token (`rail-follow`, `rail-bleed`, `rail-x-lg`,
 *     `rail-rows`, …), in a class attribute or a class builder call;
 *   - `railClass()`.
 *
 * A separate rule from `surface-parts/no-spacing-in-feature` on purpose: that
 * rule's debt entries cover whole files of hand-written content padding, and
 * a rail class written in one of them was hidden with it. This rule has its
 * own list: one debt entry per file that still writes a rail class, each
 * saying what its surface is missing. `surface-parts:debt-only-shrinks` keeps
 * the list from growing.
 *
 * No flaw: a host element's `className` is a string TSX cannot type, so what
 * feature code may not write there is linted rather than designed away.
 */
const RAIL = /^rail-./;

const RAIL_CALLS = new Set(["railClass"]);

export default function buildRule({
  collectTokens,
  baseClass,
  CLASS_ATTRS,
  CLASS_BUILDERS,
}: LintToolkit) {
  return createRule({
    name: "no-rail-in-feature",
    meta: {
      type: "problem",
      docs: {
        description:
          "Feature code writes no rail-* class and calls no railClass(): the rail is private to the shared primitives. A surface (primitives/css/surface-parts) owns its edge.",
      },
      schema: [],
      messages: {
        rail:
          "`{{what}}` is a rail class: the rail is private to the shared primitives (plugins/primitives, plugins/ui). " +
          "Feature code states a surface and the surface owns the edge: " +
          'a pane is `<PaneChrome layout="flow | page | fill" toolbar footer>`, ' +
          "the body of a popover, menu or floating card is a `Part.Panel`, a card is a `Part.Card`. " +
          "A block that must reach the surface's edge (a DataView, a table, media) goes in `Part.Full`; " +
          "a state in place of a pane's whole body goes in `Part.StandIn`; a line of text standing in for content is a `Part.State`; " +
          "a message on the pane's text edge is a `PaneMessage`; a strip under the pane header is `PaneChrome toolbar`. " +
          "Content placed in a surface lands on its text edge by doing nothing. " +
          "If no surface can say the shape, do not reach for the rail: say which shape is missing (the list is the debt entries of this rule, `./equin exempt list --rule rail/no-rail-in-feature`). " +
          "See plugins/primitives/plugins/css/plugins/surface-parts/CLAUDE.md.",
      },
    },
    defaultOptions: [],
    create(context) {
      function checkTokens(node: TSESTree.Node, tokens: Set<string>) {
        for (const token of tokens) {
          const c = baseClass(token);
          if (RAIL.test(c)) {
            context.report({ node, messageId: "rail", data: { what: c } });
          }
        }
      }

      return {
        JSXAttribute(node) {
          if (node.name.type !== "JSXIdentifier") return;
          if (!CLASS_ATTRS.test(node.name.name)) return;
          const tokens = new Set<string>();
          collectTokens(context.sourceCode, node.value, tokens);
          checkTokens(node, tokens);
        },
        CallExpression(node: TSESTree.CallExpression) {
          const called =
            node.callee.type === "Identifier"
              ? node.callee.name
              : node.callee.type === "MemberExpression" &&
                  node.callee.property.type === "Identifier"
                ? node.callee.property.name
                : null;
          if (called !== null && RAIL_CALLS.has(called)) {
            context.report({
              node,
              messageId: "rail",
              data: { what: `${called}()` },
            });
            return;
          }
          if (node.callee.type !== "Identifier") return;
          if (!CLASS_BUILDERS.has(node.callee.name)) return;
          // Inside a class attribute the attribute's own walk already read
          // this call's tokens.
          for (
            let p: TSESTree.Node | undefined = node.parent;
            p != null;
            p = p.parent
          ) {
            if (
              p.type === "JSXAttribute" &&
              p.name.type === "JSXIdentifier" &&
              CLASS_ATTRS.test(p.name.name)
            )
              return;
          }
          const tokens = new Set<string>();
          for (const arg of node.arguments)
            collectTokens(context.sourceCode, arg, tokens);
          checkTokens(node, tokens);
        },
      };
    },
  });
}
