import type { DisabledService, ServiceStateBody } from "@plugins/auth/core";
import type { StoredAccount } from "./token-store";

/**
 * The account with one service's state applied — found off (recorded, or its
 * record refreshed when what found it or its link changed) or answered again
 * (its record dropped) — or null when nothing changes, so a consumer
 * reporting the same state on every run writes nothing.
 */
export function applyServiceState(
  account: StoredAccount,
  body: Omit<ServiceStateBody, "providerId">,
  now: number,
): StoredAccount | null {
  const current = account.servicesDisabled ?? [];
  const existing = current.find((s) => s.service === body.service);
  const others = current.filter((s) => s.service !== body.service);
  if (body.disabled === null) {
    if (existing === undefined) return null;
    const { servicesDisabled: _, ...rest } = account;
    return others.length === 0 ? rest : { ...rest, servicesDisabled: others };
  }
  if (
    existing !== undefined &&
    existing.title === body.disabled.title &&
    existing.activationUrl === body.disabled.activationUrl &&
    existing.what === body.disabled.what
  )
    return null;
  const next: DisabledService = {
    service: body.service,
    ...body.disabled,
    // Found off since: a refreshed record keeps when it was first found.
    at: existing?.at ?? now,
  };
  return { ...account, servicesDisabled: [...others, next] };
}
