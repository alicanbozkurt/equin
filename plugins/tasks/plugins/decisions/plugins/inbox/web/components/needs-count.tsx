import type { ReactElement } from "react";
import { useLive } from "@plugins/network/plugins/live/web";
import { foldResource } from "@plugins/network/plugins/live/plugins/live-state/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { decisionsList } from "@plugins/tasks/plugins/decisions/core";
import { inboxCount } from "./decisions-view";

/**
 * The Decisions entry's trailing count: how many decisions wait on the user
 * (the Inbox tab's: Needs you and FYI) — one grouping of the derived `tab`, the only attention signal (no bell).
 * Nothing while unknown or zero; a failed read says so instead of a count.
 */
export function NeedsYouCount(): ReactElement | null {
  const groups = useLive(decisionsList, { groupBy: "tab" });
  return foldResource(groups, {
    loading: () => null,
    error: (error) => (
      <Text variant="count" tone="destructive" title={error.message}>
        !
      </Text>
    ),
    ready: (data) => {
      const n = inboxCount(
        new Map(data.map((g) => [g.value as string, g.count])),
      );
      return n === 0 ? null : (
        <Text variant="count" tone="muted">
          {n}
        </Text>
      );
    },
  });
}
