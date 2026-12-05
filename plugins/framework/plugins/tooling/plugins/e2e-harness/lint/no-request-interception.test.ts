/**
 * Tests for the `no-request-interception` lint rule. Run with `./equin test`.
 *
 * The rule bans Playwright request interception in e2e scripts only — any
 * receiver, member call only (a bare `route()` helper is not Playwright's).
 */

import rule from "./no-request-interception";
import { createRuleTester } from "@plugins/framework/plugins/tooling/plugins/lint/core/testing";

const ruleTester = createRuleTester();

const E2E = `${process.cwd()}/plugins/demo/e2e/flow.ts`;
const E2E_INTERNAL = `${process.cwd()}/plugins/demo/e2e/internal/serve.ts`;
const SERVER = `${process.cwd()}/plugins/demo/server/internal/render.ts`;

ruleTester.run(
  "no-request-interception",
  rule as unknown as Parameters<typeof ruleTester.run>[1],
  {
    valid: [
      { code: `await page.goto(url);`, filename: E2E },
      // A bare function named route is not Playwright's.
      { code: `route(pan, { dry: 1 });`, filename: E2E },
      { code: `const r = page.routes;`, filename: E2E },
      // Outside e2e scripts (a server-side renderer of another page).
      { code: `await page.route("**/*", (r) => r.abort());`, filename: SERVER },
    ],
    invalid: [
      {
        code: `await page.route("**/api/x", (r) => r.fulfill({ status: 500 }));`,
        filename: E2E,
        errors: [{ messageId: "intercept", data: { method: "route" } }],
      },
      {
        code: `await context.route((u) => true, (r) => r.abort());`,
        filename: E2E_INTERNAL,
        errors: [{ messageId: "intercept", data: { method: "route" } }],
      },
      {
        code: `await page.routeWebSocket("**/ws", () => {});`,
        filename: E2E,
        errors: [
          { messageId: "intercept", data: { method: "routeWebSocket" } },
        ],
      },
      {
        code: `await h.page.routeFromHAR("x.har");`,
        filename: E2E,
        errors: [{ messageId: "intercept", data: { method: "routeFromHAR" } }],
      },
      {
        code: `await page["route"]("**/*", (r) => r.abort());`,
        filename: E2E,
        errors: [{ messageId: "intercept", data: { method: "route" } }],
      },
    ],
  },
);
