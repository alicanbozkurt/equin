import type TS from "typescript";
import { isTestCodePath } from "@plugins/framework/plugins/plugin-id/core";
import {
  unreadableAt,
  type ParsedFile,
  type Unreadable,
} from "@plugins/framework/plugins/tooling/plugins/checks/plugins/source-analysis/core";

// The per-file half of `table-defs-in-schema-glob`: given one call that builds
// a table (a `pgTable(…)`, or a call of a function found to build one), say
// WHEN it runs. A call at module evaluation defines a table — it must be in a
// schema-glob file. A call inside a function runs when that function is
// called, so the function is itself a table factory, and its own calls are
// classified the same way. Pure: the cross-file fixpoint is in `index.ts`.

/** Where drizzle's table builder comes from — the one seed of the factory set. */
export const PG_CORE = "drizzle-orm/pg-core";

/** The use key of drizzle's `pgTable` (a factory's key is its `path#name`, never this). */
export const PG_TABLE = "pgTable";

/**
 * Drizzle's builders of a migrated schema object: a table, and the enums and
 * sequences drizzle-kit migrates beside them (equally lost outside the glob).
 */
export const DRIZZLE_BUILDERS: readonly string[] = [
  PG_TABLE,
  "pgEnum",
  "pgSequence",
];

/** What one table-building call is. */
export type TableCall =
  /** Runs at module evaluation: a concrete table definition. */
  | { kind: "definition" }
  /** A `pgTable(<CONST>, …)` read handle on an imperatively created table — never migrated. */
  | { kind: "imperative-handle" }
  /** Runs when the top-level `name` of the file is called: `name` builds tables. */
  | { kind: "factory"; name: string }
  | { kind: "unreadable"; unreadable: Unreadable };

/**
 * When `call` runs. `isPgTable` marks drizzle's own `pgTable` (whose first
 * argument may name an imperative table constant); every other call is a
 * factory's, which always builds a migrated table.
 */
export function classifyTableCall(
  ts: typeof TS,
  file: ParsedFile,
  call: TS.CallExpression,
  isPgTable: boolean,
  imperativeNameConsts: ReadonlySet<string>,
): TableCall {
  if (isPgTable) {
    const first = call.arguments[0];
    if (
      first !== undefined &&
      ts.isIdentifier(first) &&
      imperativeNameConsts.has(first.text)
    )
      return { kind: "imperative-handle" };
  }
  let inFunction = false;
  let node: TS.Node = call;
  while (!ts.isSourceFile(node.parent)) {
    node = node.parent;
    if (ts.isFunctionLike(node) && !isInvokedInPlace(ts, node))
      inFunction = true;
  }
  if (!inFunction) return { kind: "definition" };
  const stmt = node;
  if (ts.isFunctionDeclaration(stmt) && stmt.name !== undefined)
    return { kind: "factory", name: stmt.name.text };
  if (ts.isVariableStatement(stmt)) {
    const decl = stmt.declarationList.declarations.find(
      (d) => d.pos <= call.pos && call.end <= d.end,
    );
    if (decl !== undefined && ts.isIdentifier(decl.name))
      return { kind: "factory", name: decl.name.text };
  }
  return {
    kind: "unreadable",
    unreadable: unreadableAt(
      file,
      call,
      "a table is built inside a function that is not a top-level named function or `const` of its file, so who calls it — and whether the table it builds reaches the schema glob — cannot be followed. Build it in a top-level `function` / `const` (a factory), or at module level in a schema file.",
    ),
  };
}

/**
 * Whether a table DEFINED at module evaluation in `path` is out of the schema
 * glob: server code that drizzle-kit does not read. Tests build throwaway
 * tables at will; a non-server runtime never reaches the migrations.
 */
export function isOutsideSchemaGlob(
  path: string,
  globFiles: ReadonlySet<string>,
): boolean {
  if (!/\/server\//.test(path)) return false;
  if (isTestCodePath(path.split("/"))) return false;
  return !globFiles.has(path);
}

/** Whether `path` can hold a table factory worth following (test code never feeds a migration). */
export function canHoldFactory(path: string): boolean {
  return !isTestCodePath(path.split("/"));
}

/**
 * The namespace objects a factory reference at `line` is held in: a top-level
 * `const X = { factory }` / `{ key: factory }` (through `as` / `satisfies` /
 * parentheses), so `X.key(…)` calls the factory — `Attachments.defineLink`.
 * Every property on the line holding it is returned (`{ f, alias: f }`).
 * Empty when the reference at `line` is anything else (the caller reports it
 * unreadable).
 */
export function namespaceHolding(
  ts: typeof TS,
  file: ParsedFile,
  line: number,
  spelled: string,
): { name: string; member: string }[] {
  const out: { name: string; member: string }[] = [];
  const lineOf = (pos: number) =>
    file.sf.getLineAndCharacterOfPosition(pos).line + 1;
  for (const stmt of file.sf.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    if (!(stmt.declarationList.flags & ts.NodeFlags.Const)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || decl.initializer === undefined)
        continue;
      let init: TS.Expression = decl.initializer;
      while (
        ts.isParenthesizedExpression(init) ||
        ts.isAsExpression(init) ||
        ts.isSatisfiesExpression(init)
      )
        init = init.expression;
      if (!ts.isObjectLiteralExpression(init)) continue;
      for (const prop of init.properties) {
        if (lineOf(prop.getStart(file.sf)) > line || line > lineOf(prop.end))
          continue;
        if (
          ts.isShorthandPropertyAssignment(prop) &&
          prop.name.text === spelled
        )
          out.push({ name: decl.name.text, member: prop.name.text });
        else if (
          ts.isPropertyAssignment(prop) &&
          ts.isIdentifier(prop.initializer) &&
          prop.initializer.text === spelled &&
          (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name))
        )
          out.push({ name: decl.name.text, member: prop.name.text });
      }
    }
  }
  return out;
}

/**
 * The member names `spelled.<member>` reads at `line`, or `null` when
 * `spelled` is also read there any other way (passed or stored whole) — so a
 * namespace object read only for its other members
 * (`Attachments.Link.getContributions()`) is told from one used as a value.
 */
export function membersReadAt(
  ts: typeof TS,
  file: ParsedFile,
  line: number,
  spelled: string,
): string[] | null {
  const out: string[] = [];
  let whole = false;
  const visit = (n: TS.Node): void => {
    if (
      ts.isIdentifier(n) &&
      n.text === spelled &&
      file.sf.getLineAndCharacterOfPosition(n.getStart(file.sf)).line + 1 ===
        line
    ) {
      const p = n.parent;
      if (ts.isPropertyAccessExpression(p) && p.expression === n)
        out.push(p.name.text);
      else if (!(ts.isPropertyAccessExpression(p) && p.name === n))
        whole = true;
    }
    ts.forEachChild(n, visit);
  };
  visit(file.sf);
  return whole ? null : out;
}

/** `(() => …)()` / `(function () { … })()`: a function run where it is written. */
function isInvokedInPlace(ts: typeof TS, fn: TS.Node): boolean {
  let n: TS.Node = fn;
  while (ts.isParenthesizedExpression(n.parent)) n = n.parent;
  return ts.isCallExpression(n.parent) && n.parent.expression === n;
}
