import { wallNow } from "@plugins/packages/plugins/deadline/core";
import { activeClaudeAccountId } from "@plugins/infra/plugins/claude-cli/plugins/accounts/server";
import { ClaudeUsageLimitError } from "@plugins/infra/plugins/claude-cli/server";
import type { JobCtx } from "@plugins/infra/plugins/jobs/server";
import {
  AUTO_RESUME_MARGIN_MS,
  limitReached,
  type ClaudeUsageRefresh,
} from "../../core";
import { claudeQuotaAvailable } from "../../server";
import { readClaudeUsage } from "./claude-usage";
import { refreshClaudeUsageNow } from "./usage-probe";

// A background job's Claude call, held while the account it runs on is at its
// usage limit: the run WAITS (`ctx.waitFor` — a durable wait that frees its
// worker slot) for quota to be back — the `claude.quota-available` event,
// which the quota watch fires on any reading that shows room (an early lift,
// an account switch, a new login), or the limit's reset at the latest —
// instead of calling, failing and retrying into dead-letters and reports. A
// fixed sleep to the reset left every held job asleep for 9 hours after
// quota came back (main, 2026-12-03). The account's
// limits are the ones its agents report (runtime-sdk.claude-usage), so a limit
// the app already knows costs no call at all; one it learns from the call
// itself is read on demand (`get_usage`, no model call) and waited out alike.

/**
 * Run `call` (one one-shot Claude call on the active account — `runClaudePrint`
 * / `runClaudeReadOnly`) inside a job, waiting out the account's usage limit:
 *
 * - its limit is known reached → wait for quota (bounded by the reset), then
 *   look again;
 * - the call fails with {@link ClaudeUsageLimitError} → re-read that account's
 *   limits; a window now reads full → wait the same way and call again;
 *   none does → {@link UnplacedClaudeLimitError} is thrown: a limit the app
 *   cannot place is a fault, and fails the run loudly (it is no
 *   `ClaudeCliError`, so a caller that shrugs off a failed generation does not
 *   absorb it).
 *
 * Every other failure is thrown as it came.
 */
export function heldAtClaudeLimit<T>(
  ctx: Pick<JobCtx, "waitFor">,
  call: () => Promise<T>,
): Promise<T> {
  return holdAtLimit(ctx, call, accountLimits);
}

/** Where {@link holdAtLimit} reads an account's limits — swapped in tests. */
export interface LimitReader {
  /** `accountId`'s limit reached now (the active account's by default), as last reported. */
  known(accountId?: string): Promise<{ resetsAt: number } | null>;
  /** `err`'s account's limits read now (and recorded for every reader). */
  readNow(err: ClaudeUsageLimitError): Promise<ClaudeUsageRefresh>;
}

const accountLimits: LimitReader = {
  async known(accountId) {
    const id = accountId ?? (await activeClaudeAccountId());
    return limitReached((await readClaudeUsage()).byAccount[id], Date.now());
  },
  readNow: (err) => refreshClaudeUsageNow(err.accountId),
};

export async function holdAtLimit<T>(
  ctx: Pick<JobCtx, "waitFor">,
  call: () => Promise<T>,
  limits: LimitReader,
): Promise<T> {
  // `accountId`: whose reading decided the wait — the recheck reads that
  // same one, so a limit just recorded for the call's account never reads
  // as room (a loop calling into the same limit again and again).
  const waitForQuota = (resetsAt: number, accountId?: string) =>
    ctx.waitFor(claudeQuotaAvailable, {
      timeoutMs: untilReset(resetsAt),
      // Quota may be back already (a reading between ours and the arm).
      settled: {
        recheck: async () => (await limits.known(accountId)) === null,
      },
    });
  for (;;) {
    const known = await limits.known();
    if (known) {
      await waitForQuota(known.resetsAt);
      continue;
    }
    try {
      return await call();
    } catch (err) {
      if (!(err instanceof ClaudeUsageLimitError)) throw err;
      const read = await limits.readNow(err);
      const reached =
        read.kind === "read" ? limitReached(read.usage, Date.now()) : null;
      if (!reached) throw new UnplacedClaudeLimitError(err, read);
      // The read rewrote the account's usage file, so every other held call
      // sees the limit before it calls.
      await waitForQuota(reached.resetsAt, err.accountId);
    }
  }
}

/** The call hit a usage limit that the account's own limits do not show. */
export class UnplacedClaudeLimitError extends Error {
  constructor(cause: ClaudeUsageLimitError, read: ClaudeUsageRefresh) {
    super(
      `Claude account "${cause.accountId}" answered a usage limit, but its limits read just after show none reached (${read.kind === "read" ? "no window full" : read.reason}): ${cause.message}`,
      { cause },
    );
    this.name = "UnplacedClaudeLimitError";
  }
}

/** The wait's bound: past the reset by the margin auto-resume waits too. */
function untilReset(resetsAt: number): number {
  return Math.max(0, resetsAt + AUTO_RESUME_MARGIN_MS - wallNow("external"));
}
