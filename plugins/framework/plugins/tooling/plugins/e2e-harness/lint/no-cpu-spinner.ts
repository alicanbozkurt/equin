import { lintRuleCreator } from "@plugins/framework/plugins/tooling/plugins/lint/core";
import type { TSESTree } from "@typescript-eslint/utils";

const createRule = lintRuleCreator(import.meta.url);

/**
 * A busy loop written as code in a string: the body of a spinner a script
 * hands to `bun -e` / `node -e` / a page — a `for`, `while (true)` or
 * `while (Date.now() < end)` loop with an empty body, inside a string or a
 * template's text. A loop that does work (a generated reader's
 * `for (;;) { … await reader.read() … }`, a page-side deadline poll that
 * awaits) is not one.
 */
export const BUSY_LOOP =
  /\b(?:for\s*\([^;)]*;[^;)]*;[^)]*\)|while\s*\(\s*(?:true|1|!0|(?:Date|performance)\.now\(\)\s*<[^)]*)\s*\))\s*(?:\{\s*\}|;)/;

/**
 * no-cpu-spinner — a CPU load is `startCpuLoad` (e2e-harness `e2e/cpu-load.ts`).
 *
 * No flaw: a script can hand any code string to a process it spawns, so no
 * API can stop one from being a hand-rolled spinner; this guard makes the one
 * primitive (background-demoted, tied to its parent, capped and bounded) the
 * only place one is written. Incident: 54 normal-priority spinners from an e2e
 * script outlived it and panicked the Mac on 2026-12-01 (task-1796088989-xgkipw).
 * It matches the spellings a spinner takes, not every one possible.
 */
export default createRule({
  name: "no-cpu-spinner",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow hand-written CPU spinners (a busy loop in a code string) — use startCpuLoad.",
    },
    schema: [],
    messages: {
      spinner:
        "A busy loop in a code string is a hand-rolled CPU spinner. Load the host's CPUs with " +
        "`startCpuLoad({ spinners, maxMs })` from " +
        "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e: it is always " +
        "background-demoted, dies with its parent and is capped and bounded. 54 " +
        "normal-priority spinners that outlived their script panicked the Mac on 2026-12-01. " +
        "A spinner that is not a host load (one page's main thread frozen on purpose) takes " +
        "a `sanctioned` exemption saying so.",
    },
  },
  defaultOptions: [],
  create(context) {
    const check = (node: TSESTree.Node, text: string) => {
      if (BUSY_LOOP.test(text)) context.report({ node, messageId: "spinner" });
    };
    return {
      Literal(node) {
        if (typeof node.value === "string") check(node, node.value);
      },
      TemplateLiteral(node) {
        check(
          node,
          node.quasis.map((q) => q.value.cooked ?? q.value.raw).join(" "),
        );
      },
    };
  },
});
