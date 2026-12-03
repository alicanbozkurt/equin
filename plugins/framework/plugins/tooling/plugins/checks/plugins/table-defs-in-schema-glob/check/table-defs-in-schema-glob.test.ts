/**
 * Unit tests for the per-file half of `table-defs-in-schema-glob`: when a
 * table-building call runs (module evaluation → a definition; inside a
 * top-level function or const → that binding is a factory), the
 * imperative-handle exemption, the namespace objects holding a factory, and
 * which files are in scope. The cross-file fixpoint is proved against the
 * real repo by the check itself.
 */

import { test, expect } from "bun:test";
import ts from "typescript";
import {
  classifyTableCall,
  isOutsideSchemaGlob,
  membersReadAt,
  namespaceHolding,
} from "./scan";

function parsed(src: string) {
  const sf = ts.createSourceFile("x.ts", src, ts.ScriptTarget.Latest, true);
  return { rel: "x.ts", sf };
}

/** Every call of `callee` (an identifier, or the member of `ns.callee`) in `src`, classified. */
function classify(
  src: string,
  callee: string,
  isPgTable = callee === "pgTable",
) {
  const file = parsed(src);
  const out: ReturnType<typeof classifyTableCall>[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isCallExpression(n)) {
      const e = n.expression;
      const name = ts.isIdentifier(e)
        ? e.text
        : ts.isPropertyAccessExpression(e)
          ? e.name.text
          : null;
      if (name === callee)
        out.push(classifyTableCall(ts, file, n, isPgTable, imperative));
    }
    ts.forEachChild(n, visit);
  };
  visit(file.sf);
  return out.map((c) => (c.kind === "unreadable" ? { kind: c.kind } : c));
}

const imperative = new Set(["TASK_LATEST_CONVERSATION_TABLE"]);

test("a call at module level is a definition, wrapped or generic", () => {
  expect(
    classify(
      [
        'export const a = pgTable("a", {});',
        'export const { table } = defineTriggerEvent<P>({ name: "x" });',
        'export const b = deriveUpdatedAt(pgTable("b", {}), {});',
      ].join("\n"),
      "pgTable",
    ),
  ).toEqual([{ kind: "definition" }, { kind: "definition" }]);
  expect(
    classify(
      'export const { table } = defineTriggerEvent<P>({ name: "x" });',
      "defineTriggerEvent",
    ),
  ).toEqual([{ kind: "definition" }]);
});

test("a call inside a top-level function or const makes it a factory", () => {
  expect(
    classify(
      [
        "export function defineThing(n: string) { return pgTable(n, {}); }",
        "export const defineOther = <T>(n: string) => ({ table: pgTable(n, {}) });",
        "const helper = function () { return () => pgTable(name, {}); };",
      ].join("\n"),
      "pgTable",
    ),
  ).toEqual([
    { kind: "factory", name: "defineThing" },
    { kind: "factory", name: "defineOther" },
    { kind: "factory", name: "helper" },
  ]);
});

test("a call inside a function that is no top-level binding cannot be followed", () => {
  expect(classify("register(() => pgTable(name, {}));", "pgTable")).toEqual([
    { kind: "unreadable" },
  ]);
  expect(
    classify("export default () => pgTable(name, {});", "pgTable"),
  ).toEqual([{ kind: "unreadable" }]);
});

test("a pgTable read handle on an imperative name constant is exempt, anywhere", () => {
  expect(
    classify(
      [
        "export const _t = pgTable(",
        "  // the rollup",
        "  TASK_LATEST_CONVERSATION_TABLE,",
        "  {},",
        ");",
      ].join("\n"),
      "pgTable",
    ),
  ).toEqual([{ kind: "imperative-handle" }]);
});

test("a non-imperative identifier, a string, or an expression is not exempt", () => {
  expect(
    classify(
      [
        "export const a = pgTable(SOME_OTHER_TABLE, {});",
        'export const b = pgTable("tasks", {});',
        "export const c = pgTable(prefix + TASK_LATEST_CONVERSATION_TABLE, {});",
      ].join("\n"),
      "pgTable",
    ),
  ).toEqual([
    { kind: "definition" },
    { kind: "definition" },
    { kind: "definition" },
  ]);
});

test("a factory's imperative-looking first argument is not pgTable's exemption", () => {
  expect(
    classify(
      "export const x = defineThing(TASK_LATEST_CONVERSATION_TABLE, {});",
      "defineThing",
    ),
  ).toEqual([{ kind: "definition" }]);
});

test("a namespace object holding a factory is found, shorthand, keyed or both", () => {
  const file = parsed(
    [
      "export const Attachments = {",
      "  defineLink,",
      "  Link: defineServerContribution(),",
      "};",
      "export const Other = { make: defineThing } satisfies Api;",
      "export const Both = { defineThing, alias: defineThing };",
    ].join("\n"),
  );
  expect(namespaceHolding(ts, file, 2, "defineLink")).toEqual([
    { name: "Attachments", member: "defineLink" },
  ]);
  expect(namespaceHolding(ts, file, 5, "defineThing")).toEqual([
    { name: "Other", member: "make" },
  ]);
  expect(namespaceHolding(ts, file, 6, "defineThing")).toEqual([
    { name: "Both", member: "defineThing" },
    { name: "Both", member: "alias" },
  ]);
  expect(namespaceHolding(ts, file, 3, "defineLink")).toEqual([]);
});

test("the members a namespace is read for on a line, or null when it is also used whole", () => {
  const file = parsed(
    [
      "const c = Attachments.Link.getContributions();",
      "Attachments.defineLink(x);",
      "use(Attachments, Attachments.Link);",
    ].join("\n"),
  );
  expect(membersReadAt(ts, file, 1, "Attachments")).toEqual(["Link"]);
  expect(membersReadAt(ts, file, 2, "Attachments")).toEqual(["defineLink"]);
  expect(membersReadAt(ts, file, 3, "Attachments")).toBeNull();
  expect(membersReadAt(ts, file, 1, "Other")).toEqual([]);
});

test("a function invoked where it is written runs at module evaluation", () => {
  expect(
    classify('export const t = (() => pgTable("x", {}))();', "pgTable"),
  ).toEqual([{ kind: "definition" }]);
});

// Sample paths use the real `wish` plugin so `plugin-refs-resolve` stays happy.
const globFiles = new Set(["plugins/wish/server/internal/tables.ts"]);

test("only non-glob, non-test server files are outside the schema glob", () => {
  expect(
    isOutsideSchemaGlob("plugins/wish/server/internal/tables.ts", globFiles),
  ).toBe(false);
  expect(
    isOutsideSchemaGlob("plugins/wish/server/internal/helpers.ts", globFiles),
  ).toBe(true);
  expect(
    isOutsideSchemaGlob(
      "plugins/wish/server/internal/helpers.test.ts",
      globFiles,
    ),
  ).toBe(false);
  expect(
    isOutsideSchemaGlob("plugins/wish/server/__tests__/helpers.ts", globFiles),
  ).toBe(false);
  expect(
    isOutsideSchemaGlob("plugins/wish/web/internal/tables.ts", globFiles),
  ).toBe(false);
});
