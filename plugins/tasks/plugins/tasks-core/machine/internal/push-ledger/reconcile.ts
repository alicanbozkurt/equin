/**
 * The `pushes` ledger as a PROJECTION of `main`'s trailer-bearing history.
 *
 * Every row is derivable from git: `./equin push` stamps each commit with
 * the push trailer and (on an attempt's branch) the attempt trailer, the
 * prepare-commit-msg hook adds the conversation trailer, and the pre-push
 * `conversation-trailer` check FAILS a push whose commits name neither (and do
 * not say why) — so an attributable commit on `main` is an enforced invariant,
 * not a convention. `main` is only ever fast-forwarded, so its history is a complete
 * record of what landed.
 *
 * That is what makes this a re-derivation rather than an append: running it twice
 * changes nothing, running it late changes nothing but the time, and it needs
 * neither a queue nor a durable job to be correct. See
 * `research/2026-08-18-global-push-ledger-git-projection.md`.
 *
 * This file is the DB-fed orchestration only. The git read (`read-main.ts`), the
 * attribution rules (`plan.ts`) and the walk bound (`walk-bound.ts`) are DB-free
 * so they can be tested directly.
 */
import { ensureMainWorktreeRoot } from "@plugins/infra/plugins/worktree/server";
import { insertPush } from "../../../server/internal/mutations/pushes";
import { planLedger } from "../../../server/internal/push-ledger/plan";
import { readMainCommits } from "./read-main";
import type { TrailerCommit } from "../../../core";
import { ledgerWalkStart } from "../../../server/internal/push-ledger/walk-bound";
import {
  attemptIdsByConversation,
  existingAttemptIds,
  existingPushShas,
  newestPushCommittedAt,
} from "../../../server/internal/push-ledger/raw-reads";

export interface ReconcileResult {
  /** Trailer-bearing commits the walk considered. */
  scanned: number;
  /** Rows actually inserted. Zero is the steady state, not a failure. */
  inserted: number;
  /** Commits the walk could not attribute. Non-zero is normal in a worktree fork; it is a state, not a failure. */
  deferred: number;
}

/** A reconcile's result, and the commits it left deferred — what an
 * attribution change can make attributable later (see `reofferDeferred`). */
export interface ReconcileRun {
  readonly result: ReconcileResult;
  readonly deferred: readonly TrailerCommit[];
}

/**
 * Re-derive the ledger from `main` at `tip` (a sha the caller read once, so
 * the walk covers exactly the tip its freshness signature names), bounded by
 * a COVERAGE frontier.
 *
 * Two bounds, and the earlier wins: the ledger's own high-water mark minus a day
 * (what a backend that was down for a month must catch up on) and a fixed window
 * back from now (in which a commit this database could not attribute yet is
 * re-offered, because an adoption can make it attributable later). Bounding on
 * insertions alone lost such a commit permanently — `./walk-bound.ts` carries the
 * failure and the horizon policy. The bound is still what keeps this cheap enough
 * to sit on the correctness path rather than in a deferred warm-up: a
 * steady-state run walks a month of commits and inserts nothing, a constant as
 * the repo grows. Only an empty ledger pays for the full history, once.
 *
 * Idempotent at three layers — the sha pre-filter in `planLedger`, `insertPush`'s
 * `onConflictDoNothing`, and the `pushes_sha_unique` index under it. Throws on
 * any git or DB failure; the memo in `freshness.ts` is what turns a throw into
 * "retry on the next read" rather than a half-applied walk cached as settled
 * truth.
 */
export async function reconcilePushLedger(tip: string): Promise<ReconcileRun> {
  const mainRepoRoot = await ensureMainWorktreeRoot();
  const newest = await newestPushCommittedAt();
  const since = ledgerWalkStart(newest, new Date());
  const commits = await readMainCommits(mainRepoRoot, since, tip);
  return planAndInsert(commits);
}

/** What a previous run of this process covered: the tip it walked to and
 * the commits it left deferred. */
export interface CoveredRun {
  readonly tip: string;
  readonly deferred: readonly TrailerCommit[];
}

/**
 * Re-derive the ledger at a NEW tip, from what a run at `covered.tip` left:
 * the commits `main` gained since (`tip ^covered.tip`), plus that run's
 * deferred commits re-offered — inside the same walk window a full walk of
 * `tip` would read.
 *
 * Why it writes what `reconcilePushLedger(tip)` would: a full walk reads the
 * window's commits reachable from `tip`. Those not reachable from
 * `covered.tip` are exactly the new ones read here. Those reachable from it
 * were offered by the covered run (or by the runs it itself extended, back to
 * this process's full walk): each is a row, was deferred (re-offered here —
 * the deferred set carries forward run to run), or fell out of the window
 * (which a full walk drops too: the deferred are filtered by the same
 * `since`). A row leaves `have` only by its attempt's delete cascade —
 * `reofferDeferred` states that argument. Exact only when `covered.tip` is
 * an ancestor of `tip` (a deferred commit of a rewound range is no longer on
 * `main`) — the caller confirms it, and walks the window otherwise.
 *
 * Cost: a `main` advance used to re-walk the whole window — 2,342 commits on
 * Dec 1, 0.65 s of `git log` quiet, 0.5–2 s under load, plus three reads over
 * every sha — on the read path of every reader racing the advance
 * (report-1796066104-czqzoe: attempt-work deliveries 1.0–3.5 s after each
 * main advance). This reads the few commits a push adds: ~25 ms.
 */
export async function reconcileFromCovered(
  tip: string,
  covered: CoveredRun,
): Promise<ReconcileRun> {
  const mainRepoRoot = await ensureMainWorktreeRoot();
  const newest = await newestPushCommittedAt();
  const since = ledgerWalkStart(newest, new Date());
  const added = await readMainCommits(mainRepoRoot, since, tip, covered.tip);
  const addedShas = new Set(added.map((c) => c.sha));
  const stillInWindow = covered.deferred.filter(
    (c) =>
      !addedShas.has(c.sha) &&
      (since === null || c.committedAt.getTime() >= since.getTime()),
  );
  // `planLedger` takes the walk's order, newest first; the deferred come back
  // from it oldest first, so order the union as a walk would hand it.
  return planAndInsert(
    [...added, ...stillInWindow].sort(
      (a, b) => b.committedAt.getTime() - a.committedAt.getTime(),
    ),
  );
}

/**
 * Re-offer the commits a walk of the SAME tip left deferred, after this
 * database's attribution set moved (a conversation inserted or moved) — no git.
 *
 * Why it writes what a full re-walk of the same tip would: the walk would read
 * the same commits (or fewer — its window only moves forward, so a deferred
 * commit is re-offered here a little past the horizon a walk stops at, which
 * only errs towards completeness), and every one it did not defer is either
 * already a row (`have`) or was inserted by that walk; attribution only grows
 * a deferred commit into a row. The one way a covered commit leaves `have` is
 * its row being deleted — by its attempt's delete cascade, which takes the
 * attempt's conversations with it, so the commit is no longer attributable to
 * a walk either. (A conversation MOVED off that attempt first would keep it
 * attributable; `moveConversationToAttempt` has no production caller today,
 * and if it gains one, the ledger rows it strands are its to re-derive.) So
 * re-planning the deferred alone writes the rows a re-walk would — at the cost of three indexed reads over a few dozen ids instead of a
 * month of `git log` (2,251 commits on Nov 30, 0.65–0.9 s under load), which
 * every conversation insert used to put on the next reader's path
 * (report-1796054426-8x6g2u).
 */
export async function reofferDeferred(
  deferred: readonly TrailerCommit[],
): Promise<ReconcileRun> {
  return planAndInsert(deferred);
}

async function planAndInsert(
  commits: readonly TrailerCommit[],
): Promise<ReconcileRun> {
  if (commits.length === 0) {
    return { result: { scanned: 0, inserted: 0, deferred: 0 }, deferred: [] };
  }

  const have = await existingPushShas(commits.map((c) => c.sha));
  const attemptByConversation = await attemptIdsByConversation([
    ...new Set(commits.flatMap((c) => c.conversationId ?? [])),
  ]);
  const liveAttempts = await existingAttemptIds([
    ...new Set([
      ...attemptByConversation.values(),
      ...commits.flatMap((c) => c.attemptId ?? []),
    ]),
  ]);

  const { rows, deferred } = planLedger(commits, {
    have,
    attemptByConversation,
    liveAttempts,
  });

  let inserted = 0;
  for (const row of rows) {
    if (await insertPush(row)) inserted += 1;
  }
  return {
    result: {
      scanned: commits.length,
      inserted,
      deferred: deferred.length,
    },
    deferred,
  };
}
