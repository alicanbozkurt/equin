import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { transformSync, type PluginObj } from "@babel/core";
import reactCompiler from "babel-plugin-react-compiler";
import { REPO_ROOT } from "@plugins/infra/plugins/paths/plugins/repo-root/core";

// The build's compiler options must never move code out of the scope it was
// written in. Function outlining did: a hook defined inside a factory is
// compiled on its own, and a callback in it naming a factory local was hoisted
// to module scope, where that local is undefined ("slot is not defined" in
// data-view's defineItemActions, task-1796178253-dkubsc). vitest runs without
// the compiler, so only a browser load showed it.

const FACTORY_HOOK = `
import { useMemo } from "react";
declare function draw(...args: unknown[]): unknown;
export function defineThing(name: string) {
  const slot = { name };
  const useItems = (items: unknown[]) =>
    useMemo(() => items.map((item) => ({ draw: (p: unknown) => draw(slot, item, p) })), [items]);
  return { useItems };
}
`;

/** Names the compiler's own output reads from the global scope. */
const COMPILER_GLOBALS = new Set(["Symbol", "undefined"]);

function unboundNames(code: string): Set<string> {
  let names = new Set<string>();
  const collect = (): PluginObj => ({
    visitor: {
      Program(path) {
        path.scope.crawl();
        names = new Set(
          Object.keys((path.scope as unknown as { globals: object }).globals),
        );
      },
    },
  });
  transformSync(code, {
    babelrc: false,
    configFile: false,
    filename: "x.tsx",
    code: false,
    parserOpts: { sourceType: "module", plugins: ["jsx", "typescript"] },
    plugins: [collect],
  });
  return names;
}

function compile(src: string, options: Record<string, unknown>): string {
  const out = transformSync(src, {
    babelrc: false,
    configFile: false,
    filename: "x.tsx",
    parserOpts: { sourceType: "module", plugins: ["jsx", "typescript"] },
    plugins: [[reactCompiler, { ...options, panicThreshold: "all" }]],
  });
  return out!.code!;
}

/** Names the compiled code leaves unbound that the source had bound. */
function escapedNames(src: string, options: Record<string, unknown>): string[] {
  const before = unboundNames(src);
  return [...unboundNames(compile(src, options))].filter(
    (n) => !before.has(n) && !COMPILER_GLOBALS.has(n),
  );
}

async function buildOptions(): Promise<Record<string, unknown>> {
  const mod = (await import(
    join(
      REPO_ROOT,
      "plugins/framework/plugins/tooling/plugins/react-compiler/vite/index.ts",
    )
  )) as {
    default: (o: { repoRoot: string }) => {
      plugin: readonly [string, Record<string, unknown>];
    };
  };
  return mod.default({ repoRoot: REPO_ROOT }).plugin[1];
}

describe("react-compiler options keep code in its scope", () => {
  test("a hook defined in a factory keeps its callbacks inside the factory", async () => {
    const options = await buildOptions();
    const out = compile(FACTORY_HOOK, options);
    // The hook was compiled: the test exercises the compiler, not a skip.
    expect(out).toContain("react/compiler-runtime");
    expect(escapedNames(FACTORY_HOOK, options)).toEqual([]);
  });

  test("the probe sees the miscompile when outlining is on", async () => {
    const options = await buildOptions();
    expect(
      escapedNames(FACTORY_HOOK, {
        ...options,
        environment: {
          ...(options.environment as object),
          enableFunctionOutlining: true,
        },
      }),
    ).toEqual(["slot"]);
  });
});
