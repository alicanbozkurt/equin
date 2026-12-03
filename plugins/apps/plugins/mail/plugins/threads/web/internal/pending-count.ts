import { useMemo } from "react";
import { useLive } from "@plugins/network/plugins/live/web";
import { foldResource } from "@plugins/network/plugins/live/plugins/live-state/web";
import { mailPendingCount } from "@plugins/apps/plugins/mail/plugins/sorting/core";

/**
 * Pending's count beside its view in the sidebar: how many Inbox threads are
 * not sorted yet — exactly the threads Pending lists, counted by the Mail
 * cache (`mail-sorting.pending-count`), never capped. Undefined while not
 * known, on a failed read (the view itself says why), while the cache holds
 * no account, and for none.
 */
export function usePendingCount(): number | undefined {
  const read = useLive(mailPendingCount);
  return useMemo(
    () =>
      foldResource(read, {
        loading: () => undefined,
        error: () => undefined,
        ready: (v) => (v.kind === "count" && v.n > 0 ? v.n : undefined),
      }),
    [read],
  );
}
