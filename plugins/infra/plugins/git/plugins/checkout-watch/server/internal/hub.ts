import type {
  DirWatchRelease,
  DirWatchRequest,
  FileChangeEvent,
  WatchReaction,
} from "@plugins/infra/plugins/file-watcher/server";
import { createCoalescer } from "@plugins/packages/plugins/coalesce/core";
import { createRefcountHub } from "@plugins/packages/plugins/refcount-hub/core";

/** One change that can move a checkout's state. */
export interface CheckoutChange {
  /** Absolute. */
  path: string;
  type: FileChangeEvent["type"];
  /**
   * `"worktree"` — a file of the working tree; `"git"` — the checkout's git
   * dir (HEAD, the index, a ref), wherever it lives.
   */
  area: "worktree" | "git";
  /**
   * The ref a `git` change writes (`refs/heads/main`), when it is one. A
   * reader only hears the refs it asked for (see {@link CheckoutRefs}).
   */
  ref?: string;
}

/**
 * Which refs a reader's state reads, beside HEAD, the index and the working
 * tree. The refs dir is SHARED by every worktree of the repo, so a reader that
 * heard all of it would recompute on every other worktree's commit.
 *
 * The checkout's own branch (HEAD's target, followed across a checkout) is
 * always heard.
 */
export interface CheckoutRefs {
  /** Full ref names read besides the own branch (`refs/heads/main`). */
  also: readonly string[];
  /** Also the own branch's upstream (an ahead/behind count reads it). */
  upstream?: boolean;
}

export interface CheckoutWatchRequest {
  refs: CheckoutRefs;
  /**
   * The changes, batched; never an empty batch. Return the work's promise: one
   * call runs at a time for this reader, and batches landing meanwhile fold
   * into one trailing call.
   */
  onChange: WatchReaction<CheckoutChange>;
  /**
   * A watch under the checkout lost events (its native watch errored), so
   * anything may have moved unheard: re-read the checkout's state whole.
   * Without it, a reader hears nothing of the loss.
   */
  onResync?: () => void;
}

/** Give a checkout watch back; the checkout's last one stops it. */
export type CheckoutWatchRelease = () => void;

/** Where a checkout keeps its git state. */
export interface CheckoutLocation {
  /** Its own git dir: HEAD, the index (`<root>/.git`, or `<common>/worktrees/<name>`). */
  gitDir: string;
  /** The repo's common dir, holding the refs every worktree shares. */
  commonDir: string;
  /**
   * `<commonDir>/info` when it exists (its `exclude` is one of `git status`'s
   * ignore sources), else null: a missing dir cannot be watched.
   */
  infoDir: string | null;
}

/** The branch a checkout is on; `own` is null on a detached HEAD. */
export interface CheckoutBranch {
  own: string | null;
  upstream: string | null;
}

export interface CheckoutWatchDeps {
  locate: (root: string) => Promise<CheckoutLocation>;
  /** HEAD's target and its upstream, read now. */
  readBranch: (root: string) => Promise<CheckoutBranch>;
  /**
   * Which of `relPaths` (relative to the root, each a path inside the tree —
   * never `""`, the root itself) git ignores, read now — the untracked ones its
   * exclude rules match. A tracked path is never ignored.
   */
  ignored: (
    root: string,
    relPaths: readonly string[],
  ) => Promise<ReadonlySet<string>>;
  acquireDirWatch: (request: DirWatchRequest) => Promise<DirWatchRelease>;
  /**
   * Make the checkout's index vouch for its files again when it cannot
   * (`infra/git/index-refresh`'s `refreshIndexIfRacy`): run once the watch is
   * live and after every write of the checkout's index it hears, one at a time
   * per checkout. Our own reads may never write the index, so a whole-tree
   * write's racily-clean entries would otherwise be re-hashed by every read the
   * readers make, for as long as the checkout is read. `indexFile` is the
   * index the watch located (`<gitDir>/index`): the check reads it, no git.
   */
  refreshIndex: (root: string, indexFile: string) => Promise<void>;
  /** The text of the repo's `config` file (`<commonDir>/config`), read now. */
  readConfig: (path: string) => Promise<string>;
}

/** `abs` relative to `dir`, or null when it is not inside it. */
function relativeTo(dir: string, abs: string): string | null {
  if (abs === dir) return "";
  const prefix = dir === "/" ? "/" : `${dir}/`;
  return abs.startsWith(prefix) ? abs.slice(prefix.length) : null;
}

/**
 * Where a working-tree change sits in the tree, relative to the root — the
 * pathspec git's ignore rules are asked about — or null for an event on the
 * root dir itself. The dir watch reports its own dir's create / update /
 * delete (that is how a watch hears its dir go), so a root event is the
 * checkout itself appearing, changing or going: a change every reader hears,
 * but no path of the tree. Git never ignores its own toplevel, and
 * `check-ignore` refuses its spelling, `""`, as a pathspec.
 */
function treePathOf(root: string, change: CheckoutChange): string | null {
  if (change.area !== "worktree") return null;
  const rel = relativeTo(root, change.path);
  return rel === "" ? null : rel;
}

/**
 * What, inside a git dir, can move what the checkout's readers read (`git
 * status --branch`, `diff`, `merge-base`, `rev-parse`, `check-ignore`) — an
 * allowlist of git's state, by top-level entry, never a list of noise: a git
 * dir is written by every git command any process runs (`FETCH_HEAD` on each
 * fetch, `ORIG_HEAD` / `AUTO_MERGE` on each rebase, a `packed-refs.lock`
 * taken and dropped on each ref deletion, the index refresh's scratch copy),
 * and each such write heard re-ran every reader for an answer equal to the
 * last (~3.5 no-op `git status` a minute on the main checkout, overnight).
 *
 * - The checkout's own git dir: `HEAD`, `index`, `config.worktree`, `info`
 *   (a per-worktree `sparse-checkout`).
 * - The common dir: `config` (`core.excludesFile`, `status.*`, the upstream
 *   of the own branch), `packed-refs`, `shallow` (what `merge-base` can
 *   reach), `refs`, `info` (`exclude`), `modules` (submodules' git dirs).
 *
 * A main checkout's git dir is both.
 */
const OWN_GIT_DIR_STATE = ["HEAD", "index", "config.worktree", "info"];
const COMMON_DIR_STATE = [
  "config",
  "packed-refs",
  "shallow",
  "refs",
  "info",
  "modules",
];
const MAIN_GIT_DIR_STATE = [...OWN_GIT_DIR_STATE, ...COMMON_DIR_STATE];

/**
 * Whether `relInGitDir` (relative to a git dir) is state, given the entries
 * that are. A lock file never is: it holds a write that has not landed, and
 * git lands it by renaming it onto its file — that rename is heard as the
 * file's own change, and a lock dropped without landing (a ref deletion
 * finding nothing packed) changed nothing.
 */
function isGitState(relInGitDir: string, state: readonly string[]): boolean {
  if (relInGitDir.endsWith(".lock")) return false;
  return state.includes(relInGitDir.split("/", 1)[0]!);
}

/**
 * The change an event under the checkout's root is, or null when it cannot
 * move the checkout: a git-dir write that is not state (`isGitState`), or
 * anything in a `node_modules` (installs write tens of thousands of files no
 * checkout reader looks at).
 */
export function classifyRootEvent(
  root: string,
  event: FileChangeEvent,
): CheckoutChange | null {
  const rel = relativeTo(root, event.path);
  if (rel === null) return null;
  if (rel === ".git" || rel.startsWith(".git/")) {
    if (rel === ".git")
      return { path: event.path, type: event.type, area: "git" };
    if (!isGitState(rel.slice(".git/".length), MAIN_GIT_DIR_STATE)) return null;
    return { path: event.path, type: event.type, area: "git" };
  }
  if (rel.split("/").includes("node_modules")) return null;
  return { path: event.path, type: event.type, area: "worktree" };
}

/**
 * The change an event under a linked worktree's own git dir (outside the
 * root) is, or null when it is not state.
 */
export function classifyGitDirEvent(
  gitDir: string,
  event: FileChangeEvent,
): CheckoutChange | null {
  const rel = relativeTo(gitDir, event.path);
  if (rel === null || (rel !== "" && !isGitState(rel, OWN_GIT_DIR_STATE))) {
    return null;
  }
  return { path: event.path, type: event.type, area: "git" };
}

/**
 * The change an event under a dir that is state whole (the common `refs`,
 * the common `info`) is, or null for a lock file.
 */
export function classifyStateDirEvent(
  dir: string,
  event: FileChangeEvent,
): CheckoutChange | null {
  const rel = relativeTo(dir, event.path);
  if (rel === null || rel.endsWith(".lock")) return null;
  return { path: event.path, type: event.type, area: "git" };
}

/**
 * The change an entry of a common dir outside the root is (watched one level
 * deep), or null. Everything else there is the main checkout's own (its HEAD,
 * its index) or not state. `refs` is watched whole on its own; `info` too
 * once it exists — heard here, it is the dir appearing.
 */
export function classifyCommonDirEvent(
  commonDir: string,
  event: FileChangeEvent,
): CheckoutChange | null {
  const rel = relativeTo(commonDir, event.path);
  if (
    rel === null ||
    rel === "refs" ||
    rel.includes("/") ||
    !isGitState(rel, COMMON_DIR_STATE)
  ) {
    return null;
  }
  return { path: event.path, type: event.type, area: "git" };
}

/**
 * The ref a path under the common dir writes (`refs/heads/x`), or undefined
 * when it is not a loose ref.
 */
export function refAt(commonDir: string, path: string): string | undefined {
  const rel = relativeTo(commonDir, path);
  if (rel === null || !rel.startsWith("refs/")) return undefined;
  return rel;
}

/**
 * What of a repo's `config` the checkout's readers read: all of it but the
 * `[branch "…"]` sections of OTHER branches — one per branch of the repo
 * (thousands, one per agent worktree), the file rewritten whole each time one
 * is added or dropped. Only the own branch's section (its upstream) can move
 * the checkout. A header and the keys after it share a section until the
 * next header, as git parses it.
 */
export function configAsRead(text: string, ownBranch: string | null): string {
  const own =
    ownBranch === null ? null : ownBranch.replace(/^refs\/heads\//, "");
  const kept: string[] = [];
  let skipping = false;
  for (const line of text.split("\n")) {
    const header = /^\s*\[\s*branch\s+"((?:[^"\\]|\\.)*)"\s*\]/i.exec(line);
    if (header !== null) {
      skipping = header[1]!.replace(/\\(.)/g, "$1") !== own;
    } else if (/^\s*\[/.test(line)) {
      skipping = false;
    }
    if (!skipping) kept.push(line);
  }
  return kept.join("\n");
}

/** Whether a reader asking for `refs` hears `change`, on `branch`. */
export function hears(
  refs: CheckoutRefs,
  branch: CheckoutBranch,
  change: CheckoutChange,
): boolean {
  const { ref } = change;
  if (ref === undefined) return true;
  if (ref === branch.own) return true;
  if (refs.upstream === true && ref === branch.upstream) return true;
  return refs.also.includes(ref);
}

/** The branch stand-in while it cannot be read: every ref is heard. */
const ALL_REFS: CheckoutBranch = Object.freeze({ own: null, upstream: null });

/**
 * One delivery to every reader: the kept changes and the branch then, or
 * that a watch under the checkout lost events.
 */
type Delivery =
  | { kind: "changes"; changes: CheckoutChange[]; branch: CheckoutBranch }
  | { kind: "lost" };

/**
 * The checkout watch hub: one watch per checkout root, however many readers
 * want it, over the directory-watch hub (so a linked worktree's git dirs ride
 * the main checkout's watch when that one is open too).
 */
export function createCheckoutWatchHub(deps: CheckoutWatchDeps) {
  const openedListeners = new Set<(root: string) => void>();
  const hub = createRefcountHub<Delivery>(async (root, emit) => {
    const { gitDir, commonDir, infoDir } = await deps.locate(root);
    const inside = (dir: string) => relativeTo(root, dir) !== null;
    // Outside the root's own watch (a linked worktree): its git dir, the
    // shared refs, the info dir (`exclude`) — each whole — and the common
    // dir's own entries, one level deep, kept to what `git status` reads
    // there (`classifyCommonDirEvent`). What stays unheard is outside the
    // repo: the global excludes file and global config.
    type Watch = Pick<DirWatchRequest, "dir" | "scope"> & {
      classify: (dir: string, event: FileChangeEvent) => CheckoutChange | null;
    };
    const watches: Watch[] = [
      { dir: gitDir, scope: "subtree", classify: classifyGitDirEvent },
      {
        dir: `${commonDir}/refs`,
        scope: "subtree",
        classify: classifyStateDirEvent,
      },
      ...(infoDir === null
        ? []
        : [
            {
              dir: infoDir,
              scope: "subtree",
              classify: classifyStateDirEvent,
            } satisfies Watch,
          ]),
      { dir: commonDir, scope: "children", classify: classifyCommonDirEvent },
    ];
    const outside = watches.filter((w) => !inside(w.dir));
    let branch = await deps.readBranch(root);
    const headFile = `${gitDir}/HEAD`;
    const indexFile = `${gitDir}/index`;
    // The repo's config as this checkout's readers read it (`configAsRead`):
    // a write that leaves it equal (another branch's section added or
    // dropped, as every worktree's creation and reaping does) reaches nobody.
    const configFile = `${commonDir}/config`;
    let configSeen = configAsRead(
      await deps.readConfig(configFile),
      branch.own,
    );

    // The index's trust, kept: checked when the watch opens and after each
    // index write heard, one check at a time (writes landing meanwhile fold
    // into one more). Its own publish is an index write too: heard, checked,
    // found trusted — one read of the index file, no refresh.
    const refresh = createCoalescer<void>({
      name: "checkout-watch.refresh-index",
      run: () => deps.refreshIndex(root, indexFile),
    });

    // Batches in order, one delivery at a time. A batch touching the working
    // tree first drops the paths git ignores (one `check-ignore` per batch
    // over its tree paths — `treePathOf` — shared by every reader): an ignored, untracked path cannot move the
    // checkout, so no reader recomputes on it — a build's `dist/`, another
    // worktree under the main checkout's `.claude/worktrees/`. A batch that
    // moves HEAD re-reads the branch BEFORE it (and anything queued behind
    // it) is filtered, so `git checkout b` plus the write to `refs/heads/b` is
    // judged against the new branch.
    const deliver = createCoalescer<CheckoutChange>({
      name: "checkout-watch.deliver",
      run: (changes) => {
        const treePaths = new Set<string>();
        for (const c of changes) {
          const treePath = treePathOf(root, c);
          if (treePath !== null) treePaths.add(treePath);
        }
        const movesHead = changes.some((c) => c.path === headFile);
        const movesConfig = changes.some((c) => c.path === configFile);
        // Synchronous when there is nothing to read: a git-dir-only batch
        // reaches the readers in the same turn, and never waits behind a
        // microtask.
        if (treePaths.size === 0 && !movesHead && !movesConfig) {
          emit({ kind: "changes", changes, branch });
          return undefined;
        }
        return settleThenEmit(changes, [...treePaths], movesHead, movesConfig);
      },
    });
    async function settleThenEmit(
      changes: CheckoutChange[],
      treePaths: string[],
      movesHead: boolean,
      movesConfig: boolean,
    ): Promise<void> {
      // A read that fails delivers the batch as if it had not been asked —
      // unfiltered, every ref heard — so readers over-react rather than miss a
      // change; then the failure is thrown, loudly.
      const failures: unknown[] = [];
      let kept = changes;
      if (treePaths.length > 0) {
        try {
          const ignored = await deps.ignored(root, treePaths);
          if (ignored.size > 0) {
            kept = changes.filter((c) => {
              const treePath = treePathOf(root, c);
              return treePath === null || !ignored.has(treePath);
            });
          }
        } catch (err) {
          failures.push(err);
        }
      }
      if (movesHead) {
        try {
          branch = await deps.readBranch(root);
        } catch (err) {
          // Unknown branch: every reader hears every ref until a later HEAD
          // change reads it again.
          branch = ALL_REFS;
          failures.push(err);
        }
      }
      // After the branch: the own branch's section is judged against the
      // branch the batch leaves checked out.
      // While the branch is unknown (ALL_REFS) the own branch's section cannot
      // be told apart: every config write is heard, and nothing is kept.
      if (movesConfig && branch !== ALL_REFS) {
        try {
          const next = configAsRead(
            await deps.readConfig(configFile),
            branch.own,
          );
          if (next === configSeen) {
            kept = kept.filter((c) => c.path !== configFile);
          } else if (!movesHead) {
            // The own branch's upstream lives here (`git branch -u` writes
            // only config): re-read it, so its ref's later moves are heard.
            branch = await deps.readBranch(root);
          }
          configSeen = next;
        } catch (err) {
          branch = ALL_REFS;
          failures.push(err);
        }
      }
      if (kept.length > 0) emit({ kind: "changes", changes: kept, branch });
      if (failures.length === 1) throw failures[0];
      if (failures.length > 1) {
        throw new AggregateError(
          failures,
          `[checkout-watch] ${root}: reading the batch's state failed`,
        );
      }
    }
    const forward = (changes: (CheckoutChange | null)[]): void => {
      const kept: CheckoutChange[] = [];
      for (const c of changes) {
        if (c === null) continue;
        const ref = c.area === "git" ? refAt(commonDir, c.path) : undefined;
        kept.push(ref === undefined ? c : { ...c, ref });
      }
      if (kept.length > 0) deliver.trigger(kept);
      if (kept.some((c) => c.path === indexFile)) refresh.trigger();
    };
    // A loss skips the batch queue: a resync re-reads everything, so it need
    // not wait behind (or be filtered with) the batches still being read.
    const lost = (): void => emit({ kind: "lost" });
    const releases: DirWatchRelease[] = [];
    const releaseAll = (): void => {
      for (const release of releases) release();
    };
    try {
      releases.push(
        await deps.acquireDirWatch({
          dir: root,
          scope: "subtree",
          onChange: (events) =>
            forward(events.map((e) => classifyRootEvent(root, e))),
          onLost: lost,
        }),
      );
      for (const { dir, scope, classify } of outside) {
        releases.push(
          await deps.acquireDirWatch({
            dir,
            scope,
            onChange: (events) => forward(events.map((e) => classify(dir, e))),
            onLost: lost,
          }),
        );
      }
    } catch (err) {
      releaseAll();
      throw err;
    }
    // Someone reads this checkout now: tell whoever keeps per-checkout state
    // that follows its readers (the fsmonitor daemon's owner). A listener
    // that throws fails this open — every waiting reader's acquire rejects
    // with it — rather than leave the checkout read with its state unkept.
    try {
      for (const listener of [...openedListeners]) listener(root);
    } catch (err) {
      releaseAll();
      throw err;
    }
    refresh.trigger();
    return releaseAll;
  });

  return {
    /**
     * Hear `root`'s changes until the returned release runs. Resolves once
     * the watch is live; rejects when it cannot be opened.
     */
    async acquire(
      root: string,
      request: CheckoutWatchRequest,
    ): Promise<CheckoutWatchRelease> {
      let released = false;
      // This reader's own reaction queue: a slow reader holds only its own
      // later batches, never the hub or another reader.
      const reaction = createCoalescer<CheckoutChange>({
        name: "checkout-watch.reaction",
        run: (changes) => (released ? undefined : request.onChange(changes)),
      });
      const hold = hub.acquire(root, (delivery) => {
        if (delivery.kind === "lost") {
          if (!released) request.onResync?.();
          return;
        }
        const { changes, branch } = delivery;
        const mine =
          branch === ALL_REFS
            ? changes
            : changes.filter((c) => hears(request.refs, branch, c));
        if (mine.length > 0) reaction.trigger(mine);
      });
      await hold.ready;
      return () => {
        released = true;
        hold.release();
      };
    },
    /** The checkouts watched, or being opened. */
    roots: () => hub.keys(),
    /**
     * Hear each checkout whose watch opens (its first reader came), until the
     * returned function runs. Every checkout already watched (or opening — it
     * may then be heard twice) is heard at once, here; a throw from that
     * replay throws from this call.
     */
    onOpened(listener: (root: string) => void): () => void {
      openedListeners.add(listener);
      try {
        for (const root of hub.keys()) listener(root);
      } catch (err) {
        openedListeners.delete(listener);
        throw err;
      }
      return () => {
        openedListeners.delete(listener);
      };
    },
  };
}
