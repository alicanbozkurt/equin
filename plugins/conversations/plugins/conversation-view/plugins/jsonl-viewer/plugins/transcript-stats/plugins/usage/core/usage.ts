import { z } from "zod";
import { liveValue } from "@plugins/network/plugins/live/core";
import type { JsonlEvent } from "@plugins/conversations/plugins/transcript-source/core";
import {
  TRANSCRIPT_FOLD_PARAMS,
  type TranscriptFold,
} from "@plugins/conversations/plugins/conversation-view/plugins/jsonl-viewer/plugins/transcript-stats/core";

const UsageStateSchema = z.object({
  /** Every output token the agent has produced up to here. */
  output: z.number(),
  /** Every uncached input token sent up to here, summed over messages. */
  input: z.number(),
  /** Every prompt token read from the cache up to here, summed over messages. */
  cacheRead: z.number(),
  /** Every prompt token written to the cache up to here, summed over messages. */
  cacheCreation: z.number(),
  /**
   * The prompt size of the LAST message that produced output — the current
   * context window, not a running total, which is why it is a latest-wins read
   * rather than a sum.
   */
  latestContext: z.number(),
  /** How many times the context was compacted up to here. */
  compactions: z.number(),
  /** Whether any message reported usage yet. */
  sawAny: z.boolean(),
});
export type UsageState = z.infer<typeof UsageStateSchema>;

/** What the strip shows, or null before any message reported usage. */
export interface UsageTotals {
  output: number;
  latestContext: number;
  input: number;
  cacheRead: number;
  cacheCreation: number;
  /** Every token of every message: its whole prompt plus its output. */
  total: number;
  compactions: number;
}

/** Fold the transcript's per-message usage, message by message. */
export const usageFold: TranscriptFold<UsageState> = {
  init: () => ({
    output: 0,
    input: 0,
    cacheRead: 0,
    cacheCreation: 0,
    latestContext: 0,
    compactions: 0,
    sawAny: false,
  }),
  step: (state, event: JsonlEvent) => {
    if (event.kind === "compaction") {
      return { ...state, compactions: state.compactions + 1 };
    }
    if (event.kind !== "assistant-text" && event.kind !== "tool-call") {
      return state;
    }
    if (!event.usage) return state;
    const { usage } = event;
    return {
      output: state.output + usage.output,
      input: state.input + usage.input,
      cacheRead: state.cacheRead + usage.cacheRead,
      cacheCreation: state.cacheCreation + usage.cacheCreation,
      latestContext: usage.input + usage.cacheRead + usage.cacheCreation,
      compactions: state.compactions,
      sawAny: true,
    };
  },
  before: liveValue("transcript-stats.usage.before", {
    schema: UsageStateSchema,
    params: TRANSCRIPT_FOLD_PARAMS,
  }),
};

export function usageTotals(state: UsageState): UsageTotals | null {
  if (!state.sawAny) return null;
  const { output, latestContext, input, cacheRead, cacheCreation } = state;
  return {
    output,
    latestContext,
    input,
    cacheRead,
    cacheCreation,
    total: input + cacheRead + cacheCreation + output,
    compactions: state.compactions,
  };
}
