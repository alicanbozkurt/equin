/**
 * Taking a hand-off against the REAL worktree DB, inside rolled-back
 * transactions: the ended task's open children move under the successor only
 * when asked, settled ones stay, the hand-off is consumed (so no second
 * launch takes it), and a chain walks back to its first task.
 *
 * Run: `./equin test plugins/tasks/plugins/orchestration/plugins/handoff`.
 */
import { describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import {
  worktreeDbScenario,
  type DbExecutor,
} from "@plugins/database/plugins/db-test-fixture/plugins/worktree-db/server/testing";
import {
  chainOriginOf,
  consumeHandoff,
  handoffBrief,
  pendingHandoffOf,
} from "./take";

let seq = 0;
const uid = (k: string) => `${k}-ho${Date.now()}-${++seq}`;

async function task(
  tx: DbExecutor,
  opts: { folderId: string | null; mandate: string | null; dropped?: boolean },
): Promise<string> {
  const id = uid("task");
  await tx.execute(sql`
    INSERT INTO tasks (id, cluster_id, title, title_auto, rank, folder_id, created_at, updated_at, mandate_ref, author_kind, dropped_at)
    VALUES (${id}, ${opts.folderId ?? id}, 'T', true, ${id}, ${opts.folderId}, now(), now(), ${opts.mandate}, 'human', ${opts.dropped ? new Date() : null})
  `);
  return id;
}

const root = (tx: DbExecutor) =>
  task(tx, { folderId: null, mandate: "supervisor" });

describe("handoff: pendingHandoffOf / consumeHandoff", () => {
  test("leaves the ended task's tasks in its tree unless asked to move them", async () => {
    const got = await worktreeDbScenario(async (tx) => {
      const oldRoot = await root(tx);
      const open = await task(tx, { folderId: oldRoot, mandate: null });
      const newRoot = await root(tx);
      await tx.execute(sql`
        INSERT INTO task_handoffs (from_task_id, handoff)
        VALUES (${oldRoot}, 'Watch the deploy.')`);
      const taken = await pendingHandoffOf(oldRoot, tx);
      if (taken === null) throw new Error("expected a pending hand-off");
      await consumeHandoff(taken, newRoot, tx, []);
      const [row] = (
        await tx.execute<{ folder: string | null }>(
          sql`SELECT folder_id AS folder FROM tasks WHERE id = ${open}`,
        )
      ).rows;
      return { oldRoot, taken, folder: row?.folder };
    });
    expect(got.taken.moved).toEqual([]);
    expect(got.folder).toBe(got.oldRoot);
    expect(handoffBrief(got.taken)).toContain(`under ${got.oldRoot}`);
  });

  test("with move_open_tasks, moves the open children under the successor and consumes the note", async () => {
    const got = await worktreeDbScenario(async (tx) => {
      const oldRoot = await root(tx);
      const open = await task(tx, { folderId: oldRoot, mandate: null });
      const settled = await task(tx, {
        folderId: oldRoot,
        mandate: null,
        dropped: true,
      });
      const newRoot = await root(tx);
      await tx.execute(sql`
        INSERT INTO task_handoffs (from_task_id, handoff, move_open_tasks)
        VALUES (${oldRoot}, 'Watch the deploy.', true)`);
      const taken = await pendingHandoffOf(oldRoot, tx);
      if (taken === null) throw new Error("expected a pending hand-off");
      await consumeHandoff(taken, newRoot, tx, []);
      const folders = (
        await tx.execute<{ id: string; folder: string | null }>(
          sql`SELECT id, folder_id AS folder FROM tasks WHERE id IN (${open}, ${settled})`,
        )
      ).rows;
      const again = await pendingHandoffOf(oldRoot, tx);
      const [row] = (
        await tx.execute<{ to: string | null }>(
          sql`SELECT to_task_id AS to FROM task_handoffs WHERE from_task_id = ${oldRoot}`,
        )
      ).rows;
      return { oldRoot, newRoot, open, settled, taken, folders, again, row };
    });
    expect(got.taken.moved).toEqual([got.open]);
    expect(
      Object.fromEntries(got.folders.map((f) => [f.id, f.folder])),
    ).toEqual({
      [got.open]: got.newRoot,
      [got.settled]: got.oldRoot,
    });
    expect(got.again).toBeNull();
    expect(got.row?.to).toBe(got.newRoot);
    expect(handoffBrief(got.taken)).toContain("Watch the deploy.");
  });

  test("a chain walks back to its first task", async () => {
    const got = await worktreeDbScenario(async (tx) => {
      const a = await root(tx);
      const b = await root(tx);
      const c = await root(tx);
      await tx.execute(sql`
        INSERT INTO task_handoffs (from_task_id, handoff, consumed_at, to_task_id)
        VALUES (${a}, 'a→b', now(), ${b}), (${b}, 'b→c', now(), ${c})`);
      return {
        a,
        fromC: await chainOriginOf(c, tx),
        fromA: await chainOriginOf(a, tx),
      };
    });
    expect(got.fromC).toBe(got.a);
    expect(got.fromA).toBe(got.a);
  });
});
