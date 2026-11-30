/**
 * Tests for `no-raw-viewport-inset`: visualViewport reads and
 * env(safe-area-inset-*) strings are refused; the insets' own variables are not.
 */

import { createRuleTester } from "@plugins/framework/plugins/tooling/plugins/lint/core/testing";
import rule from "./no-raw-viewport-inset";

const ruleTester = createRuleTester();

ruleTester.run("no-raw-viewport-inset", rule, {
  valid: [
    `const cls = "pb-(--dock-bottom) bottom-(--inset-bottom)";`,
    `const style = { paddingTop: "var(--safe-top)" };`,
    `const o = { visualViewport: 1 };`,
    `type T = { visualViewport: number };`,
  ],
  invalid: [
    {
      code: `const h = window.visualViewport?.height;`,
      errors: [{ messageId: "visualViewport" }],
    },
    {
      code: `visualViewport.addEventListener("resize", f);`,
      errors: [{ messageId: "visualViewport" }],
    },
    {
      code: `const { visualViewport } = window;`,
      errors: [{ messageId: "visualViewport" }],
    },
    {
      code: `const cls = "pb-[env(safe-area-inset-bottom)]";`,
      errors: [{ messageId: "safeArea" }],
    },
    {
      code: "const s = `max(8px, env(safe-area-inset-top))`;",
      errors: [{ messageId: "safeArea" }],
    },
  ],
});
