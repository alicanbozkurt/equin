import type {
  GetAccessTokenArgs,
  TokenResponse,
} from "@plugins/auth/core";
import { getToken } from "@plugins/auth/core";
import { callEndpoint } from "@plugins/infra/plugins/endpoints/server";
import { EndpointError } from "@plugins/infra/plugins/endpoints/core";
import {
  gatewayOriginFor,
  servedGatewayPort,
} from "@plugins/infra/plugins/launcher/plugins/gateway-port/core";
import {
  hasRuntimeNamespace,
  runtimeNamespace,
} from "@plugins/infra/plugins/runtime-identity/core";

const RETRY_DELAY_MS = 250;

export class AuthCentralOfflineError extends Error {
  constructor() {
    super("Auth central runtime is unreachable");
    this.name = "AuthCentralOfflineError";
  }
}

/**
 * A token from central, asked as THIS backend's namespace: main's gets the
 * account's own token, any other checkout what the provider's `checkoutAccess`
 * allows (read-only, or a refusal) — so an agent's worktree cannot change the
 * user's real accounts. A process that declared no namespace names none, and is
 * answered as not main.
 */
export async function getTokenFromCentral(
  args: Omit<GetAccessTokenArgs, "caller">,
): Promise<TokenResponse> {
  const body: GetAccessTokenArgs = {
    ...args,
    caller: hasRuntimeNamespace() ? runtimeNamespace() : undefined,
  };
  const send = () =>
    callEndpoint(
      getToken,
      {},
      {
        // Central's routes are served by the gateway on every host name; this
        // backend's own gateway is the one to ask.
        origin: gatewayOriginFor(servedGatewayPort()),
        body,
      },
    );
  try {
    try {
      return await send();
    } catch (err) {
      if (!(err instanceof TypeError)) throw err;
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
      return await send();
    }
  } catch (err) {
    if (err instanceof TypeError) throw new AuthCentralOfflineError();
    if (
      err instanceof EndpointError &&
      (err.status === 502 || err.status === 503 || err.status === 504)
    ) {
      throw new AuthCentralOfflineError();
    }
    throw err;
  }
}
