import { useMemo } from "react";
import type { BuildingSpec } from "../core";
import { Isle } from "./slots";

/**
 * Every contributed building, by app id — or `loading` until every
 * `isle-building` plugin the page's list catalog names has registered (they
 * live in the deferred tier; only they are waited for, never the rest of it):
 * placement sizes a plot from the building, so an app must never be placed
 * with the generated stand-in of a building that has not arrived yet.
 * Two buildings for one app throw.
 */
export function useIsleBuildings():
  | { readonly kind: "loading" }
  | {
      readonly kind: "ready";
      readonly byApp: ReadonlyMap<string, BuildingSpec>;
    } {
  const complete = Isle.Building.useComplete();
  return useMemo(() => {
    if (complete.kind === "loading") return complete;
    const m = new Map<string, BuildingSpec>();
    for (const c of complete.contributions) {
      if (m.has(c.app.id))
        throw new Error(
          `Isle.Building: two buildings contributed for app "${c.app.id}"`,
        );
      m.set(c.app.id, c.building);
    }
    return { kind: "ready", byApp: m };
  }, [complete]);
}
