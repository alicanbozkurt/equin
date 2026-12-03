import { useMemo } from "react";
import type { Contribution } from "@plugins/framework/plugins/web-sdk/core";
import { Apps, useListedApps } from "@plugins/apps-core/web";
import { entryKey, useReorderMove } from "@plugins/reorder/web";
import { Rank } from "@plugins/primitives/plugins/rank/core";
import type { ManualOrderConfig } from "@plugins/primitives/plugins/data-view/web";
import type { AppRow } from "./installed-app";

/**
 * The app order as a list of apps' manual order: every DataView of apps passes
 * it (`manualOrder`), so the order they draw and drag IS the `Apps.App` slot's
 * layout (`config/apps-core/app.jsonc`) — the rail's — and never a per-view
 * order of their own (`data-view/view-order`, which would let the Home grid,
 * the launcher and the rail each keep a different order). A drag moves the app
 * in that layout (`useReorderMove`), so every list of apps follows it.
 *
 * A row's rank is its app's place in `useListedApps()`; an app it does not
 * list (not known yet) is not orderable.
 */
export function useAppManualOrder(): ManualOrderConfig<AppRow> {
  const apps = Apps.App.useContributions();
  const listed = useListedApps();
  const move = useReorderMove(
    Apps.App.id,
    apps as unknown as readonly Contribution[],
  );
  const ranks = useMemo(() => {
    const out = new Map<string, Rank>();
    if (listed.status !== "ready") return out;
    const keys = Rank.nBetween(null, null, listed.data.length);
    listed.data.forEach((app, i) => out.set(app.id, keys[i]!));
    return out;
  }, [listed]);
  const keyOf = useMemo(() => {
    const out = new Map<string, string>();
    for (const app of apps) {
      out.set(app.id, entryKey(app as unknown as Contribution));
    }
    return out;
  }, [apps]);
  return useMemo<ManualOrderConfig<AppRow>>(
    () => ({
      getRank: (row) => ranks.get(row.id) ?? null,
      onMove: (id, { targetId, zone }) => {
        if (targetId === undefined || zone === undefined) {
          throw new Error(
            `useAppManualOrder: the drop of "${id}" named no neighbour app`,
          );
        }
        const key = keyOf.get(id);
        const target = keyOf.get(targetId);
        if (key === undefined || target === undefined) {
          throw new Error(
            `useAppManualOrder: "${key === undefined ? id : targetId}" is not an installed app`,
          );
        }
        move(key, target, zone);
      },
    }),
    [ranks, keyOf, move],
  );
}
