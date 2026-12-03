import { defineTriggerEvent } from "@plugins/infra/plugins/events/server";

/**
 * The active Claude account has room again: its last reading shows no limit
 * reached, where the one before did (or none was judged yet — a boot). Fired
 * by the machine's quota watch on every reading that moves (an agent's
 * report, a probe's read, an account switch), so work held at a limit wakes
 * when quota is back — an early lift too, never only at the reset time.
 * Waiters re-read the limit, so an extra firing is harmless.
 */
export interface ClaudeQuotaAvailablePayload {
  accountId: string;
  [key: string]: unknown;
}

export const {
  event: claudeQuotaAvailable,
  table: _claudeQuotaAvailableTriggers,
} = defineTriggerEvent<ClaudeQuotaAvailablePayload>({
  name: "claude.quota-available",
  filters: {},
});
