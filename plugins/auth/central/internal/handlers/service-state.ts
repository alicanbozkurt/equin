import { implement } from "@plugins/infra/plugins/endpoints/core";
import { serviceState } from "@plugins/auth/core";
import { updateAccount } from "../token-store";
import { applyServiceState } from "../services-disabled";
import { notifyAuthState } from "../auth-resource";

/**
 * POST /api/auth/service-state — a server found a provider API off, or
 * answering again. Any checkout may say so: whether an API is on is a fact of
 * the project the account's credentials live in, the same for every caller,
 * and it grants nothing (a false claim shows a setup notice until the next
 * answer clears it).
 */
export const handleServiceState = implement(serviceState, async ({ body }) => {
  const { providerId, ...state } = body;
  const changed = await updateAccount(providerId, "primary", (account) =>
    applyServiceState(account, state, Date.now()),
  );
  if (changed) notifyAuthState();
  return { changed };
});
