import { isNull, sql } from "drizzle-orm";
import { db } from "@plugins/database/server";
import type { ModelChoice } from "@plugins/conversations/plugins/model-provider/core";
import { _taskHandoffs } from "./tables";

const h = _taskHandoffs;

/**
 * Record (or rewrite, while not yet taken) the hand-off of `fromTaskId`: its
 * successor's launch takes it. Written by the `handoff` tool once its exit is
 * allowed, right before the conversation closes.
 */
export async function recordHandoff(row: {
  fromTaskId: string;
  fromConversationId: string;
  handoff: string;
  moveOpenTasks: boolean;
  model: ModelChoice | null;
}): Promise<void> {
  await db
    .insert(h)
    .values(row)
    .onConflictDoUpdate({
      target: h.fromTaskId,
      set: {
        fromConversationId: row.fromConversationId,
        handoff: row.handoff,
        moveOpenTasks: row.moveOpenTasks,
        model: row.model,
        createdAt: sql`now()`,
      },
      setWhere: isNull(h.consumedAt),
    });
}
