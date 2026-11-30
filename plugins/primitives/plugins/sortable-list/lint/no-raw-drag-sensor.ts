import { lintRuleCreator } from "@plugins/framework/plugins/tooling/plugins/lint/core";
import type { TSESTree } from "@typescript-eslint/utils";

const createRule = lintRuleCreator(import.meta.url);

/** dnd-kit's sensor constructors and the hooks that build a sensor set. */
const SENSORS = new Set([
  "PointerSensor",
  "MouseSensor",
  "TouchSensor",
  "KeyboardSensor",
  "useSensor",
  "useSensors",
]);

/**
 * Compensates for: dnd-kit's API lets any context build its own sensors with
 * its own activation constraint, so each drag primitive used to declare its
 * own `{ distance: 4 }` and none answered a finger (task-1796053848-mfpdpq).
 * The drag primitives that may import dnd-kit (rank-reorder, tree, the page
 * editor) take `useDragSensors()` from sortable-list instead, so mouse, pen,
 * touch and keyboard activation are written once.
 */
export default createRule({
  name: "no-raw-drag-sensor",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow building dnd-kit sensors outside primitives/sortable-list — mount useDragSensors().",
    },
    schema: [],
    messages: {
      rawSensor:
        "`{{name}}` builds a drag sensor of its own. Mount `useDragSensors()` from " +
        "@plugins/primitives/plugins/sortable-list/web: it is the one sensor set, so a mouse " +
        "drags after 4px and a finger after a short hold (scrolling still scrolls) everywhere.",
    },
  },
  defaultOptions: [],
  create(context) {
    return {
      ImportDeclaration(node: TSESTree.ImportDeclaration) {
        if (node.source.value !== "@dnd-kit/core") return;
        for (const spec of node.specifiers) {
          // A namespace import reaches every sensor under one name.
          if (spec.type === "ImportNamespaceSpecifier") {
            context.report({
              node: spec,
              messageId: "rawSensor",
              data: { name: `* as ${spec.local.name}` },
            });
            continue;
          }
          if (spec.type !== "ImportSpecifier") continue;
          const name =
            spec.imported.type === "Identifier"
              ? spec.imported.name
              : spec.imported.value;
          if (SENSORS.has(name))
            context.report({
              node: spec,
              messageId: "rawSensor",
              data: { name },
            });
        }
      },
    };
  },
});
