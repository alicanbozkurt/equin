import { readFile } from "@plugins/packages/plugins/timed-fs/core";
import { join } from "node:path";
import type { Check } from "@plugins/framework/plugins/tooling/core";
import { getWorktreeRoot } from "@plugins/infra/plugins/spawn/core";
// Own plugin, so relative.
import { HELD_HEADER, HOLD_WATCH_HEADER } from "../core";

const GATEWAY_FILE = "gateway/held_page.go";

/** Each pinned Go constant and the TypeScript value it must equal. */
const PINS = [
  { go: "holdWatchHeader", ts: "HOLD_WATCH_HEADER", value: HOLD_WATCH_HEADER },
  { go: "holdWatchFree", ts: 'HoldBelief "free"', value: "free" },
  { go: "holdWatchHeld", ts: 'HoldBelief "held"', value: "held" },
  { go: "heldHeader", ts: "HELD_HEADER", value: HELD_HEADER },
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
    "The gateway's hold-watch protocol (holdWatchHeader, holdWatchFree / holdWatchHeld and heldHeader in gateway/held_page.go) must name what the page sends and reads (HOLD_WATCH_HEADER, HoldBelief, HELD_HEADER in infra/health/backend-held/core)",
  async run() {
    const root = await getWorktreeRoot();
    const text = await readFile(join(root, GATEWAY_FILE), "utf8");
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
