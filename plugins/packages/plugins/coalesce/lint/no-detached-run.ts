import { lintRuleCreator } from "@plugins/framework/plugins/tooling/plugins/lint/core";
import type { TSESLint, TSESTree } from "@typescript-eslint/utils";

const createRule = lintRuleCreator(import.meta.url);

const COALESCER_FACTORIES = new Set([
  "createCoalescer",
  "createKeyedCoalescer",
]);
const DETACH = "runInRootContext";

type FunctionNode =
  | TSESTree.ArrowFunctionExpression
  | TSESTree.FunctionExpression
  | TSESTree.FunctionDeclaration;

function isFunction(n: TSESTree.Node | null | undefined): n is FunctionNode {
  return (
    n?.type === "ArrowFunctionExpression" ||
    n?.type === "FunctionExpression" ||
    n?.type === "FunctionDeclaration"
  );
}

/** What an identifier names in this file: an import (by its exported name), a local function, or nothing we follow. */
type Resolved =
  | { kind: "import"; name: string }
  | { kind: "function"; fn: FunctionNode }
  | null;

function resolve(
  sourceCode: TSESLint.SourceCode,
  id: TSESTree.Identifier,
): Resolved {
  for (
    let scope: TSESLint.Scope.Scope | null = sourceCode.getScope(id);
    scope !== null;
    scope = scope.upper
  ) {
    const variable = scope.set.get(id.name);
    if (variable === undefined) continue;
    const def = variable.defs[0];
    if (def === undefined) return null;
    if (def.type === "ImportBinding") {
      const spec = def.node;
      if (spec.type !== "ImportSpecifier") return null;
      return {
        kind: "import",
        name:
          spec.imported.type === "Identifier"
            ? spec.imported.name
            : spec.imported.value,
      };
    }
    if (def.type === "FunctionName" && isFunction(def.node))
      return { kind: "function", fn: def.node };
    if (
      def.type === "Variable" &&
      def.node.type === "VariableDeclarator" &&
      isFunction(def.node.init)
    )
      return { kind: "function", fn: def.node.init };
    return null;
  }
  return null;
}

/**
 * A coalescer's `run` must not detach itself into its own root entry: declare
 * `rootEntry` on the coalescer instead.
 *
 * Compensates for: a `run` callback can still reach `runInRootContext` by
 * hand, which the coalescer cannot see — its starter then awaits another
 * entry's work under no name, read as the starter's own time
 * (report-1796156946-i7m5mj). `rootEntry` is the one spelling that keeps the
 * wait named; this rule refuses the other. Follows the `run` callback into
 * the same file's functions it calls (mail's `background` / `detached`
 * helpers were where the detach lived); a helper imported from another file
 * is not followed.
 */
export default createRule({
  name: "no-detached-run",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow a coalescer's `run` detaching itself with `runInRootContext`: declare `rootEntry` on the coalescer, so every caller awaiting the run waits on it as a named join.",
    },
    schema: [],
    messages: {
      detached:
        'This coalescer\'s `run` detaches itself (`runInRootContext`{{via}}), so a caller whose `run()` starts it awaits another entry under no name — read as its own time. Declare `rootEntry: "<entry label>"` on the coalescer and drop the hand detach: the coalescer then starts each run as its own root `bg` entry and every awaiting caller waits on it as the `coalesce:<name>` join (packages/coalesce/CLAUDE.md).',
    },
  },
  defaultOptions: [],
  create(context) {
    const { sourceCode } = context;
    const keys = sourceCode.visitorKeys;

    /** The first `runInRootContext` call reached from `fn`, and the helper it was reached through. */
    function findDetach(
      fn: FunctionNode,
      seen: Set<FunctionNode>,
    ): { via: string | null } | null {
      if (seen.has(fn)) return null;
      seen.add(fn);
      let found: { via: string | null } | null = null;
      const visit = (node: TSESTree.Node): void => {
        if (found !== null) return;
        if (
          node.type === "CallExpression" &&
          node.callee.type === "Identifier"
        ) {
          const r = resolve(sourceCode, node.callee);
          if (r?.kind === "import" && r.name === DETACH) {
            found = { via: null };
            return;
          }
          if (r?.kind === "function") {
            const inner = findDetach(r.fn, seen);
            if (inner !== null) {
              found = { via: inner.via ?? node.callee.name };
              return;
            }
          }
        }
        for (const key of keys[node.type] ?? []) {
          const child = (node as unknown as Record<string, unknown>)[key];
          if (Array.isArray(child)) {
            for (const c of child)
              if (c !== null && typeof c === "object" && "type" in c)
                visit(c as TSESTree.Node);
          } else if (
            child !== null &&
            typeof child === "object" &&
            "type" in child
          ) {
            visit(child as TSESTree.Node);
          }
        }
      };
      visit(fn.body);
      return found;
    }

    return {
      CallExpression(node) {
        if (node.callee.type !== "Identifier") return;
        const r = resolve(sourceCode, node.callee);
        if (r?.kind !== "import" || !COALESCER_FACTORIES.has(r.name)) return;
        const opts = node.arguments[0];
        if (opts?.type !== "ObjectExpression") return;
        for (const p of opts.properties) {
          if (
            p.type !== "Property" ||
            p.computed ||
            p.key.type !== "Identifier" ||
            p.key.name !== "run"
          )
            continue;
          // `run: () => …` inline, or `run: someFn` naming a function here.
          let fn: FunctionNode | null = null;
          if (isFunction(p.value)) fn = p.value;
          else if (p.value.type === "Identifier") {
            const named = resolve(sourceCode, p.value);
            if (named?.kind === "function") fn = named.fn;
          }
          if (fn === null) continue;
          const hit = findDetach(fn, new Set());
          if (hit === null) continue;
          context.report({
            node: p,
            messageId: "detached",
            data: { via: hit.via === null ? "" : `, through \`${hit.via}\`` },
          });
        }
      },
    };
  },
});
