import { handOverDecisions } from "@plugins/tasks/plugins/decisions/server";
import { taskIdKind } from "@plugins/tasks/plugins/task-ids/core";
import { Handoff } from "@plugins/tasks/plugins/orchestration/plugins/handoff/server";

/**
 * A hand-off takes the ending task's open decisions along: they move to the
 * successor, so the user's answers reach the agent that now does the work.
 * Why the decisions exit precondition may stand aside for a hand-over
 * (`handedOver`).
 */
export const decisionsCarry = Handoff.Carry({
  id: "decisions",
  async carry(fromTaskId, toTaskId, tx) {
    const labels = await handOverDecisions(
      taskIdKind.key(fromTaskId),
      taskIdKind.key(toTaskId),
      tx,
    );
    return labels.length === 0
      ? null
      : `Its open decisions are yours now (the user's answers come to you): ${labels.join(", ")} — \`list_decisions\` shows them.`;
  },
});
