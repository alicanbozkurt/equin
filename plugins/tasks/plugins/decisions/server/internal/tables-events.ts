import { text } from "drizzle-orm/pg-core";
import { defineTriggerEvent } from "@plugins/infra/plugins/events/server";

export interface DecisionClosedPayload {
  decisionId: string;
  /** The task that asked it (its owner). */
  taskId: string;
  [key: string]: unknown;
}

// Emitted once per close of a decision, in the transaction that closes it:
// `update_decision` with `state: "closed"` (`updateDecision`) and the user's
// answers that close one (`recordAnswers`: a pick or a close to a finished
// agent, "Got it" on an FYI). Not on a reopen — a reopened decision's later
// close emits again. What reacts to it (a side chat about the decision
// ending, …) is the subscriber's: decisions names none. Filterable by
// decisionId.
export const { event: decisionClosed, table: _decisionClosedTriggers } =
  defineTriggerEvent<DecisionClosedPayload>({
    name: "decision.closed",
    filters: {
      decisionId: text("decision_id"),
    },
  });
