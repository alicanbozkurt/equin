import { lintRuleCreator } from "@plugins/framework/plugins/tooling/plugins/lint/core";
import {
  ASTUtils,
  type TSESLint,
  type TSESTree,
} from "@typescript-eslint/utils";

/**
 * no-rounded-width-in-measure
 *
 * A measure — the callback of `useResizeObserver` / `useResizeObserverSet`, or
 * the read of `afterLayout` — is where a fit decision is made: it reads widths
 * and sets the state (or returns the write) that picks a form, and the next
 * resize runs it again on what that form drew. `offsetWidth` / `clientWidth`
 * round each box to a whole pixel on its own, so a quantity built from two
 * boxes whose exact total never moves reads differently as the split between
 * them moves: the DataView toolbar's views pill read its room as 368 px drawn
 * as a strip and 369 px drawn as a chip (129.7 + 238.5), and flipped every pass
 * until after-layout's loop guard threw (report-1796430664-d5vkzl, 90× for one
 * visitor; report-1796387248-81y2tz, 17× on main). Inside a measure, read
 * `layoutWidthPx` / `clientWidthPx` / `inlineInsetPx` (dom/element-size):
 * fractional and untransformed, the same quantity whichever form is drawn.
 *
 * A `clientWidth` subtracted from or compared with the SAME box's
 * `scrollWidth` is allowed: `scrollWidth` is whole pixels with no fractional
 * twin, and that pair measures one box's overflow, not a sum of boxes.
 *
 * Every read reachable from the measure is judged: its own body, and the
 * body of every function of the same file it calls by name (a measure
 * declared as a local `const measure = () => …` and passed by name too).
 *
 * No flaw: the DOM hands every element's rounded widths to whoever holds the
 * element, and a measure holds its elements through refs — no primitive can
 * withhold `offsetWidth` from it, so the reads are named here instead.
 */

const ROUNDED = new Set(["offsetWidth", "clientWidth"]);

/** The measure argument of each measuring call, by callee name. */
const MEASURE_ARG: Readonly<Record<string, number>> = {
  useResizeObserver: 1,
  useResizeObserverSet: 0,
  afterLayout: 0,
};

/** Hooks whose first argument is the function they hand back. */
const WRAPPERS = new Set(["useCallback", "useEventCallback"]);

type Fn =
  | TSESTree.ArrowFunctionExpression
  | TSESTree.FunctionExpression
  | TSESTree.FunctionDeclaration;

export default lintRuleCreator(import.meta.url)({
  name: "no-rounded-width-in-measure",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow `offsetWidth` / `clientWidth` reads in a measure " +
        "(useResizeObserver / useResizeObserverSet callbacks, afterLayout " +
        "reads): they round each box on its own, so a fit decision built " +
        "from them can flip between its forms every pass.",
    },
    schema: [],
    messages: {
      rounded:
        "`.{{prop}}` in a measure (reached from this {{callee}}): it rounds " +
        "each box to a whole pixel on its own, so a fit decision summing or " +
        "comparing such reads can read its room 368 px in one form and 369 " +
        "px in the other and flip every pass (report-1796430664-d5vkzl). " +
        "Read `layoutWidthPx(el)` (border box) or `clientWidthPx(el)` " +
        "(padding box, less a scrollbar) from " +
        "@plugins/primitives/plugins/dom/plugins/element-size/web: " +
        "fractional, untransformed. No flaw: the DOM hands these reads to " +
        "any holder of the element; no primitive can withhold them.",
    },
  },
  defaultOptions: [],
  create(context) {
    const reported = new Set<TSESTree.Node>();
    const keys = context.sourceCode.visitorKeys;

    /** The same-file function an identifier names, if any. */
    // Names already followed: an alias cycle (`const a = b, b = a`) ends.
    const followed = new Set<TSESTree.Identifier>();
    const functionNamed = (id: TSESTree.Identifier): Fn | null => {
      if (followed.has(id)) return null;
      followed.add(id);
      const variable = ASTUtils.findVariable(
        context.sourceCode.getScope(id),
        id.name,
      );
      for (const def of variable?.defs ?? []) {
        if (def.type === "FunctionName") return def.node as Fn;
        if (def.type === "Variable" && def.node.init)
          return asFunction(def.node.init, functionNamed);
      }
      return null;
    };

    const scan = (fn: Fn, callee: string, seen: Set<Fn>): void => {
      if (seen.has(fn)) return;
      seen.add(fn);
      walk(fn.body, keys, (node) => {
        if (
          node.type === "MemberExpression" &&
          !node.computed &&
          node.property.type === "Identifier" &&
          ROUNDED.has(node.property.name) &&
          !isWriteTarget(node) &&
          !pairedWithScrollWidth(node, context.sourceCode)
        ) {
          if (reported.has(node)) return;
          reported.add(node);
          context.report({
            node: node.property,
            messageId: "rounded",
            data: { prop: node.property.name, callee },
          });
        } else if (
          node.type === "CallExpression" &&
          node.callee.type === "Identifier"
        ) {
          const called = functionNamed(node.callee);
          if (called) scan(called, callee, seen);
        }
      });
    };

    return {
      CallExpression(node) {
        if (node.callee.type !== "Identifier") return;
        const index = MEASURE_ARG[node.callee.name];
        if (index === undefined) return;
        const arg = node.arguments[index];
        if (!arg || arg.type === "SpreadElement") return;
        const fn = asFunction(arg, functionNamed);
        if (fn) scan(fn, node.callee.name, new Set());
      },
    };
  },
});

/** The function an argument or initializer is, through `useCallback(fn)` /
 *  `useEventCallback(fn)` and a local name. */
function asFunction(
  node: TSESTree.Node,
  functionNamed: (id: TSESTree.Identifier) => Fn | null,
): Fn | null {
  if (
    node.type === "ArrowFunctionExpression" ||
    node.type === "FunctionExpression"
  )
    return node;
  if (node.type === "Identifier") return functionNamed(node);
  if (
    node.type === "CallExpression" &&
    node.callee.type === "Identifier" &&
    WRAPPERS.has(node.callee.name) &&
    node.arguments[0] !== undefined &&
    node.arguments[0].type !== "SpreadElement"
  )
    return asFunction(node.arguments[0], functionNamed);
  return null;
}

/**
 * `el.scrollWidth - el.clientWidth` (or `>`): the overflow of ONE box,
 * against the only width `scrollWidth` is comparable to — `scrollWidth` has
 * no fractional twin, so its whole-pixel partner is the right read there.
 */
function pairedWithScrollWidth(
  node: TSESTree.MemberExpression,
  source: TSESLint.SourceCode,
): boolean {
  const parent = node.parent;
  if (parent.type !== "BinaryExpression") return false;
  const other = parent.left === node ? parent.right : parent.left;
  return (
    other.type === "MemberExpression" &&
    !other.computed &&
    other.property.type === "Identifier" &&
    other.property.name === "scrollWidth" &&
    source.getText(other.object) === source.getText(node.object)
  );
}

/** `el.offsetWidth = …` is not a read. */
function isWriteTarget(node: TSESTree.MemberExpression): boolean {
  const parent = node.parent;
  return parent.type === "AssignmentExpression" && parent.left === node;
}

function walk(
  root: TSESTree.Node,
  keys: TSESLint.SourceCode.VisitorKeys,
  visit: (node: TSESTree.Node) => void,
): void {
  visit(root);
  for (const key of keys[root.type] ?? []) {
    const child = (root as unknown as Record<string, unknown>)[key];
    if (Array.isArray(child)) {
      for (const c of child)
        if (c && typeof (c as TSESTree.Node).type === "string")
          walk(c as TSESTree.Node, keys, visit);
    } else if (child && typeof (child as TSESTree.Node).type === "string") {
      walk(child as TSESTree.Node, keys, visit);
    }
  }
}
