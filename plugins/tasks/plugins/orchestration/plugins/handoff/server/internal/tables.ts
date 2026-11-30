import { sql } from "drizzle-orm";
import { boolean, pgTable, text, timestamp, index } from "drizzle-orm/pg-core";
import { parsedText } from "@plugins/database/plugins/sql-column/server";
import { StoredModelChoiceSchema } from "@plugins/conversations/plugins/model-provider/core";
import { _tasks } from "@plugins/tasks/plugins/tasks-core/server";

/**
 * A task's hand-off to the task that continues its work (`handoff`): what the
 * ending conversation wrote for its successor, keyed by the task it ends (the
 * root its mandate is stated on). Pending while `consumedAt` is null — the
 * successor's launch takes it into its brief and stamps `toTaskId`. Kept
 * afterwards: which task handed what to which — the chain a continuation
 * walks back to its first task's brief.
 */
export const _taskHandoffs = pgTable(
  "task_handoffs",
  {
    fromTaskId: text("from_task_id")
      .primaryKey()
      .references(() => _tasks.id, { onDelete: "cascade" }),
    /** The conversation that handed off — the successor task's author. Null
     * on hand-offs recorded before it was kept. */
    fromConversationId: text("from_conversation_id"),
    /** What the ending conversation wrote for the next one. */
    handoff: text("handoff").notNull(),
    /** Whether the ended task's open children move under the successor —
     * only when the user asked for it; otherwise its tree starts empty. */
    moveOpenTasks: boolean("move_open_tasks").notNull().default(false),
    /** The model the successor launches with; null = the default. */
    model: parsedText("model", StoredModelChoiceSchema),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    /** The task that took it. */
    toTaskId: text("to_task_id").references(() => _tasks.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    // The chain walk (a continuation's first task): by the task it led to.
    index("task_handoffs_to_task_idx")
      .on(t.toTaskId)
      .where(sql`${t.toTaskId} IS NOT NULL`),
  ],
);
