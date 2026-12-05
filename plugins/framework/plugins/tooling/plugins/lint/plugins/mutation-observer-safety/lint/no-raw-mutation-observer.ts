import { lintRuleCreator } from "@plugins/framework/plugins/tooling/plugins/lint/core";

const createRule = lintRuleCreator(import.meta.url);

/**
 * No flaw left to guard: this rule IS the API change. A raw MutationObserver
 * runs its callback per delivery (after every mutating script), so a subtree
 * watch that walks or reads style does it many times a frame
 * (report-1796472203-9ljo1f, report-1796472395-3arahh). `watchMutations` has
 * no per-delivery callback at all; the rule only routes app code to it.
 */
export default createRule({
  name: "no-raw-mutation-observer",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow `new MutationObserver` in app code — watch DOM changes " +
        "with watchMutations from the after-layout primitive.",
    },
    schema: [],
    messages: {
      rawMutationObserver:
        "`new MutationObserver` runs its callback after every script that " +
        "mutated, so its work is paid per delivery, often with style dirty. " +
        "Use watchMutations(target, init, onChange) from " +
        "@plugins/primitives/plugins/dom/plugins/after-layout/web: onChange " +
        "runs once per frame, after layout (reads free), with every change " +
        "since. A watch that must answer each delivery itself (and reads no " +
        "layout) is a sanctioned exemption in its plugin's exempt/index.ts.",
    },
  },
  defaultOptions: [],
  create(context) {
    return {
      NewExpression(node) {
        if (
          node.callee.type === "Identifier" &&
          node.callee.name === "MutationObserver"
        ) {
          context.report({ node, messageId: "rawMutationObserver" });
        }
      },
    };
  },
});
