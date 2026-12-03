/**
 * The scopes main's own token requests asked each provider for since central
 * started — what the app's features actually use. Read by the auth state to
 * say which of them an account does not grant, for every provider and
 * consumer alike: a feature in use asks, a feature switched off does not, so
 * nothing has to be declared and nothing goes stale with a feature's setting.
 *
 * In memory: after a central restart it is empty until main's consumers ask
 * again (they ask on their next sync or job run). Never shrinks: a scope asked
 * once stays listed until the grant covers it.
 */
const demand = new Map<string, Set<string>>();
let onNewDemand: (() => void) | null = null;

/** Record what main asked `providerId` for; a new scope republishes the auth state. */
export function recordMainDemand(
  providerId: string,
  scopes: readonly string[],
): void {
  let set = demand.get(providerId);
  if (!set) {
    set = new Set();
    demand.set(providerId, set);
  }
  let grew = false;
  for (const scope of scopes) {
    if (set.has(scope)) continue;
    set.add(scope);
    grew = true;
  }
  if (grew) onNewDemand?.();
}

export function mainDemand(providerId: string): readonly string[] {
  return [...(demand.get(providerId) ?? [])];
}

/**
 * Called when a provider's demand grows (the auth state republishes). Set once
 * by the auth resource: a module-level hook so the token path does not import
 * the live-state server (and its tests do not boot it).
 */
export function onMainDemandGrew(fn: () => void): void {
  onNewDemand = fn;
}

/** Test support. */
export function clearMainDemand(): void {
  demand.clear();
}
