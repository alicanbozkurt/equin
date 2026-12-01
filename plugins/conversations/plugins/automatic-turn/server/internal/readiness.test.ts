/**
 * The automatic-turn readiness against the REAL worktree DB, inside
 * rolled-back transactions (`worktreeDbScenario`), with the PendingTurn
 * collection passed in: held while busy, while waiting on the user, while
 * another plugin's turn is pending — never by the sender's own — else ready.
 *
 * Run: `./equin test plugins/conversations/plugins/automatic-turn`.
 */
import { describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import {
  worktreeDbScenario,
  type DbExecutor,
} from "@plugins/database/plugins/db-test-fixture/plugins/worktree-db/server/testing";
import { FALLBACK_MODEL } from "@plugins/conversations/plugins/model-provider/core";
import { turnIdKind } from "@plugins/conversations/plugins/turn-ledger/core";
import { comingOn } from "./coming";
import { readinessOn } from "./readiness";
import type { PendingTurnEntry } from "./registry";

let seq = 0;
const uid = (k: string) => `at${k}-${Date.now()}-${++seq}`;

async function conversation(
  tx: DbExecutor,
  status: string,
  waitingFor: string | null = null,
): Promise<string> {
  const taskId = uid("task");
  const attemptId = uid("att");
  const id = uid("conv");
  await tx.execute(sql`
    INSERT INTO tasks (id, cluster_id, title, title_auto, rank, folder_id, created_at, updated_at, mandate_ref, author_kind)
    VALUES (${taskId}, ${taskId}, 'T', true, ${taskId}, NULL, now(), now(), 'interactive', 'human')
  `);
  await tx.execute(sql`
    INSERT INTO attempts (id, task_id, worktree_path)
    VALUES (${attemptId}, ${taskId}, ${`/tmp/${attemptId}`})
  `);
  await tx.execute(sql`
    INSERT INTO conversations (id, attempt_id, status, waiting_for, runtime, model, launch_cause)
    VALUES (${id}, ${attemptId}, ${status}, ${waitingFor}, 'sdk', ${FALLBACK_MODEL}, 'direct')
  `);
  return id;
}

/** A PendingTurn contributor whose pending set the test controls. */
function pendingEntry(id: string, pendingFor: Set<string>): PendingTurnEntry {
  return {
    id,
    pending: async (conversationId) => pendingFor.has(conversationId),
  };
}

describe("automatic-turn readiness", () => {
  test("busy, waiting on the user, or not found: held / not-found", async () => {
    const got = await worktreeDbScenario(async (tx) => {
      const working = await conversation(tx, "working");
      const starting = await conversation(tx, "starting");
      const asking = await conversation(tx, "waiting", "question");
      return {
        working: await readinessOn(tx, working, [], undefined),
        starting: await readinessOn(tx, starting, [], undefined),
        asking: await readinessOn(tx, asking, [], undefined),
        missing: await readinessOn(tx, uid("nope"), [], undefined),
      };
    });
    expect(got.working).toEqual({ kind: "held", reason: "busy" });
    expect(got.starting).toEqual({ kind: "held", reason: "busy" });
    expect(got.asking).toEqual({ kind: "held", reason: "waiting-for" });
    expect(got.missing).toEqual({ kind: "not-found" });
  });

  test("a stopped conversation (gone / done) is held: no automatic turn resumes it", async () => {
    const got = await worktreeDbScenario(async (tx) => {
      const gone = await conversation(tx, "gone");
      const done = await conversation(tx, "done");
      return {
        gone: await readinessOn(tx, gone, [], undefined),
        done: await readinessOn(tx, done, [], undefined),
      };
    });
    expect(got.gone).toEqual({
      kind: "held",
      reason: "stopped",
      status: "gone",
    });
    expect(got.done).toEqual({
      kind: "held",
      reason: "stopped",
      status: "done",
    });
  });

  test("another plugin's pending turn holds every other sender, not its own", async () => {
    const pendingFor = new Set<string>();
    const mine = pendingEntry("mine", pendingFor);
    const quiet = pendingEntry("quiet", new Set());
    const got = await worktreeDbScenario(async (tx) => {
      const idle = await conversation(tx, "waiting");
      const entries = [quiet, mine];
      const before = await readinessOn(tx, idle, entries, undefined);
      pendingFor.add(idle);
      const other = await readinessOn(tx, idle, entries, undefined);
      const own = await readinessOn(tx, idle, entries, mine);
      pendingFor.delete(idle);
      const after = await readinessOn(tx, idle, entries, undefined);
      return { before, other, own, after };
    });
    expect(got.before).toEqual({ kind: "ready" });
    expect(got.other).toEqual({
      kind: "held",
      reason: "pending-turn",
      by: "mine",
    });
    expect(got.own).toEqual({ kind: "ready" });
    expect(got.after).toEqual({ kind: "ready" });
  });

  test("an idle agent a turn is about to reach: a pending turn or one typed and not started — never while busy, stopped or waiting on someone", async () => {
    const pendingFor = new Set<string>();
    const entries = [pendingEntry("compact", pendingFor)];
    const got = await worktreeDbScenario(async (tx) => {
      const idle = await conversation(tx, "waiting");
      const typed = async (conversationId: string) => {
        await tx.execute(sql`
          INSERT INTO conversation_turns (id, conversation_id, kind, text, typed_text, state)
          VALUES (${turnIdKind.mint()}, ${conversationId}, 'event', 'next', 'next', 'typed')`);
      };
      const atRest = await comingOn(tx, idle, entries);
      pendingFor.add(idle);
      const pending = await comingOn(tx, idle, entries);
      pendingFor.delete(idle);
      await typed(idle);
      const inFlight = await comingOn(tx, idle, entries);

      const stuck = await conversation(tx, "waiting", "stuck-turn");
      await typed(stuck);
      const gone = await conversation(tx, "gone");
      pendingFor.add(gone);
      const working = await conversation(tx, "working");
      pendingFor.add(working);
      return {
        atRest,
        pending,
        inFlight,
        stuck: await comingOn(tx, stuck, entries),
        gone: await comingOn(tx, gone, entries),
        working: await comingOn(tx, working, entries),
        missing: await comingOn(tx, uid("nope"), entries),
      };
    });
    expect(got).toEqual({
      atRest: false,
      pending: true,
      inFlight: true,
      stuck: false,
      gone: false,
      working: false,
      missing: false,
    });
  });
});
