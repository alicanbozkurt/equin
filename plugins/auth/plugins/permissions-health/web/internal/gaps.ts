import type {
  ResourceResult,
  ResourceUnavailable,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import type { HealthStatus } from "@plugins/shell/plugins/health-report/web";
import {
  missingScopes,
  scopeLabel,
  type AuthStateValue,
} from "@plugins/auth/core";
import type {
  AuthScopeRequirement,
  DeclaredScopeRequirements,
} from "@plugins/auth/web";

/** What gaps are computed from: a requirement's provider, scopes and feature. */
export type DeclaredRequirement = Pick<
  AuthScopeRequirement,
  "providerId" | "scopes" | "reason"
>;

/** One account that needs the user: what it lacks. */
export interface AccountGap {
  providerId: string;
  name: string;
  /** Refused at its last refresh: nothing works until it is reconnected. */
  needsReconsent: boolean;
  /**
   * Scopes main's features need that the grant lacks, deduplicated: those of
   * every enabled declared requirement (known at push) ∪ those main asked
   * central for at runtime (`ungranted.main`, the net for an undeclared one).
   */
  main: string[];
  /** The features (each declared requirement's `reason`) the grant lacks scopes for. */
  features: string[];
  /** Missing scopes no declared requirement names — asked at runtime only. */
  askedOnly: string[];
  /** Read-only scopes agent worktrees are narrowed to that the grant lacks. */
  checkouts: string[];
}

/** Every account that needs reconnecting, in provider order. */
export function accountGaps(
  state: AuthStateValue,
  declared: readonly DeclaredRequirement[],
  nameOf: (providerId: string) => string,
): AccountGap[] {
  const gaps: AccountGap[] = [];
  for (const [providerId, account] of Object.entries(state.providers)) {
    const needsReconsent = account.needsReconsent === true;
    // Declared needs are judged against a connected grant only: a
    // disconnected account has nothing to reconnect here (its pane offers
    // the connect), and only oauth2 accounts have scopes.
    const judged = account.connected && account.kind === "oauth2";
    const features: string[] = [];
    const declaredMissing: string[] = [];
    if (judged)
      for (const r of declared) {
        if (r.providerId !== providerId) continue;
        const missing = missingScopes(r.scopes, account.scopes);
        if (missing.length === 0) continue;
        if (!features.includes(r.reason)) features.push(r.reason);
        declaredMissing.push(...missing);
      }
    const declaredSet = new Set(declaredMissing);
    const askedOnly = (account.ungranted?.main ?? []).filter(
      (s) => !declaredSet.has(s),
    );
    const main = [...new Set([...declaredMissing, ...askedOnly])];
    const checkouts = account.ungranted?.checkouts ?? [];
    if (!needsReconsent && main.length === 0 && checkouts.length === 0)
      continue;
    gaps.push({
      providerId,
      name: nameOf(providerId),
      needsReconsent,
      main,
      features,
      askedOnly: [...new Set(askedOnly)],
      checkouts,
    });
  }
  return gaps;
}

function labels(scopes: readonly string[]): string {
  return scopes.map(scopeLabel).join(", ");
}

/**
 * What one account's gap means, in a sentence — naming each feature by its
 * declared `reason`, and by scope only what was asked without being declared.
 */
export function gapSentence(gap: AccountGap): string {
  if (gap.needsReconsent)
    return `${gap.name} refused its last refresh: reconnect it.`;
  const parts: string[] = [];
  const lacking = [...gap.features, ...gap.askedOnly.map(scopeLabel)];
  if (lacking.length > 0) parts.push(`doesn't grant: ${lacking.join(", ")}`);
  if (gap.checkouts.length > 0)
    parts.push(
      `agent worktrees get read-only access through ${labels(gap.checkouts)}, which it does not grant yet`,
    );
  return `${gap.name} ${parts.join("; ")}. Reconnect to grant it.`;
}

/**
 * The Accounts row: `attention` while any account needs reconnecting (one
 * named, or how many), `ok` when every connected account grants what main's
 * features declare and ask; `unknown` until both the accounts and the
 * declared set are known; absent where there are no accounts (no computer).
 */
export function accountsHealth(
  read: ResourceResult<AuthStateValue> | ResourceUnavailable,
  declared: DeclaredScopeRequirements,
  nameOf: (providerId: string) => string,
): HealthStatus {
  if (read.status === "unavailable") return { state: "absent" };
  if (read.status === "loading") return { state: "unknown" };
  if (read.status === "error")
    return { state: "unknown", summary: "Couldn't read the accounts" };
  if (read.data.mainOffline)
    return { state: "unknown", summary: "Unknown while accounts are offline" };
  // Which features are on is not known yet: never green before it is.
  if (declared.state === "pending") return { state: "unknown" };
  if (declared.state === "failed")
    return {
      state: "unknown",
      summary: `Couldn't read whether "${declared.reason}" is on`,
    };
  const gaps = accountGaps(read.data, declared.requirements, nameOf);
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
