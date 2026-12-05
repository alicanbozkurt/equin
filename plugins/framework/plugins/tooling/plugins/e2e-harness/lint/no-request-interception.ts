import { lintRuleCreator } from "@plugins/framework/plugins/tooling/plugins/lint/core";
import { relative } from "node:path";
import { isE2eScriptPath } from "../core";

const createRule = lintRuleCreator(import.meta.url);

/** Playwright's request-interception methods (Page and BrowserContext alike). */
const INTERCEPTORS = new Set(["route", "routeWebSocket", "routeFromHAR"]);

/**
 * Bans request interception (`.route(`, `.routeWebSocket(`, `.routeFromHAR(`
 * on any receiver) in e2e scripts. A script that fulfils an app request with
 * an error, aborts it or never answers it makes a failure the app cannot tell
 * from a real one, so the app files real reports (resource-error, slow page
 * load) on whatever deploy the script opens — main included (surface-shots'
 * `request` option filed three: report-1796483449-blvo5s,
 * report-1796483474-9w8m21, report-1796145545-1hfkv7). A read's loading or
 * failed state is staged through live-state's typed forced reads instead
 * (`forceLiveRead` / `armLiveRead`), which every report path recognises and
 * files nothing for.
 *
 * Compensates for: Playwright's Page/BrowserContext expose route() to every
 * script and the harness cannot narrow a third-party type (no task).
 *
 * Legitimate uses — a route to a URL that is not the app's own (a stub page,
 * an external site), or a test whose subject IS how the app handles a real
 * failure — are declared by the owning plugin in its `exempt/index.ts`.
 * Scoped to e2e scripts by path: server-side Playwright renderers of other
 * pages are not driving the app.
 */
export default createRule({
  name: "no-request-interception",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow Playwright request interception (route / routeWebSocket / routeFromHAR) in e2e scripts — it makes failures the app files as real reports.",
    },
    schema: [],
    messages: {
      intercept:
        "`{{method}}()`: intercepting a request in an e2e script makes a " +
        "failure the app cannot tell from a real one, so it files real reports " +
        "(resource-error, slow page load) on the deploy it opens. To show a " +
        "read's loading or failed state, force it through live-state's typed " +
        "forced reads (`forceLiveRead` / `armLiveRead` from " +
        "@plugins/network/plugins/live/plugins/live-state/e2e), which file " +
        "nothing. A route to a URL that is not the app's own (a stub page, an " +
        "external site), or a test of how the app handles a real failure, " +
        "declares an exemption in its plugin's exempt/index.ts.",
    },
  },
  defaultOptions: [],
  create(context) {
    if (!isE2eScriptPath(relative(context.cwd, context.filename))) return {};
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== "MemberExpression") return;
        const { property } = callee;
        const method =
          property.type === "Identifier" && !callee.computed
            ? property.name
            : property.type === "Literal" && typeof property.value === "string"
              ? property.value
              : null;
        if (method === null || !INTERCEPTORS.has(method)) return;
        context.report({ node, messageId: "intercept", data: { method } });
      },
    };
  },
});
