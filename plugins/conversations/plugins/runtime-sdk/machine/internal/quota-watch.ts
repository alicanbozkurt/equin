import { acquireDirWatch } from "@plugins/infra/plugins/file-watcher/server";
import { onClaudeCodeProbed } from "@plugins/infra/plugins/claude-cli/plugins/availability/server";
import { activeClaudeAccountId } from "@plugins/infra/plugins/claude-cli/plugins/accounts/server";
import { watchClaudeAccounts } from "@plugins/infra/plugins/claude-cli/plugins/accounts/machine";
import { createCoalescer } from "@plugins/packages/plugins/coalesce/core";
import { recordReport } from "@plugins/reports/plugins/engine/server";
import { limitReached } from "../../core";
import { claudeQuotaAvailable } from "../../server";
import { claudeUsageDir } from "../../data-dirs";
import { readClaudeUsage } from "./claude-usage";

// The quota watch: fires `claude.quota-available` when the active Claude
// account's readings show room again, so work held at a usage limit
// (`heldAtClaudeLimit`, auto-resume) wakes as soon as quota is back — an early
// lift, an account switch, a new login — not only at the reset time it read.
// Push-only: judged again on every usage file an agent or a probe writes,
// every Claude Code probe (a new login) and every accounts-file rewrite (a
// switch). A lift no reading sees (nothing runs, nothing probes) is still
// waited out to the reset by the waiters' own bound.

/** The last judgement: `null` before the first (a boot), so a boot with room fires once. */
let lastReached: boolean | null = null;

const judge = createCoalescer({
  name: "runtime-sdk-quota-watch",
  run: async () => {
    try {
      const accountId = await activeClaudeAccountId();
      const reached =
        limitReached(
          (await readClaudeUsage()).byAccount[accountId],
          Date.now(),
        ) !== null;
      const was = lastReached;
      lastReached = reached;
      // Waiters re-read the limit, so a firing more than needed is harmless;
      // a missed one leaves them asleep until the reset.
      if (!reached && was !== false)
        await claudeQuotaAvailable.emit({ accountId });
    } catch (err) {
      // Nobody awaits a judgement: a failure is reported, never swallowed.
      await recordReport({
        kind: "crash",
        source: "server-caught",
        message: `Judging the Claude account's quota failed: ${err instanceof Error ? err.message : String(err)}`,
        data: {
          errorType: "ClaudeQuotaWatchFailed",
          label: "runtime-sdk.quota-watch",
        },
      });
    }
  },
});

let stop: (() => void) | null = null;

/** Start watching (idempotent); judged once at once. */
export async function startQuotaWatch(): Promise<void> {
  if (stop) return;
  const onChange = () => judge.trigger();
  const releaseUsage = await acquireDirWatch({
    dir: await claudeUsageDir.ensure(),
    scope: "subtree",
    onChange,
  });
  const releaseAccounts = await watchClaudeAccounts(onChange);
  const unprobed = onClaudeCodeProbed(onChange);
  stop = () => {
    unprobed();
    releaseAccounts();
    releaseUsage();
  };
  // A boot: waits left from before it may have room already.
  onChange();
}

export function stopQuotaWatch(): void {
  stop?.();
  stop = null;
}
