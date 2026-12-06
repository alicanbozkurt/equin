import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { executeRows } from "@plugins/database/plugins/sql-rows/core";
import {
  MIRROR_PAGE_MAX_BYTES,
  MIRROR_PAGE_MAX_ROWS,
  type MirrorKeyedRow,
  type MirrorPk,
} from "@plugins/database/plugins/table-mirror/core";
import type { ReplicaTx } from "./exec";
import { tableMirrorStaged } from "./tables";

// A schema replica's staged pages (`table_mirror_staged`): what a pass has
// read but readers must not see yet. Written per page, applied to the copy
// once, in the step that ends the pass (pull.ts, "A pass is one source
// moment").

/** One table's part of a page, as the engine hands it to a sink. */
export interface StagedBatch {
  table: string;
  upserts: readonly MirrorKeyedRow[];
  deletes: readonly MirrorPk[];
}

/** Rows per INSERT: 6 parameters a row, under Postgres's 65 535. */
const STAGE_CHUNK = 5_000;

/**
 * Stage a page: one row per key, the latest delivery replacing an earlier
 * one (a later page reads a later snapshot, so its version is the newer).
 */
export async function stageBatch(
  tx: ReplicaTx,
  replicaId: string,
  batch: readonly StagedBatch[],
): Promise<void> {
  const values = batch.flatMap((b) => [
    ...b.deletes.map((pk) => ({
      replicaId,
      tbl: b.table,
      pk,
      deleted: true,
      h: null,
      row: null,
    })),
    ...b.upserts.map((u) => ({
      replicaId,
      tbl: b.table,
      pk: u.pk,
      deleted: false,
      h: u.h,
      row: u.row,
    })),
  ]);
  for (let i = 0; i < values.length; i += STAGE_CHUNK) {
    await tx
      .insert(tableMirrorStaged)
      .values(values.slice(i, i + STAGE_CHUNK))
      .onConflictDoUpdate({
        target: [
          tableMirrorStaged.replicaId,
          tableMirrorStaged.tbl,
          tableMirrorStaged.pk,
        ],
        set: {
          deleted: sql`excluded.deleted`,
          h: sql`excluded.h`,
          row: sql`excluded.row`,
        },
      });
  }
}

/** Whether the replica holds staged changes. */
export async function hasStaged(
  tx: ReplicaTx,
  replicaId: string,
): Promise<boolean> {
  const [row] = await tx
    .select({ replicaId: tableMirrorStaged.replicaId })
    .from(tableMirrorStaged)
    .where(eq(tableMirrorStaged.replicaId, replicaId))
    .limit(1);
  return row !== undefined;
}

/** Drop every staged change: the pass they belong to starts over. */
export async function clearStaged(
  tx: ReplicaTx,
  replicaId: string,
): Promise<void> {
  await tx
    .delete(tableMirrorStaged)
    .where(eq(tableMirrorStaged.replicaId, replicaId));
}

const StagedRowSchema = z.object({
  pk: z.record(z.string(), z.unknown()),
  deleted: z.boolean(),
  h: z.string().nullable(),
  row: z.string().nullable(),
});

/**
 * Hand every staged change to `apply`, table by table in `tables` order, in
 * chunks of at most a page's rows and bytes (the first row always taken) —
 * so memory stays a page's whatever the pass held — then clear the staging.
 * The caller's transaction makes the whole of it one commit.
 */
export async function flushStaged(
  tx: ReplicaTx,
  replicaId: string,
  tables: readonly string[],
  apply: (batch: StagedBatch) => Promise<void>,
): Promise<void> {
  for (const table of tables) {
    let after: MirrorPk | null = null;
    for (;;) {
      const afterClause: ReturnType<typeof sql> =
        after === null
          ? sql``
          : sql` AND s.pk > ${JSON.stringify(after)}::jsonb`;
      const rows = await executeRows(tx, {
        query: sql`
          SELECT q.pk, q.deleted, q.h, q.row FROM (
            SELECT p.*,
              row_number() OVER w AS rn,
              sum(coalesce(octet_length(p.row), 0)) OVER w AS running
            FROM (
              SELECT s.pk, s.deleted, s.h, s.row FROM table_mirror_staged s
              WHERE s.replica_id = ${replicaId} AND s.tbl = ${table}${afterClause}
              ORDER BY s.pk LIMIT ${MIRROR_PAGE_MAX_ROWS}
            ) p
            WINDOW w AS (ORDER BY p.pk ROWS UNBOUNDED PRECEDING)
          ) q
          WHERE q.rn = 1 OR q.running <= ${MIRROR_PAGE_MAX_BYTES}
          ORDER BY q.rn`,
        row: StagedRowSchema,
        label: "table-mirror: staged changes",
      });
      if (rows.length === 0) break;
      const upserts: MirrorKeyedRow[] = [];
      const deletes: MirrorPk[] = [];
      for (const r of rows) {
        if (r.deleted) deletes.push(r.pk);
        else if (r.h === null || r.row === null) {
          throw new Error(
            `table-mirror: staged upsert ${table} ${JSON.stringify(r.pk)} of replica ${replicaId} has no row`,
          );
        } else upserts.push({ pk: r.pk, h: r.h, row: r.row });
      }
      await apply({ table, upserts, deletes });
      after = rows.at(-1)!.pk;
    }
  }
  await clearStaged(tx, replicaId);
}
