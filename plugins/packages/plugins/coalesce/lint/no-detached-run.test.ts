/**
 * Tests for `coalesce/no-detached-run`: a coalescer's `run` reaching
 * `runInRootContext` — inline, or through a same-file helper — is reported;
 * `rootEntry`, a nested `runTracked` and other code are left alone.
 */

import rule from "./no-detached-run";
import { createRuleTester } from "@plugins/framework/plugins/tooling/plugins/lint/core/testing";

const ruleTester = createRuleTester();

const FILE = "/repo/plugins/foo/server/internal/a.ts";
const IMPORTS = `
import { createCoalescer, createKeyedCoalescer } from "@plugins/packages/plugins/coalesce/core";
import { runInRootContext, runTracked } from "@plugins/infra/plugins/runtime-profiler/core";
`;

ruleTester.run("no-detached-run", rule, {
  valid: [
    {
      code: `${IMPORTS}
const c = createCoalescer({ name: "a", rootEntry: "a", run: () => work() });`,
      filename: FILE,
    },
    // A nested entry is a child op of its caller: no detach.
    {
      code: `${IMPORTS}
const c = createCoalescer({ name: "a", run: () => runTracked("a", work) });`,
      filename: FILE,
    },
    // runInRootContext outside any coalescer's run.
    {
      code: `${IMPORTS}
const c = createCoalescer({ name: "a", run: () => work() });
function timer() { return runInRootContext(() => setTimeout(f, 1)); }`,
      filename: FILE,
    },
    // A local function of the same name is not the profiler's.
    {
      code: `import { createCoalescer } from "@plugins/packages/plugins/coalesce/core";
function runInRootContext(f) { return f(); }
const c = createCoalescer({ name: "a", run: () => runInRootContext(work) });`,
      filename: FILE,
    },
  ],
  invalid: [
    {
      code: `${IMPORTS}
const c = createCoalescer({
  name: "a",
  run: (events) => runInRootContext(() => runTracked("a", () => f(events))),
});`,
      filename: FILE,
      errors: [{ messageId: "detached" }],
    },
    // Through same-file helpers (mail's `background` → `detached`).
    {
      code: `${IMPORTS}
function detached(what, run) {
  return runInRootContext(() => runTracked(what, run));
}
const background = (what, run) => async () => { await detached(what, run); };
const c = createKeyedCoalescer({
  name: "a",
  run: (id) => background("x", () => f(id))(),
});`,
      filename: FILE,
      errors: [{ messageId: "detached" }],
    },
    // `run` naming a function of this file.
    {
      code: `${IMPORTS}
const react = (events) => runInRootContext(() => f(events));
const c = createCoalescer({ name: "a", run: react });`,
      filename: FILE,
      errors: [{ messageId: "detached" }],
    },
    // Aliased import.
    {
      code: `import { createCoalescer as cc } from "@plugins/packages/plugins/coalesce/core";
import { runInRootContext as inRoot } from "@plugins/infra/plugins/runtime-profiler/core";
const c = cc({ name: "a", async run() { await inRoot(work); } });`,
      filename: FILE,
      errors: [{ messageId: "detached" }],
    },
  ],
});
