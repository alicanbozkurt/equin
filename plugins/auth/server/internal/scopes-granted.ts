import { implement } from "@plugins/infra/plugins/endpoints/server";
import { scopesGranted } from "@plugins/auth/core";
import { authScopesGranted } from "./tables-events";

/**
 * The tab's claim that a grant happened, emitted as is. Only its shape is
 * checked: every consumer asks central for its token anyway, so a false claim
 * costs one wasted run, never a capability.
 */
export const handleScopesGranted = implement(
  scopesGranted,
  async ({ body }) => {
    await authScopesGranted.emit({
      providerId: body.providerId,
      scopes: body.scopes,
    });
  },
);
