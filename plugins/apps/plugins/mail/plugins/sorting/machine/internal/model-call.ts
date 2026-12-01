import { runClaudePrint } from "@plugins/infra/plugins/claude-cli/server";
import type { BatchItem } from "../../server/internal/stage2";
import {
  ModelAnswerSchema,
  systemPrompt,
  userPrompt,
  type ModelAnswer,
} from "../../server/internal/model-input";

/** One call's ceiling: up to 8 messages of ~2.5k tokens in, a JSON answer out. */
export const MODEL_TIMEOUT_MS = 120_000;

/**
 * One model call over a batch (Mail v2 design §1, "The model call"): Haiku,
 * no tools, the answer schema-checked (`ClaudeOutputError` when it does not
 * fit). The drain (`mail-sorting.model`, which waits out a usage limit
 * around it) and the sorting check's replay (design §5) make this same
 * call, so a replay measures the prompt the drain sends.
 */
export function callModel(
  items: readonly BatchItem[],
  sourceName = "mail-sorting",
): Promise<ModelAnswer> {
  return runClaudePrint({
    tier: "haiku",
    system: systemPrompt(),
    prompt: userPrompt(items.map((i) => i.message)),
    output: ModelAnswerSchema,
    timeoutMs: MODEL_TIMEOUT_MS,
    source: {
      name: sourceName,
      context: {
        messages: items.length,
        threads: [...new Set(items.map((i) => i.sort.threadId))],
      },
    },
  });
}
