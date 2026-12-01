/**
 * Tests for the `no-cpu-spinner` lint rule. Run with `./equin test`.
 */
import rule from "./no-cpu-spinner";
import { createRuleTester } from "@plugins/framework/plugins/tooling/plugins/lint/core/testing";

const ruleTester = createRuleTester();
const E2E = `${process.cwd()}/plugins/demo/e2e/flow.ts`;

ruleTester.run(
  "no-cpu-spinner",
  rule as unknown as Parameters<typeof ruleTester.run>[1],
  {
    valid: [
      { code: `startCpuLoad({ spinners: 2, maxMs: 60_000 });`, filename: E2E },
      // Real loops in code are not strings.
      { code: `for (;;) { if (await done()) break; }`, filename: E2E },
      { code: `const s = "for each entry; while waiting";`, filename: E2E },
      { code: `const s = "for (const x of xs) {}";`, filename: E2E },
      // startCpuLoad's own spinner: it looks at its parent and deadline.
      {
        code: `const s = "for (let i = 1; ; i++) { if (check(i)) process.exit(0); }";`,
        filename: E2E,
      },
      // A page-side deadline poll that awaits.
      {
        code: "const s = `while (Date.now() < until) { await new Promise((ok) => setTimeout(ok, 100)); }`;",
        filename: E2E,
      },
      // A generated loop that does work.
      {
        code: `const s = "for (;;) { const r = await read(); if (r.done) break; }";`,
        filename: E2E,
      },
    ],
    invalid: [
      {
        code: `Bun.spawn([process.execPath, "-e", "for(;;){}"]);`,
        filename: E2E,
        errors: [{ messageId: "spinner" }],
      },
      {
        code: `const SPIN = \`const end = Date.now() + \${ms}; while (Date.now() < end) {}\`;`,
        filename: E2E,
        errors: [{ messageId: "spinner" }],
      },
      {
        code: `spawn("node", ["-e", "while (true) {}"]);`,
        filename: E2E,
        errors: [{ messageId: "spinner" }],
      },
      {
        code: `const s = "for (let i = 0; ; i++) {}";`,
        filename: E2E,
        errors: [{ messageId: "spinner" }],
      },
    ],
  },
);
