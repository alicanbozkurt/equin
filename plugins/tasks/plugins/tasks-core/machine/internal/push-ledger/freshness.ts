/**
 * The guarantee: `pushes` covers `main` as this backend last observed it.
 *
 * The ledger has two halves, the same shape `infra/corpus-index` uses for
 * file-derived indexes. The PUSH half is the in-process ref reaction — it runs in
 * every backend the instant `refs/heads/main` moves, with nothing queued in
 * between. The PULL half is this: the reads that could otherwise observe an
 * incomplete ledger re-derive it first.
 *
 * The pull half is what makes the push half optional, and that is the point. A
 * reaction that is skipped (backend down), lost (a missed watcher event) or that
 * throws costs latency, never correctness — so the fact does not depend on any
 * background worker's liveness. That dependency is what left landed work reading
 * as unfinished and, through `task_blocking_v`, kept dependent tasks from
 * launching.
 */
import {
  containsCommit,
  runGit,
} from "@plugins/primitives/plugins/commit-list/server";
import { ensureMainWorktreeRoot } from "@plugins/infra/plugins/worktree/server";
import { lastKnownMainSha } from "@plugins/infra/plugins/git/plugins/git-watcher/server";
import { withHeavyReadSlot } from "@plugins/infra/plugins/host/plugins/host-read-pool/server";
import { createSignedMemo } from "@plugins/infra/plugins/git/plugins/git-read-cache/server";
import { attributionGeneration } from "../../../server/internal/push-ledger/attribution";
import {
  reconcileFromCovered,
  reconcilePushLedger,
  reofferDeferred,
  type CoveredRun,
  type ReconcileResult,
  type ReconcileRun,
} from "./reconcile";

// The ledger is one global projection of one ref, so the memo has one key. (The
// memo is keyed per-worktree for its usual git-state callers; here the "state"
// being fingerprinted is `main`, which every backend shares.)
const LEDGER_KEY = "pushes";

/**
 * Which `main` tip the ledger must cover: `"watched"` — as this host's ref
 * watcher last heard it (a `Map` read; what a read path and the ref reaction
 * want, since the watcher's next advance re-runs them) — `"git"`, as git
 * holds it now (one `rev-parse`; what a write whose derived status reads the
 * ledger at once wants — see `PushLedgerImpl.ensureCurrent`) — or `{ sha }`,
 * a tip the caller has just read from git itself (`PushLedgerImpl.ensureCovers`).
 */
export type LedgerTip = "watched" | "git" | { readonly sha: string };

/**
 * The cheap, ungated fingerprint: `main`'s tip. The watcher tracks
 * `refs/heads/main` in EVERY backend (only the durable `emit` is main-gated), so
 * a `"watched"` read is normally a `Map` read. The `rev-parse` fallback covers
 * the window before the watcher has seeded — `lastKnownMainSha()` returning
 * null means "not seeded", never "main unchanged".
 */
async function mainTip(tip: LedgerTip): Promise<string> {
  if (typeof tip === "object") return tip.sha;
  const known = tip === "watched" ? lastKnownMainSha() : null;
  if (known) return known;
  const root = await ensureMainWorktreeRoot();
  return (await runGit(["rev-parse", "refs/heads/main"], root)).trim();
}

/**
 * The memo's fingerprint, over BOTH of the reconcile's inputs: `main`'s history
 * (the tip, resolved once by the caller) and this database's attributable
 * conversation set (see ./attribution.ts).
 *
 * A signature over the tip alone is not a fingerprint of the compute — it is a
 * fingerprint of half of it, and the memo's contract is the whole. That half was
 * what left an adoption's commit deferred: the conversation row that made it
 * attributable arrived, the tip had not moved, so the memo answered from cache
 * and the ledger stayed incomplete until some unrelated push advanced `main`.
 */
function ledgerSignature(tip: string): string {
  return `${tip}:${attributionGeneration()}`;
}

/**
 * The last re-derivation: the tip it covered and the commits it left deferred.
 * A miss pays for the input that moved, never for a month of history it
 * already covered: a new tip reads only the commits `main` gained since
 * (`tip ^last.tip`, plus these deferred re-offered —
 * `reconcileFromCovered` says why that is exact), a new attribution
 * generation over the SAME tip only re-offers these commits (three indexed
 * reads, no git — `reofferDeferred`). Only this process's first run (boot, or
 * after a failed run) walks the whole window, under a heavy-read slot.
 *
 * The tip half: every `main` advance used to re-walk the window (2,342
 * commits, 0.5–2 s under load on Dec 1), on the path of every reader racing
 * the advance — attempt-work's loader then pulled the ledger first, so each
 * push held its deliveries 1.0–3.5 s (report-1796066104-czqzoe; that pull is
 * gone too — it could not change the load it held). The generation
 * half: a conversation is inserted at every agent launch (13–16/h on main, Nov 30),
 * against a few `main` advances an hour, and the advances are re-derived by the
 * ref reaction off the read path — so before this split nearly every miss a
 * reader paid was a full walk for an attribution change
 * (report-1796054426-8x6g2u: attempt-work opens waiting 0.8–1.0 s on it).
 *
 * Written only by the memo's compute, which runs one at a time for the one
 * key (overlapping computes are only possible across signatures — see the
 * compute); a throw leaves it null, so the next miss walks the whole window.
 */
let lastRun: CoveredRun | null = null;

function fullWalk(tip: string): Promise<ReconcileRun> {
  return withHeavyReadSlot(() => reconcilePushLedger(tip));
}

// The incremental read is exact only over history `last.tip` is part of. `main`
// only fast-forwards, so this is a ~10 ms confirmation; were it ever rewound,
// the last run's deferred commits could name commits no longer on `main`, so
// the walk starts over instead.
async function advanceFrom(
  tip: string,
  last: CoveredRun,
): Promise<ReconcileRun> {
  const root = await ensureMainWorktreeRoot();
  return (await containsCommit(tip, last.tip, root)) === true
    ? reconcileFromCovered(tip, last)
    : fullWalk(tip);
}

// A signature hit short-circuits before any heavy slot is acquired, concurrent
// callers collapse onto one execution, and — the part that matters here — the
// memo caches only on success. A reconcile that throws leaves the covered
// signature unadvanced, so the next call retries rather than inheriting a
// half-applied walk as settled truth.
//
// The input is the resolved tip, so the walk reads exactly the sha its
// signature names. Every caller's tip shares ONE entry: an entry signed on the
// git tip is exactly as covering as one signed on the watched tip when they
// agree — and when they do not, the stale one misses and re-runs a reconcile
// that inserts nothing.
const ledgerMemo = createSignedMemo<ReconcileResult, string>({
  name: "push-ledger",
  signature: async (_key, tip) => ledgerSignature(tip),
  compute: async (_key, tip) => {
    const last = lastRun;
    let run: ReconcileRun;
    try {
      run =
        last === null
          ? await fullWalk(tip)
          : last.tip === tip
            ? await reofferDeferred(last.deferred)
            : await advanceFrom(tip, last);
    } catch (err) {
      // A partial run only ADDED valid rows, so `last` would still be a true
      // claim — but the throw may be about `last` itself (its tip no longer
      // readable), so the next miss assumes nothing and walks the window.
      lastRun = null;
      throw err;
    }
    // Overlapping computes (a new tip or generation mid-run) each write a
    // pair they proved; whichever lands last is still a valid starting
    // point — a later `tip ^olderTip` reads a superset.
    lastRun = { tip, deferred: run.deferred };
    return run.result;
  },
});

/**
 * Guarantee the ledger covers `main`'s current tip, then return what the last
 * re-derivation did.
 *
 * Free when neither `main` nor this database's conversation set has moved since
 * the last one — which, with the ref reaction running, is the overwhelmingly
 * common case; a conversation set that moved alone costs a few indexed reads.
 * Throws when git or the database is unreadable: a caller must never be handed
 * a ledger that silently failed to catch up.
 */
export async function ensurePushLedgerFresh(
  tip: LedgerTip,
): Promise<ReconcileResult> {
  return ledgerMemo.get(LEDGER_KEY, { input: await mainTip(tip) });
}
