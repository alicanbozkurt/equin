/**
 * Tests for `no-raw-input-query`: pointer / hover and viewport-size media
 * features are refused in any string or template; other media features
 * (reduced motion, colour scheme) and container queries are left alone.
 */

import { createRuleTester } from "@plugins/framework/plugins/tooling/plugins/lint/core/testing";
import rule from "./no-raw-input-query";

// A template's placeholder, spelled so this file holds no `${` in a string.
const P = "$" + "{String(px)}";

const ruleTester = createRuleTester();

ruleTester.run("no-raw-input-query", rule, {
  valid: [
    `matchMedia("(prefers-reduced-motion: reduce)").matches;`,
    `useMediaQuery("(prefers-color-scheme: dark)", false);`,
    `useMediaQuery(PHONE_QUERY, false);`,
    `const label = "max-width: 20rem";`,
    `const q = "@container pane (width < 30rem)";`,
    `const w = width < 3 ? "a" : "b";`,
    `const cls = "hover:bg-accent touch:opacity-100";`,
  ],
  invalid: [
    {
      code: `const q = "(hover: none) and (pointer: coarse)";`,
      errors: [{ messageId: "input" }],
    },
    {
      code: `window.matchMedia("(any-pointer: fine)");`,
      errors: [{ messageId: "input" }],
    },
    {
      code: "const cls = `[@media(hover:none)]:opacity-100`;",
      errors: [{ messageId: "input" }],
    },
    {
      code: `matchMedia("(max-width: 760px)");`,
      errors: [{ messageId: "size" }],
    },
    {
      code: "const q = `(min-width: " + P + "px)`; matchMedia(q);",
      errors: [{ messageId: "size" }],
    },
    {
      code: `window.matchMedia("(width < 768px)");`,
      errors: [{ messageId: "size" }],
    },
  ],
});
