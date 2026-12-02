import { useMemo } from "react";
import type { LiveWhereOf } from "@plugins/network/plugins/live/core";
import { useLive } from "@plugins/network/plugins/live/web";
import { foldResource } from "@plugins/network/plugins/live/plugins/live-state/web";
import {
  mailInboxView,
  mailThreads,
} from "@plugins/apps/plugins/mail/plugins/cache/core";

/**
 * What Pending lists: the Inbox's threads still sorting or that could not
 * be sorted. A residual window over the Inbox's coverage, bounded by
 * sorting's candidates (the threads with a message in that state), so it
 * reads those threads only.
 */
const PENDING_WHERE: LiveWhereOf<typeof mailThreads> = {
  and: [
    mailInboxView.where,
    { column: "sortState", op: "in", operand: ["sorting", "failed"] },
  ],
};

/** Past this many, the count reads "this many" (Pending is rarely long). */
const PENDING_COUNT_MAX = 99;

/**
 * Pending's count beside its view in the sidebar: how many Inbox threads are
 * not sorted yet — the same rows Pending lists, so its window costs only
 * those threads (none while sorting is off). Undefined while not known, on a failed read (the view
 * itself says why), and for none.
 */
export function usePendingCount(): number | undefined {
  const read = useLive(mailThreads, {
    where: PENDING_WHERE,
    limit: PENDING_COUNT_MAX,
  });
  return useMemo(
    () =>
      foldResource(read, {
        loading: () => undefined,
        error: () => undefined,
        ready: (rows) => (rows.length === 0 ? undefined : rows.length),
      }),
    [read],
  );
}
