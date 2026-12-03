import { serveValue } from "@plugins/network/plugins/live/central";
import { authState } from "@plugins/auth/core";
import { computeAuthState, warmAuthState } from "./auth-state";
import { onMainDemandGrew } from "./scope-demand";

export const authStateServed = serveValue(authState, {
  source: "external",
  changes: "notified",
  loader: async () => {
    await warmAuthState();
    return computeAuthState();
  },
});

// Main asking a provider for a scope it never asked before can change what the
// state says is ungranted.
onMainDemandGrew(() => authStateServed.notify());

export function notifyAuthState(): void {
  authStateServed.notify();
}
