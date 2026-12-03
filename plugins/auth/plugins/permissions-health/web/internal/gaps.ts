import type {
  ResourceResult,
  ResourceUnavailable,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import type { HealthStatus } from "@plugins/shell/plugins/health-report/web";
import { scopeLabel, type AuthStateValue } from "@plugins/auth/core";

/** One account that needs the user: what it lacks, as central computed it. */
export interface AccountGap {
  providerId: string;
  name: string;
  /** Refused at its last refresh: nothing works until it is reconnected. */
  needsReconsent: boolean;
  /** Scopes main's own features asked for that the grant lacks. */
  main: string[];
  /** Read-only scopes agent worktrees are narrowed to that the grant lacks. */
  checkouts: string[];
}

/** Every account that needs reconnecting, in provider order. */
export function accountGaps(
  state: AuthStateValue,
  nameOf: (providerId: string) => string,
): AccountGap[] {
  const gaps: AccountGap[] = [];
  for (const [providerId, account] of Object.entries(state.providers)) {
    const needsReconsent = account.needsReconsent === true;
    const main = account.ungranted?.main ?? [];
    const checkouts = account.ungranted?.checkouts ?? [];
    if (!needsReconsent && main.length === 0 && checkouts.length === 0)
      continue;
    gaps.push({
      providerId,
      name: nameOf(providerId),
      needsReconsent,
      main,
      checkouts,
    });
  }
  return gaps;
}

function labels(scopes: readonly string[]): string {
  return scopes.map(scopeLabel).join(", ");
}

/** What one account's gap means, in a sentence. */
export function gapSentence(gap: AccountGap): string {
  if (gap.needsReconsent)
    return `${gap.name} refused its last refresh: reconnect it.`;
  const parts: string[] = [];
  if (gap.main.length > 0)
    parts.push(
      `the app asks for access it does not grant (${labels(gap.main)})`,
    );
  if (gap.checkouts.length > 0)
    parts.push(
      `agent worktrees get read-only access through ${labels(gap.checkouts)}, which it does not grant yet`,
    );
  return `${gap.name}: ${parts.join("; ")}. Reconnect to grant it.`;
}

/**
 * The Accounts row: `attention` while any account needs reconnecting (one
 * named, or how many), `ok` when every connected account grants what is asked
 * of it; absent where there are no accounts (no computer).
 */
export function accountsHealth(
  read: ResourceResult<AuthStateValue> | ResourceUnavailable,
  nameOf: (providerId: string) => string,
): HealthStatus {
  if (read.status === "unavailable") return { state: "absent" };
  if (read.status === "loading") return { state: "unknown" };
  if (read.status === "error")
    return { state: "unknown", summary: "Couldn't read the accounts" };
  if (read.data.mainOffline)
    return { state: "unknown", summary: "Unknown while accounts are offline" };
  const gaps = accountGaps(read.data, nameOf);
  if (gaps.length === 0)
    return {
      state: "ok",
      summary: "Every connected account grants what is asked of it",
    };
  if (gaps.length === 1)
    return {
      state: "attention",
      title: `${gaps[0]!.name} needs reconnecting`,
      summary: gapSentence(gaps[0]!),
    };
  return {
    state: "attention",
    title: `${gaps.length} accounts need reconnecting`,
    summary: gaps.map((g) => g.name).join(", "),
  };
}
