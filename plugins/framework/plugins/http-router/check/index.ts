import { readFile } from "@plugins/packages/plugins/timed-fs/core";
import { join } from "node:path";
import type { Check } from "@plugins/framework/plugins/tooling/core";
import { getWorktreeRoot } from "@plugins/infra/plugins/spawn/core";
// Own plugin, so relative.
import { STANDING_RESPONSE_HEADER } from "../core/standing";

const GATEWAY_FILE = "gateway/standing.go";

/** `const standingHeader = "<name>"` — the Go constant's declaration. */
const GO_CONSTANT = /\bstandingHeader\s*=\s*"([^"]+)"/;

/**
 * The standing mark is written by a backend (TypeScript) and read by the
 * gateway (Go), and Go cannot import the TypeScript constant. A drift is
 * silent: the gateway would wait on every standing stream at each hot restart
 * (30 s, every main switch) and pass the mark on to the client. Header names
 * are case-insensitive, so the two spellings are compared that way.
 */
const gatewayInSyncCheck: Check = {
  id: "http-router:gateway-in-sync",
  description:
    "The gateway's standing-response header (standingHeader in gateway/standing.go) must name the header backends mark a standing response with (STANDING_RESPONSE_HEADER in framework/http-router/core)",
  async run() {
    const root = await getWorktreeRoot();
    const text = await readFile(join(root, GATEWAY_FILE), "utf8");
    const go = GO_CONSTANT.exec(text)?.[1];
    if (go?.toLowerCase() === STANDING_RESPONSE_HEADER.toLowerCase()) {
      return { ok: true };
    }
    return {
      ok: false,
      message:
        go === undefined
          ? `${GATEWAY_FILE} declares no \`standingHeader = "…"\` constant`
          : `the gateway's standingHeader is "${go}" but STANDING_RESPONSE_HEADER is "${STANDING_RESPONSE_HEADER}"`,
      hint: `Make ${GATEWAY_FILE}'s standingHeader and STANDING_RESPONSE_HEADER (plugins/framework/plugins/http-router/core/standing.ts) agree — otherwise every hot restart waits out the standing streams.`,
    };
  },
};

export default [gatewayInSyncCheck];
