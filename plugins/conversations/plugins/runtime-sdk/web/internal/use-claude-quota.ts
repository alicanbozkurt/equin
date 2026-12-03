import { useLive } from "@plugins/network/plugins/live/web";
import {
  combineResources,
  mapResource,
  type ResourceResult,
  type ResourceUnavailable,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import { useNow } from "@plugins/primitives/plugins/relative-time/web";
import { claudeAccounts } from "@plugins/infra/plugins/claude-cli/plugins/accounts/core";
import { claudeUsage, limitReached, type UsageWindowId } from "../../core";

/**
 * Whether background Claude work can run now: the active account's limits as
 * last reported. `exhausted` while one is reached — the work held at it
 * (`heldAtClaudeLimit`) waits for quota, and a surface showing that work
 * says "waiting for quota", never that it is in progress.
 */
export type ClaudeQuota =
  | { kind: "available" }
  | { kind: "exhausted"; window: UsageWindowId; resetsAt: number };

/** `unavailable` on a host with no computer behind it (no Claude account to read). */
export function useClaudeQuota():
  ResourceResult<ClaudeQuota> | ResourceUnavailable {
  // A minute's tick: a reached limit turns available once its reset passes.
  const now = useNow(60_000);
  return mapResource(
    combineResources({
      usage: useLive(claudeUsage),
      accounts: useLive(claudeAccounts),
    }),
    ({ usage, accounts }): ClaudeQuota => {
      const reached = limitReached(usage.byAccount[accounts.active], now);
      return reached === null
        ? { kind: "available" }
        : { kind: "exhausted", window: reached.id, resetsAt: reached.resetsAt };
    },
  );
}
