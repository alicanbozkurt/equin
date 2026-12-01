import { inArray, sql } from "drizzle-orm";
import { sha256Hex } from "@plugins/packages/plugins/string-hash/core";
import type { TestRunRecord } from "@plugins/framework/plugins/cli/plugins/test/plugins/record/core";
import type { Db } from "@plugins/database/server";
import { chunked, type DbExec } from "./db-exec";
import { recomputeFileStatus } from "./recompute";
import {
  _testCaseFailures,
  _testCaseTimings,
  _testFileDaily,
  _testFileResults,
  _testRuns,
} from "./tables";

const CHUNK = 500;

/** Which of `opIds` are already ingested (their run row exists). */
export async function ingestedOpIds(
  db: Db,
  opIds: readonly string[],
): Promise<Set<string>> {
  const out = new Set<string>();
  for (const c of chunked(opIds, CHUNK)) {
    const rows = await db
      .select({ opId: _testRuns.opId })
      .from(_testRuns)
      .where(inArray(_testRuns.opId, c));
    for (const r of rows) out.add(r.opId);
  }
  return out;
}

/**
 * Ingest one harvest record in one transaction: the run, its per-file
 * results, its failing cases (each `ON CONFLICT DO NOTHING`: a record ingested
 * twice — two passes racing, a fork that already holds main's — changes
 * nothing), its files' day rows, an own run's case timings, then the status
 * of the files it ran. The day rows and case timings are written only once the
 * run row was new, so a second ingest never counts a run twice. Answers
 * whether it was new.
 */
export async function ingestRunRecord(
  db: Db,
  record: TestRunRecord,
  /** This checkout's namespace (`recomputeFileStatus`'s own runs). */
  ownSlug: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const finishedAt = new Date(record.finishedAt);
    const inserted = await tx
      .insert(_testRuns)
      .values({
        opId: record.opId,
        slug: record.slug,
        origin: record.origin,
        scope: record.scope,
        repo: record.repo,
        headSha: record.head,
        treeHash: record.treeHash,
        startedAt: new Date(record.startedAt),
        finishedAt,
        digestVersion: record.digestVersion,
        runners: record.runners,
        fileCount: record.files.length,
        failedCount: record.files.filter((f) => f.outcome !== "passed").length,
      })
      .onConflictDoNothing()
      .returning({ opId: _testRuns.opId });
    if (inserted.length === 0) return false;
    for (const c of chunked(record.files, CHUNK))
      await tx
        .insert(_testFileResults)
        .values(
          c.map((f) => ({
            id: `${record.opId}:${f.path}`,
            opId: record.opId,
            path: f.path,
            runner: f.runner,
            digest: f.digest,
            outcome: f.outcome,
            cases: f.cases,
            failedCases: f.failedCases,
            durationMs: f.durationMs,
            finishedAt,
            origin: record.origin,
            slug: record.slug,
          })),
        )
        .onConflictDoNothing();
    for (const c of chunked(record.failures, CHUNK))
      await tx
        .insert(_testCaseFailures)
        .values(
          c.map((f) => ({
            // A case id is the file's describe path: long, so the key is its hash.
            id: sha256Hex(`${record.opId}\0${f.path}\0${f.caseId}`),
            opId: record.opId,
            path: f.path,
            caseId: f.caseId,
            message: f.message,
            detail: f.detail,
          })),
        )
        .onConflictDoNothing();
    await upsertFileDays(tx, record, finishedAt);
    if (record.slug === ownSlug)
      await replaceCaseTimings(tx, record, finishedAt);
    await recomputeFileStatus(
      tx,
      record.files.map((f) => f.path),
      ownSlug,
    );
    return true;
  });
}

/** The UTC day `at` falls in, as its start and its `YYYY-MM-DD`. */
function utcDay(at: Date): { start: Date; key: string } {
  const key = at.toISOString().slice(0, 10);
  return { start: new Date(`${key}T00:00:00.000Z`), key };
}

/** Each file's run added to its `test_file_daily` row for the run's UTC day. */
async function upsertFileDays(
  tx: DbExec,
  record: TestRunRecord,
  finishedAt: Date,
): Promise<void> {
  const day = utcDay(finishedAt);
  const t = _testFileDaily;
  for (const c of chunked(record.files, CHUNK))
    await tx
      .insert(t)
      .values(
        c.map((f) => {
          const passed = f.outcome === "passed";
          return {
            id: `${day.key}:${f.path}`,
            path: f.path,
            day: day.start,
            runs: 1,
            passed: passed ? 1 : 0,
            failed: passed ? 0 : 1,
            minMs: passed ? f.durationMs : null,
            maxMs: passed ? f.durationMs : null,
            sumMs: passed ? f.durationMs : null,
          };
        }),
      )
      .onConflictDoUpdate({
        target: t.id,
        // LEAST / GREATEST skip a null; a sum starts from the first pass.
        set: {
          runs: sql`${t.runs} + excluded.runs`,
          passed: sql`${t.passed} + excluded.passed`,
          failed: sql`${t.failed} + excluded.failed`,
          minMs: sql`LEAST(${t.minMs}, excluded.min_ms)`,
          maxMs: sql`GREATEST(${t.maxMs}, excluded.max_ms)`,
          sumMs: sql`CASE WHEN excluded.sum_ms IS NULL THEN ${t.sumMs} ELSE COALESCE(${t.sumMs}, 0) + excluded.sum_ms END`,
        },
      });
}

/**
 * An own run's case timings: each file that ran (passed or failed) has its
 * rows replaced by the slowest cases this run kept. A file that did not load
 * ran no case, and a v1 record kept none — their rows stay.
 */
async function replaceCaseTimings(
  tx: DbExec,
  record: TestRunRecord,
  ranAt: Date,
): Promise<void> {
  const ran = record.files.filter(
    (f) => f.outcome !== "not-loaded" && f.slowCases !== null,
  );
  for (const c of chunked(ran, CHUNK)) {
    await tx.delete(_testCaseTimings).where(
      inArray(
        _testCaseTimings.path,
        c.map((f) => f.path),
      ),
    );
    const rows = c.flatMap((f) =>
      (f.slowCases ?? []).map((k) => ({
        id: sha256Hex(`${f.path}\0${k.caseId}`),
        path: f.path,
        caseId: k.caseId,
        outcome: k.outcome,
        durationMs: k.durationMs,
        opId: record.opId,
        digest: f.digest,
        ranAt,
      })),
    );
    for (const r of chunked(rows, CHUNK))
      // Two cases of one file can share an id only if they share a name; the
      // first (the slower) is kept.
      await tx.insert(_testCaseTimings).values(r).onConflictDoNothing();
  }
}
