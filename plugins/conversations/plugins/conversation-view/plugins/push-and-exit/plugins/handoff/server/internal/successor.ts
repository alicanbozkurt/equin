import { defineServerContribution } from "@plugins/framework/plugins/server-core/core";
import type { ModelChoice } from "@plugins/conversations/plugins/model-provider/core";

/** What the `handoff` tool was called with. */
export interface HandoffInput {
  /** The ending conversation's note for its successor (markdown). */
  handoff: string;
  /** Whether its open tasks move under the successor — only a successor
   * that starts somewhere else has anywhere to move them. */
  moveOpenTasks: boolean;
  /** The model the successor launches with; null = the default. */
  model: ModelChoice | null;
}

/** A successor that takes a conversation's hand-off. */
export interface HandoffClaim {
  /** Writes the hand-off for the successor to take. Runs only once every
   * exit precondition passed, right before the conversation is closed. */
  record: (input: HandoffInput) => Promise<void>;
}

/**
 * Where a hand-off goes when the next conversation is not simply a fresh one
 * on the same task (`handoff`'s default): a supervisor role launches its next
 * session as a new root task. `claim` answers `null` for a conversation it
 * has nothing to do with. At most one successor may claim a conversation.
 */
export interface HandoffSuccessorEntry {
  /** Unique (diagnostics). */
  id: string;
  claim: (conversationId: string) => Promise<HandoffClaim | null>;
}

const SuccessorToken = defineServerContribution<HandoffSuccessorEntry>(
  "orchestrationHandoffSuccessor",
  { docLabel: (s) => s.id },
);

/** Registers a successor — `Handoff.Successor({ id, claim })`. */
export const Handoff = { Successor: SuccessorToken };

/**
 * The one successor claiming `conversationId`, or `null` when none does (the
 * hand-off continues in place). Two claims throw: which one runs would be an
 * accident of load order.
 */
export async function claimOf(
  conversationId: string,
  successors: readonly HandoffSuccessorEntry[] = SuccessorToken.getContributions(),
): Promise<HandoffClaim | null> {
  const claims: { id: string; claim: HandoffClaim }[] = [];
  for (const s of successors) {
    const claim = await s.claim(conversationId);
    if (claim !== null) claims.push({ id: s.id, claim });
  }
  if (claims.length > 1)
    throw new Error(
      `Handoff successors ${claims.map((c) => `"${c.id}"`).join(", ")} all claim ${conversationId}; at most one may.`,
    );
  return claims[0]?.claim ?? null;
}
