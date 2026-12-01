import { formatTokenCount } from "@plugins/conversations/plugins/conversation-view/plugins/jsonl-viewer/web";
import {
  StatBadge,
  useTranscriptFold,
} from "@plugins/conversations/plugins/conversation-view/plugins/jsonl-viewer/plugins/transcript-stats/web";
import { matchResource } from "@plugins/network/plugins/live/plugins/live-state/web";
import { usageFold, usageTotals } from "../../core";

const plural = (n: number, word: string) =>
  `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

export function UsageStat() {
  const usage = useTranscriptFold(usageFold);
  // A reading in the strip: nothing until it is known.
  return matchResource(usage, {
    loading: () => null,
    error: () => null,
    ready: (state) => {
      const totals = usageTotals(state);
      // Nothing has reported usage yet in the stretch being read.
      if (!totals) return null;
      const { compactions } = totals;
      return (
        <StatBadge
          card={{
            title: "Tokens",
            figures: [
              {
                // Where the conversation stands at the reading position.
                label: "Now",
                rows: [
                  {
                    label: "Context",
                    value: totals.latestContext.toLocaleString(),
                  },
                  { label: "Compactions", value: compactions.toLocaleString() },
                ],
              },
              {
                // Every message's prompt and output, summed up to the reading
                // position — what the conversation has processed in all.
                label: "Whole conversation",
                rows: [
                  { label: "Input", value: totals.input.toLocaleString() },
                  {
                    label: "Cache read",
                    value: totals.cacheRead.toLocaleString(),
                  },
                  {
                    label: "Cache write",
                    value: totals.cacheCreation.toLocaleString(),
                  },
                  { label: "Output", value: totals.output.toLocaleString() },
                  {
                    label: "Total",
                    value: totals.total.toLocaleString(),
                    total: true,
                  },
                ],
              },
            ],
          }}
        >
          {formatTokenCount(totals.latestContext)} ctx ·{" "}
          {formatTokenCount(totals.output)} out
          {compactions > 0 && ` · ${plural(compactions, "compaction")}`}
        </StatBadge>
      );
    },
  });
}
