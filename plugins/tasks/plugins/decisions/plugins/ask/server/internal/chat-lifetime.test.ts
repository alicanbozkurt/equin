/**
 * A decision's side chat goes with its decision, against the REAL worktree DB
 * inside a rolled-back transaction (`worktreeDbScenario`): deleting the asking
 * task deletes its decision (the cascade), and the chat-lifetime trigger
 * deletes the chat's task with it — its attempt and conversation by the tasks
 * cascade, which is what lets the status sweep stop the chat's agent (a
 * runtime lists an agent whose row is gone, and the sweep stops it).
 *
 * Run: `./equin test plugins/tasks/plugins/decisions/plugins/ask`.
 */
import { describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import {
  worktreeDbScenario,
  type DbExecutor,
} from "@plugins/database/plugins/db-test-fixture/plugins/worktree-db/server/testing";
import {
  attemptIdKind,
  conversationIdKind,
  taskIdKind,
} from "@plugins/tasks/plugins/task-ids/core";
import { decisionIdKind } from "@plugins/tasks/plugins/decisions/core";
import { DECISION_ASK_SUBJECT_KIND } from "../../core";

async function task(tx: DbExecutor, title: string): Promise<string> {
  const id = taskIdKind.mint();
  await tx.execute(sql`
    INSERT INTO tasks (id, cluster_id, title, title_auto, rank, folder_id, created_at, updated_at, mandate_ref, author_kind)
    VALUES (${id}, ${id}, ${title}, false, ${id}, NULL, now(), now(), 'interactive', 'human')
  `);
  return id;
}

async function run(tx: DbExecutor, taskId: string): Promise<string> {
  const attemptId = attemptIdKind.mint();
  const conversationId = conversationIdKind.mint();
  await tx.execute(sql`
    INSERT INTO attempts (id, task_id, worktree_path)
    VALUES (${attemptId}, ${taskId}, ${`/tmp/${attemptId}`})
  `);
  await tx.execute(sql`
    INSERT INTO conversations (id, attempt_id, status, runtime, model, launch_cause)
    VALUES (${conversationId}, ${attemptId}, 'waiting', 'sdk', 'opus', 'direct')
  `);
  return conversationId;
}

async function decision(tx: DbExecutor, taskId: string): Promise<string> {
  const id = decisionIdKind.mint();
  await tx.execute(sql`
    INSERT INTO decisions (id, task_id, opened_by_conversation_id, label, state, question, body, options)
    VALUES (${id}, ${taskId}, ${conversationIdKind.mint()}, 'D1', 'decision', 'Which one?', '', '[]'::jsonb)
  `);
  return id;
}

async function chatAbout(tx: DbExecutor, decisionId: string) {
  const taskId = await task(tx, "Ask about D1");
  await tx.execute(sql`
    INSERT INTO tasks_ext_subject (parent_id, subject_kind, subject_id)
    VALUES (${taskId}, ${DECISION_ASK_SUBJECT_KIND}, ${decisionId})
  `);
  return { taskId, conversationId: await run(tx, taskId) };
}

async function exists(
  tx: DbExecutor,
  table: "tasks" | "conversations",
  id: string,
): Promise<boolean> {
  const rows = await tx.execute(
    sql`SELECT 1 FROM ${sql.identifier(table)} WHERE id = ${id}`,
  );
  return rows.rows.length > 0;
}

describe("a decision's side chat lives as long as its decision", () => {
  test("deleting the asking task deletes the chat's task and conversation", async () => {
    await worktreeDbScenario(async (tx) => {
      const asking = await task(tx, "Asking agent");
      const d = await decision(tx, asking);
      const chat = await chatAbout(tx, d);
      // Another decision's chat, and an unrelated subject: untouched.
      const other = await chatAbout(
        tx,
        await decision(tx, await task(tx, "Other")),
      );

      await tx.execute(sql`DELETE FROM tasks WHERE id = ${asking}`);

      expect(await exists(tx, "tasks", chat.taskId)).toBe(false);
      expect(await exists(tx, "conversations", chat.conversationId)).toBe(
        false,
      );
      expect(await exists(tx, "tasks", other.taskId)).toBe(true);
      expect(await exists(tx, "conversations", other.conversationId)).toBe(
        true,
      );
    });
  });

  test("a closed decision keeps its chat (closing ends it, never deletes it)", async () => {
    await worktreeDbScenario(async (tx) => {
      const asking = await task(tx, "Asking agent");
      const d = await decision(tx, asking);
      const chat = await chatAbout(tx, d);
      await tx.execute(
        sql`UPDATE decisions SET state = 'closed', outcome = 'Done.', closed_at = now() WHERE id = ${d}`,
      );
      expect(await exists(tx, "tasks", chat.taskId)).toBe(true);
    });
  });
});
