import type { EditedFile } from "../../core/protocol";
import { acquireCheckoutWatch } from "@plugins/infra/plugins/git/plugins/checkout-watch/server";
import { createWatchedMemo } from "@plugins/packages/plugins/watched-memo/core";
import { computeEditedFiles } from "./compute-edited-files";
import {
  type EditedFilesFacts,
  editedFilesSignatureOf,
  readEditedFilesFacts,
  readMergeBase,
} from "./edited-files-signature";

// ONE module-level memo per process, keyed by worktree, shared by every reader
// of a worktree's edited files: the pages, the meta and one file
// (machine/internal/edited-files-resource.ts), and review/plugin-changes.
//
// While a worktree is watched (`watchEditedFiles`), its checkout watch is the
// freshness authority: each change runs ONE pass — one `git status` (the facts)
// and one `git diff --raw --numstat` over them — and a read is the held list,
// with no git spawn. Passes run one at a time, the changes landing mid-pass
// folded into one trailing pass, and every pass computes (no skip on an equal
// signature: an edit read mid-pass and undone puts the signature back while
// the list still shows the edit). The list is set before the watchers are told.
//
// The checkout watch hears the working tree AND the git dir — the list moves on
// a `git add` (untracked → added) and on a `main` advance or rebase (the
// merge-base) — but of the refs every worktree shares only its own branch and
// `refs/heads/main`: another worktree's commit costs nothing. It drops what git
// ignores (a build's `dist/`, the main checkout's `.claude/worktrees/`). A watch
// that lost events is a resync: one more pass.
//
// A batch that moved ONLY `refs/heads/main` is a narrowed trigger: the list
// reads main through the merge-base alone (the diff is the working tree
// against `facts.mergeBase`; the status is the index against HEAD), so the
// pass first re-reads `merge-base main HEAD` (one cheap git call) and ends
// there when it is the held list's own — the usual case, main moving forward
// past a branch it does not contain. Before, every main advance cost every
// watched worktree a full pass (a whole-tree `git status` + the diff) to
// compute the same list (2026-11-12: 9 advances in an hour, 36 passes of
// 2–8 s on main). The merge-base moves when main takes this branch (a push)
// or the checkout IS main (HEAD moves with it): then the full pass runs.
//
// Unwatched (an HTTP read, plugin-changes with nothing open), or after a failed
// pass, a read takes the probe path: the facts, then the content signature
// (edited-files-signature.ts) — a hit, or one compute single-flighted per
// signature over the probe's own facts.
//
// The list is pushed, so nothing mints an ETag from a fresh probe beside it: a
// revalidate would have to return the held entry's own signature.
//
// See packages/watched-memo and
// research/2026-10-25-global-edited-files-paged-cost.md.
const MAIN_REF = "refs/heads/main";

// A checkout is kept watched for 10 min after it is likely to be opened —
// its conversation shown and left (a reader coming back), or its agent's turn
// ending (the person is told, and comes to look: `warmEditedFiles`) — so the
// open reads the held list instead of waiting on the watch's first pass
// (merge-base ‖ status, then the diff: ~0.25 s quiet, 1–1.8 s at load 24–46,
// report-1795772285-py2gf3). At most 8 checkouts at once beyond those on
// screen, turn-end leases evicted before the ones a viewer left: each costs a
// watch (and its fsmonitor daemon kept up). A leased checkout nobody views runs
// NO pass on a change — it is marked stale, and the pass runs at the next turn
// end (`warm` renews it) or when someone opens it (that open waits one pass:
// ~0.2 s quiet, ~2.5 s at load 50). Passing on every change cost 151 passes in
// 15 min on main (2026-12-02), 121 in the 4 checkouts agents were working in,
// none viewed (report-1795783621-ouc09u, user decision D36 = B). On main
// 2026-11-30 the person opened 34 conversations in a day while 16 agents
// worked, so 8 covers the recent ones without watching every working
// checkout.
//
// The leases outlive the process: the machine half keeps them in a file as
// they change (machine/internal/edited-files-leases.ts) — main's backend
// restarts every 5–15 min on a busy day — and the next backend takes them
// back once its restart replay has settled (the `edited-files.restore-leases`
// warm-up), so a checkout viewed or turn-ended just before a restart still
// opens on a held list.
const LINGER = { ms: 10 * 60_000, max: 8 };

export const editedFilesMemo = createWatchedMemo<
  EditedFile[],
  EditedFilesFacts,
  typeof MAIN_REF
>({
  name: "edited-files",
  passLabel: "watch-edited-files:pass",
  linger: LINGER,
  facts: readEditedFilesFacts,
  signatureOf: editedFilesSignatureOf,
  compute: computeEditedFiles,
  // Only `refs/heads/main` moved: the list stands while the merge-base does.
  stillHolds: async (worktreePath, held) =>
    (await readMergeBase(worktreePath)) === held.mergeBase,
  changes: (worktreePath, trigger) =>
    acquireCheckoutWatch(worktreePath, {
      refs: { also: [MAIN_REF] },
      onChange: (changes) =>
        trigger(
          changes.every((c) => c.ref === MAIN_REF)
            ? { moved: MAIN_REF }
            : undefined,
        ),
      onResync: () => trigger({ resync: true }),
    }),
});

/** Drop the unwatched path's cached list (a worktree found gone). */
export function evictEditedFiles(worktreePath: string): void {
  editedFilesMemo.evict(worktreePath);
}
