import { serviceState, type DisabledService } from "@plugins/auth/core";
import { callEndpoint } from "@plugins/infra/plugins/endpoints/server";
import { callAuthCentral, centralOrigin } from "./get-token";

/**
 * Tell central one of a provider's APIs is turned off where the account's
 * credentials live (Google: the OAuth client's Cloud project), so the Accounts
 * health row shows the setup with its link. Call it where the consumer stops
 * on it — a setup state, never retried.
 */
export async function reportServiceDisabled(
  providerId: string,
  disabled: Omit<DisabledService, "at">,
): Promise<void> {
  const { service, ...rest } = disabled;
  await callAuthCentral(() =>
    callEndpoint(
      serviceState,
      {},
      {
        origin: centralOrigin(),
        body: { providerId, service, disabled: rest },
      },
    ),
  );
}

/**
 * Tell central a provider API answered, clearing a record of it off. Sent on
 * every call — never memoized per process: the record is central's, shared by
 * every process, and another one may have set it since this one last asked.
 * Call it once per consumer run (central writes nothing when there is no
 * record), not per request.
 */
export async function reportServiceAnswered(
  providerId: string,
  service: string,
): Promise<void> {
  await callAuthCentral(() =>
    callEndpoint(
      serviceState,
      {},
      {
        origin: centralOrigin(),
        body: { providerId, service, disabled: null },
      },
    ),
  );
}
