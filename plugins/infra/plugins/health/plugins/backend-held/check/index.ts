import { readFile } from "@plugins/packages/plugins/timed-fs/core";
import { join } from "node:path";
import type { Check } from "@plugins/framework/plugins/tooling/core";
import { getWorktreeRoot } from "@plugins/infra/plugins/spawn/core";
// Own plugin, so relative.
import {
  HELD_HEADER,
  HELD_PAGE_PATH,
  HELD_PAGE_RETURN_PARAM,
  HOLD_WATCH_BELIEF_PARAM,
  HOLD_WATCH_HEADER,
  HOLD_WATCH_PATH,
} from "../core";

const GATEWAY_FILE = "gateway/held_page.go";

/** Each pinned Go constant and the TypeScript value it must equal. */
const PINS = [
  { go: "holdWatchHeader", ts: "HOLD_WATCH_HEADER", value: HOLD_WATCH_HEADER },
  {
    go: "holdWatchBeliefParam",
    ts: "HOLD_WATCH_BELIEF_PARAM",
    value: HOLD_WATCH_BELIEF_PARAM,
  },
  { go: "holdWatchFree", ts: 'HoldBelief "free"', value: "free" },
  { go: "holdWatchHeld", ts: 'HoldBelief "held"', value: "held" },
  { go: "heldHeader", ts: "HELD_HEADER", value: HELD_HEADER },
  {
    go: "heldPageReturnParam",
    ts: "HELD_PAGE_RETURN_PARAM",
    value: HELD_PAGE_RETURN_PARAM,
  },
] as const;

/** Each pinned Go route (`holdRoutePrefix + "…"`) and its TypeScript path. */
const ROUTES = [
  { go: "holdWatchPath", ts: "HOLD_WATCH_PATH", value: HOLD_WATCH_PATH },
  { go: "heldPagePath", ts: "HELD_PAGE_PATH", value: HELD_PAGE_PATH },
] as const;

/**
 * The hold watch and the held-traffic mark are answered by the gateway (Go)
 * and read by the page (TypeScript), and Go cannot import the TypeScript
 * constants. A drift is silent: an open tab would read every watch answer as
 * a gateway that predates the watch and never show a hold, and the wedge
 * watchdog would file a held backend as a wedge.
 */
const gatewayInSyncCheck: Check = {
  id: "backend-held:gateway-in-sync",
  description:
    "The gateway's hold-watch protocol (holdWatchPath, heldPagePath, heldPageReturnParam, holdWatchBeliefParam, holdWatchHeader, holdWatchFree / holdWatchHeld and heldHeader in gateway/held_page.go) must name what the page sends and reads (HOLD_WATCH_PATH, HELD_PAGE_PATH, HELD_PAGE_RETURN_PARAM, HOLD_WATCH_BELIEF_PARAM, HOLD_WATCH_HEADER, HoldBelief, HELD_HEADER in infra/health/backend-held/core)",
  async run() {
    const root = await getWorktreeRoot();
    const text = await readFile(join(root, GATEWAY_FILE), "utf8");
    const prefix = /\bholdRoutePrefix\s*=\s*"([^"]+)"/.exec(text)?.[1];
    for (const route of ROUTES) {
      const suffix = new RegExp(
        `\\b${route.go}\\s*=\\s*holdRoutePrefix\\s*\\+\\s*"([^"]+)"`,
      ).exec(text)?.[1];
      const goPath =
        prefix === undefined || suffix === undefined
          ? undefined
          : prefix + suffix;
      if (goPath !== route.value) {
        return {
          ok: false,
          message:
            goPath === undefined
              ? `${GATEWAY_FILE} declares no \`holdRoutePrefix = "…"\` and \`${route.go} = holdRoutePrefix + "…"\``
              : `the gateway's ${route.go} is "${goPath}" but the page's ${route.ts} is "${route.value}"`,
          hint: `Make ${GATEWAY_FILE}'s ${route.go} and ${route.ts} (plugins/infra/plugins/health/plugins/backend-held/core/hold-watch.ts) agree — otherwise a tab never learns of its backend's hold.`,
        };
      }
    }
    for (const pin of PINS) {
      const go = new RegExp(`\\b${pin.go}\\s*=\\s*"([^"]+)"`).exec(text)?.[1];
      if (go !== pin.value) {
        return {
          ok: false,
          message:
            go === undefined
              ? `${GATEWAY_FILE} declares no \`${pin.go} = "…"\` constant`
              : `the gateway's ${pin.go} is "${go}" but the page's ${pin.ts} is "${pin.value}"`,
          hint: `Make ${GATEWAY_FILE}'s ${pin.go} and ${pin.ts} (plugins/infra/plugins/health/plugins/backend-held/core/hold-watch.ts) agree — otherwise an open tab never shows its backend's hold.`,
        };
      }
    }
    return { ok: true };
  },
};

export default [gatewayInSyncCheck];
