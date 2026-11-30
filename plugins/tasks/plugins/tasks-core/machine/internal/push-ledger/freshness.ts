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
import { runGit } from "@plugins/primitives/plugins/commit-list/server";
import { ensureMainWorktreeRoot } from "@plugins/infra/plugins/worktree/server";
import { lastKnownMainSha } from "@plugins/infra/plugins/git/plugins/git-watcher/server";
import { withHeavyReadSlot } from "@plugins/infra/plugins/host/plugins/host-read-pool/server";
import { createSignedMemo } from "@plugins/infra/plugins/git/plugins/git-read-cache/server";
import { attributionGeneration } from "../../../server/internal/push-ledger/attribution";
import type { TrailerCommit } from "../../../core";
import {
  reconcilePushLedger,
  reofferDeferred,
  type ReconcileResult,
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
 * The two inputs move at very different costs, so a miss pays for the one
 * that moved: a new tip walks `main` (git, a month of history), a new
 * attribution generation over the SAME tip only re-offers these commits (three
 * indexed reads, no git — `reofferDeferred` says why that is exact). A
 * conversation is inserted at every agent launch (13–16/h on main, Nov 30),
 * against a few `main` advances an hour, and the advances are re-derived by the
 * ref reaction off the read path — so before this split nearly every miss a
 * reader paid was a full walk for an attribution change
 * (report-1796054426-8x6g2u: attempt-work opens waiting 0.8–1.0 s on it).
 *
 * Written only by the memo's compute, which runs one at a time for the one
 * key; a throw leaves it as the last successful run left it.
 */
let lastRun: { tip: string; deferred: readonly TrailerCommit[] } | null = null;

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
    const run =
      last?.tip === tip
        ? await reofferDeferred(last.deferred)
        : await withHeavyReadSlot(() => reconcilePushLedger(tip));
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
