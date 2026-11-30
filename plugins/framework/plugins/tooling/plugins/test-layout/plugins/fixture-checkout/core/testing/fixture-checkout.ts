/**
 * A whole checkout of this repo for a test that needs one, without making one
 * per run.
 *
 * The incident (2026-11-30): `codegen/core/regen-pipeline.test.ts` cloned the
 * whole repo (~28k files) into a fresh temp dir on every run, used it once and
 * deleted it. During three concurrent pushes that one test was 20,280 of the
 * 30,245 FSEvents a 60 s count saw on `/`, and fseventsd fell into its stuck
 * state (60–106 % CPU, +1 GB/h; research/2026-11-09-global-fseventsd-stuck-state.md).
 * Every push runs the tests its change affects, so each such test multiplies
 * by the pushes in flight.
 *
 * So a checkout is leased, not made: a small host-wide pool of persistent
 * `git clone --shared` clones at stable paths (`fixtureCheckoutsDir`), one
 * lease at a time per clone (an flock, released on `release()` or when the
 * process dies). A lease resets its clone to the caller's HEAD with
 * `reset --hard` + `clean`: git rewrites only the files that differ from the
 * clone's last state — the diff between two nearby commits plus whatever the
 * last test wrote — instead of the whole tree. Only the first lease of a slot
 * pays a full checkout.
 *
 * The clone is the caller's COMMITTED tree (HEAD), not its working tree: the
 * code under test is the caller's own; the clone is data. A test may write into
 * it (the next lease undoes it), but never relies on anything an earlier lease
 * left: every lease starts from HEAD exactly.
 */
import {
  lstatSync,
  mkdirSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "fs";
import { join } from "path";
import { createHash } from "crypto";
import { flockTry, waitForFlock } from "@plugins/packages/plugins/flock/core";
import {
  openOwnedFdSync,
  type OwnedFd,
} from "@plugins/packages/plugins/owned-fd/core";
import {
  asAppPath,
  type AppPath,
} from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import {
  getWorktreeRoot,
  spawnCaptured,
} from "@plugins/infra/plugins/spawn/core";
import {
  existsSync,
  readFileSync,
} from "@plugins/packages/plugins/timed-fs/core";
import { fixtureCheckoutsDir } from "../../data-dirs";
import { FIXTURE_CHECKOUT_SLOTS } from "../internal/slots";

const GIT_TIMEOUT_MS = 300_000;

export interface FixtureCheckout {
  /** The clone's root: the caller's HEAD, checked out. */
  readonly root: AppPath;
  /** The checkout that asked (its HEAD is what `root` holds). */
  readonly source: AppPath;
  /** The commit `root` holds. */
  readonly commit: string;
  /** Free the slot for the next lease. Idempotent. */
  release(): Promise<void>;
}

async function git(args: string[], cwd: string): Promise<string> {
  const r = await spawnCaptured(["git", ...args], {
    cwd,
    timeoutMs: GIT_TIMEOUT_MS,
  });
  if (r.exitCode !== 0) {
    throw new Error(
      `fixture checkout: git ${args.join(" ")} (in ${cwd}) failed: ${r.stderr.trim()}`,
    );
  }
  return r.stdout.trim();
}

/** A held slot: its index and how to let it go. */
interface Held {
  slot: number;
  release(): Promise<void>;
}

/**
 * Take a free slot without waiting if there is one; else wait (in a child,
 * never blocking this thread) on one slot picked by pid, so concurrent
 * waiters spread across the pool.
 */
async function takeSlot(key: string): Promise<Held> {
  const lockOf = (slot: number): AppPath =>
    fixtureCheckoutsDir.file(`${key}-${slot}.lock`);
  for (let slot = 0; slot < FIXTURE_CHECKOUT_SLOTS; slot++) {
    const fd: OwnedFd = openOwnedFdSync(lockOf(slot), "a");
    if (flockTry(fd.fd)) {
      return {
        slot,
        release: async () => {
          if (!fd.closed) fd.close();
        },
      };
    }
    fd.close();
  }
  const slot = process.pid % FIXTURE_CHECKOUT_SLOTS;
  const held = await waitForFlock(lockOf(slot));
  return { slot, release: () => held.release() };
}

/**
 * The `node_modules` dirs of the source's install (the root's and each
 * workspace member's), as repo-relative paths with no trailing slash. The
 * clone links each to the source's, so code run over the clone resolves npm
 * specifiers as the source does.
 */
async function installedModuleDirs(source: string): Promise<string[]> {
  const out = await git(
    ["ls-files", "--others", "--ignored", "--exclude-standard", "--directory"],
    source,
  );
  return out
    .split("\n")
    .filter((p) => p === "node_modules/" || p.endsWith("/node_modules/"))
    .map((p) => p.slice(0, -1))
    .sort();
}

/**
 * Point the clone's `node_modules` links at the source's: an unchanged link is
 * left alone, a stale one replaced, one the source no longer has removed. The
 * set made is kept in `.git/fixture-links` (which `clean` never touches).
 */
function linkModules(root: string, source: string, dirs: string[]): void {
  const manifest = join(root, ".git", "fixture-links");
  const before = existsSync(asAppPath(manifest))
    ? readFileSync(asAppPath(manifest), "utf8").split("\n").filter(Boolean)
    : [];
  const want = new Set(dirs);
  for (const p of before) {
    if (!want.has(p)) unlinkIfLink(join(root, p));
  }
  for (const p of dirs) {
    const link = join(root, p);
    const target = join(source, p);
    if (isLinkTo(link, target)) continue;
    unlinkIfLink(link);
    mkdirSync(join(link, ".."), { recursive: true });
    symlinkSync(target, link);
  }
  writeFileSync(manifest, `${dirs.join("\n")}\n`);
}

function isLinkTo(link: string, target: string): boolean {
  try {
    return lstatSync(link).isSymbolicLink() && readlinkSync(link) === target;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw err;
  }
}

function unlinkIfLink(path: string): void {
  try {
    if (lstatSync(path).isSymbolicLink()) unlinkSync(path);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
}

/**
 * Lease a whole checkout of the calling checkout's HEAD. Release it in
 * `afterAll` (a process that dies releases it too).
 */
export async function leaseFixtureCheckout(): Promise<FixtureCheckout> {
  const source = await getWorktreeRoot();
  // Cloned from the repo's common git dir, never from a worktree: a worktree
  // is removed when its task ends, and the clone's alternates would dangle.
  // Every worktree's commits live in the common object store, so any of
  // them can be checked out here.
  const common = await git(
    ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    source,
  );
  const commit = await git(["rev-parse", "HEAD"], source);
  const key = createHash("sha256").update(common).digest("hex").slice(0, 12);
  await fixtureCheckoutsDir.ensure();
  const held = await takeSlot(key);
  try {
    const root = fixtureCheckoutsDir.file(`${key}-${held.slot}`);
    if (!existsSync(asAppPath(join(root, ".git")))) {
      // A slot whose clone never finished (killed mid-clone) is a partial
      // dir without `.git/`: clone into a fresh one.
      rmSync(root, { recursive: true, force: true });
      await git(
        ["clone", "--shared", "--no-checkout", "--quiet", common, root],
        fixtureCheckoutsDir.path,
      );
      // No fsmonitor daemon for a fixture: nothing reads it between leases.
      await git(["config", "core.fsmonitor", "false"], root);
      await git(["config", "core.untrackedCache", "true"], root);
      await git(["config", "gc.auto", "0"], root);
      // The `node_modules` links stand for ignored dirs, but `.gitignore`'s
      // `node_modules/` matches no symlink: exclude them by name, so the
      // clone's file set is the source's.
      writeFileSync(join(root, ".git", "info", "exclude"), "node_modules\n");
    }
    // A run killed mid-reset leaves its lock; we hold the slot, so it is
    // stale.
    rmSync(join(root, ".git", "index.lock"), { force: true });
    // This clone is a fixture, never anyone's branch: its HEAD is detached
    // and moved to the caller's commit, its working tree made to match
    // (only differing files are rewritten).
    await git(["reset", "--hard", "--quiet", commit], root);
    // `-x` removes ignored files too (build output a test made); the
    // `node_modules` links are kept, and re-pointed below.
    await git(["clean", "-ffdxq", "-e", "node_modules"], root);
    linkModules(root, source, await installedModuleDirs(source));
    return { root, source, commit, release: held.release };
  } catch (err) {
    await held.release();
    throw err;
  }
}
