import { lintRuleCreator } from "@plugins/framework/plugins/tooling/plugins/lint/core";

const createRule = lintRuleCreator(import.meta.url);

/**
 * no-part-pane-in-feature
 *
 * A pane on the surface parts is `<PaneChrome layout>`: `PaneChrome` renders
 * the `Part.Pane` (the pane's one scroller) itself. A `<Part.Pane>` written by
 * hand in a pane's body is a second scroller inside the pane's own, kept under
 * another name, and under a `flow` pane it is inset twice.
 *
 * No flaw: `Part.Pane` has to stay an export, because a stage with no pane (an
 * exhibit) renders one directly and so does `PaneChrome`, from another plugin.
 * Those two declare a `sanctioned` exemption; nothing else may.
 *
 * Detection: a JSX element named `Part.Pane`. Matched by name, not by
 * resolving the import: `Part` is the surface parts' one export.
 */
export default createRule({
  name: "no-part-pane-in-feature",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow a hand-written `<Part.Pane>`: a pane on the surface parts is `<PaneChrome layout>`.",
    },
    schema: [],
    messages: {
      partPane:
        '`<Part.Pane>` is rendered by `PaneChrome`: write `<PaneChrome pane={…} layout="flow | reading | wide | fill" toolbar footer>` ' +
        "and put the body's content in it (a state in place of the whole body goes in a `<Part.StandIn>`). " +
        "A hand-written one is a second scroller inside the pane's own. " +
        "See plugins/primitives/plugins/css/plugins/surface-parts/CLAUDE.md.",
    },
  },
  defaultOptions: [],
  create(context) {
    return {
      JSXOpeningElement(node) {
        const name = node.name;
        if (
          name.type === "JSXMemberExpression" &&
          name.object.type === "JSXIdentifier" &&
          name.object.name === "Part" &&
          name.property.name === "Pane"
        )
          context.report({ node: name, messageId: "partPane" });
      },
    };
  },
});
