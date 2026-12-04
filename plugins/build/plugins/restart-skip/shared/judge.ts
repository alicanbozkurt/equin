import { isAbsolute, join, relative, sep } from "node:path";
import {
  readdir,
  readFile,
  realpath,
  stat,
} from "@plugins/packages/plugins/timed-fs/core";
import type {
  ClosureContent,
  ClosureMatch,
  ClosureSince,
} from "@plugins/packages/plugins/source-digest/core";
import type { BootInput } from "@plugins/build/plugins/restart-skip/plugins/hooks/core";
import type { AdoptRequest, AdoptVerdict, ChildIncarnation } from "../core";

/**
 * What the judgement reads of the running process. Plain data, so a test
 * hands a made-up process over a temp tree; the handler reads the real one
 * (`./process-view`).
 */
export interface ProcessView {
  /** When the process started (ms since the epoch): nothing it loaded predates its start. */
  startedAtMs: number;
  /** The checkout it runs from (its `REPO_ROOT`). */
  root: string;
  /** The Bun binary it runs on. */
  bin: string;
  /** The serving entry it was spawned with. */
  entry: string;
  /** Every module it has loaded so far, eager and lazy (absolute paths). */
  loaded: readonly string[];
  /**
   * Files the runtime reads once at start and resolves every later import by
   * (tsconfig paths, bunfig, the root package.json), absolute.
   */
  runtimeInputs: readonly string[];
  /** The contributed `RestartSkip.BootInput`s. */
  bootInputs: readonly BootInput[];
  /** Every live worker or child that dies with this process. */
  children: readonly ChildIncarnation[];
  /**
   * source-digest's `closureChangedSince`, handed in by the runtime's half
   * (the server and central barrels both serve it; `shared/` reaches neither).
   */
  closureSince: (
    entries: readonly string[],
    sinceMs: number,
  ) => Promise<ClosureSince>;
  /**
   * source-digest's `closureMatches`: whether a closure on disk now (another
   * checkout's) holds exactly the code a `closureSince` walk read here,
   * stopping at the first file that differs — handed in like `closureSince`.
   */
  closureMatches: (
    entries: readonly string[],
    expected: ClosureContent,
    counterpart: (path: string) => string | null,
  ) => Promise<ClosureMatch>;
}

const NODE_MODULES = `${sep}node_modules${sep}`;

/**
 * Would a backend spawned now run exactly the code `p` runs? Only then is a
 * restart a no-op, and only then is the answer `adopted`. Every check fails
 * toward a restart, with the reason: `restart` for what the deploy changed
 * (or a declared limit), `cannot-judge` when the closure walk could not
 * measure the code at all — a defect of the judgement the deploy reports,
 * never a quiet `restart`.
 *
 * The rule is "nothing it loaded, or could still load, changed since it
 * started", read by inode change time (`closureChangedSince` explains why that
 * is exact: no revert, no rewrite of equal bytes and no re-pointed package
 * passes it). Not a comparison of digests: equal bytes do not prove a lazily
 * imported module was not loaded while they were different.
 *
 * 1. The spawn: the same binary (and unreplaced since the start) and the same
 *    entry.
 * 2. What the runtime read once (tsconfig, bunfig, package.json) and what a
 *    plugin read once (`RestartSkip.BootInput`): untouched.
 * 3. Every module already loaded — repo files and package files alike:
 *    untouched, so its bytes are still the ones evaluated.
 * 4. The closure of the entry on disk now (literal dynamic imports followed),
 *    which is what a fresh process would load and this one may still load
 *    lazily: walkable, untouched — files and package resolution entries — and
 *    holding every repo module already loaded.
 * 5. Every live child that dies with this process (a supervised worker or
 *    process — the restart would respawn it from the new tree): its binary
 *    and the closure of its module entries untouched since IT was spawned. A
 *    child whose code cannot be pointed at refuses.
 *
 * The deploy may spawn from ANOTHER checkout — main's slots
 * (infra/git/main-slots): each build is a checkout of its own, the running
 * backend runs the previous one's. Then 1–5 still judge this process against
 * its own checkout (nothing it runs changed since it started), and
 * {@link sameCodeElsewhere} adds that the other checkout holds the same code,
 * byte for byte, at the same paths relative to it: the entry's closure (and
 * every child's), the runtime's resolution inputs, the boot inputs. Then a
 * process spawned there runs exactly this one's code, and adopting is sound;
 * the deploy then keeps the spec naming this checkout. Bytes, not change
 * times, because a fresh checkout's files are all new — and sound here
 * because 1–5 hold this process's own files to what it loaded.
 *
 * Each closure is walked once here: the walk of 4 (and of each child in 5)
 * reads every file's bytes' hash along with its change time, and the other
 * checkout's walk compares against it file by file, stopping at the first
 * that differs — a deploy that changed the code (most of them) is answered
 * after part of one walk, not after digesting both trees whole.
 */
export async function judgeAdoption(
  p: ProcessView,
  req: AdoptRequest,
): Promise<AdoptVerdict> {
  const restart = (reason: string): AdoptVerdict => ({
    kind: "restart",
    reason,
  });
  const cannotJudge = (reason: string): AdoptVerdict => ({
    kind: "cannot-judge",
    reason,
  });
  const since = p.startedAtMs;

  if ((await realpathOr(p.bin)) !== (await realpathOr(req.bin))) {
    return restart(
      `the deploy spawns another Bun (${req.bin}, running ${p.bin})`,
    );
  }
  // Another checkout: where it is, from the entry's path in it (cheap — the
  // walks that compare its code come once this process is judged).
  let elsewhere: Elsewhere | null = null;
  if ((await realpathOr(p.entry)) !== (await realpathOr(req.entry))) {
    const located = await locateElsewhere(p, req.entry);
    if (located.kind === "verdict") return located.verdict;
    elsewhere = located.elsewhere;
  }

  const inputs = [
    { what: "the Bun binary", paths: [p.bin] },
    { what: "the runtime's resolution inputs", paths: p.runtimeInputs },
    ...p.bootInputs,
  ];
  for (const input of inputs) {
    const changed = await firstChanged(await expand(input.paths), since);
    if (changed !== null) return restart(`${input.what}: ${changed}`);
  }

  const loadedChanged = await firstChanged(p.loaded, since);
  if (loadedChanged !== null) {
    return restart(`a loaded module: ${loadedChanged}`);
  }

  // From the entry's real path: resolution answers real paths, as the loader's
  // keys are.
  const entry = await realpath(p.entry);
  const closure = await p.closureSince([entry], since);
  switch (closure.kind) {
    case "unmeasurable":
      return cannotJudge(`the closure cannot be measured: ${closure.reason}`);
    case "changed":
      return restart(
        `the closure: ${describe(closure.path, closure.changedAtMs)}`,
      );
    case "unchanged":
      break;
  }
  // A repo module loaded that the closure no longer reaches: what this
  // process holds is not what a fresh one would load.
  const stray = p.loaded.find(
    (m) => !m.includes(NODE_MODULES) && !closure.files.has(m),
  );
  if (stray !== undefined) {
    return restart(`a loaded module the closure no longer reaches: ${stray}`);
  }
  const children: JudgedChild[] = [];
  for (const child of p.children) {
    const judged = await childChanged(child, p.closureSince);
    if (judged.kind === "unchanged") {
      children.push(judged);
      continue;
    }
    const reason = `the child ${child.label}: ${judged.reason}`;
    return judged.blind ? cannotJudge(reason) : restart(reason);
  }
  if (elsewhere !== null) {
    const verdict = await sameCodeElsewhere(p, elsewhere, {
      entry,
      closure,
      children,
    });
    if (verdict !== null) return verdict;
  }
  return { kind: "adopted", root: p.root };
}

/** The other checkout a deploy spawns from, and how a path here maps there. */
interface Elsewhere {
  /** This process's checkout (real path). */
  root: string;
  /** The other checkout (real path). */
  otherRoot: string;
}

/**
 * Where the other checkout is: the one holding `reqEntry` at the path this
 * process's entry has in its own; else the verdict saying why not.
 */
async function locateElsewhere(
  p: ProcessView,
  reqEntry: string,
): Promise<
  | { kind: "elsewhere"; elsewhere: Elsewhere }
  | { kind: "verdict"; verdict: AdoptVerdict }
> {
  const root = await realpath(p.root);
  const entry = await realpath(p.entry);
  const otherEntry = await realpathOr(reqEntry);
  const rel = relative(root, entry);
  if (rel.startsWith("..") || !otherEntry.endsWith(`${sep}${rel}`)) {
    return {
      kind: "verdict",
      verdict: {
        kind: "restart",
        reason: `the deploy spawns another entry (${reqEntry}, running ${p.entry})`,
      },
    };
  }
  return {
    kind: "elsewhere",
    elsewhere: { root, otherRoot: otherEntry.slice(0, -(rel.length + 1)) },
  };
}

/** A path under `from`, at the same place under `to`; `null` outside `from`. */
function rebase(from: string, to: string, path: string): string | null {
  const r = relative(from, path);
  return r.startsWith("..") || isAbsolute(r) ? null : join(to, r);
}

/**
 * `null` when the other checkout holds exactly the code this process runs
 * from its own (see {@link judgeAdoption}); else the verdict saying why not.
 * `here` is what the walks of this process's own closures read.
 */
async function sameCodeElsewhere(
  p: ProcessView,
  { root, otherRoot }: Elsewhere,
  here: {
    entry: string;
    closure: ClosureContent;
    children: readonly JudgedChild[];
  },
): Promise<AdoptVerdict | null> {
  const restart = (reason: string): AdoptVerdict => ({
    kind: "restart",
    reason,
  });
  // A file of the other checkout stands for the one at its place here.
  const back = (path: string) => rebase(otherRoot, root, path);

  const matches = async (
    entries: readonly string[],
    closure: ClosureContent,
    what: string,
  ): Promise<AdoptVerdict | null> => {
    const there = entries.map((e) => rebase(root, otherRoot, e));
    if (there.some((t) => t === null))
      return restart(`${what} loads code outside ${root}`);
    const match = await p.closureMatches(there as string[], closure, back);
    switch (match.kind) {
      case "same":
        return null;
      case "differs":
        return restart(
          `${what}: ${otherRoot} holds other code than ${root} — ${match.what}`,
        );
      case "unmeasurable":
        return {
          kind: "cannot-judge",
          reason: `${what}: the closure cannot be measured: ${match.reason}`,
        };
    }
  };

  const inputs = [
    { what: "the runtime's resolution inputs", paths: p.runtimeInputs },
    ...p.bootInputs,
  ];
  for (const input of inputs) {
    for (const path of await expand(input.paths)) {
      const away = rebase(root, otherRoot, path);
      // Outside the checkout (a data dir): the same file either way.
      if (away === null) continue;
      const differs = await bytesDiffer(path, away);
      if (differs !== null)
        return restart(`${input.what}: ${differs} differs in ${otherRoot}`);
    }
  }

  const entryVerdict = await matches(
    [here.entry],
    here.closure,
    "the entry's closure",
  );
  if (entryVerdict !== null) return entryVerdict;

  for (const child of here.children) {
    const childVerdict = await matches(
      child.entries,
      child.closure,
      `the child ${child.label}`,
    );
    if (childVerdict !== null) return childVerdict;
  }
  return null;
}

/**
 * `null` when `a` and `b` hold the same thing — the same bytes, the same
 * entry names (directories), or both missing; else `a`.
 */
async function bytesDiffer(a: string, b: string): Promise<string | null> {
  const read = async (path: string): Promise<string> => {
    try {
      if ((await stat(path)).isDirectory())
        return `dir:${(await readdir(path)).sort().join("\n")}`;
      return `file:${(await readFile(path)).toString("base64")}`;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return "missing";
      throw err;
    }
  };
  const [x, y] = await Promise.all([read(a), read(b)]);
  return x === y ? null : a;
}

/** A live child whose code is untouched since it spawned: its closure as read. */
interface JudgedChild {
  kind: "unchanged";
  label: string;
  /** Its module entries (real paths). */
  entries: readonly string[];
  closure: ClosureContent;
}

/**
 * Why `child` may not be running what a respawn now would (`blind`: its
 * closure could not be measured), or its closure when it is.
 */
async function childChanged(
  child: ChildIncarnation,
  closureSince: ProcessView["closureSince"],
): Promise<JudgedChild | { kind: "changed"; reason: string; blind: boolean }> {
  const { code, spawnedAtMs } = child;
  const changed = (reason: string) => ({
    kind: "changed" as const,
    reason,
    blind: false,
  });
  if (code === null || code.entries === null) {
    return changed("it runs code this process cannot point at");
  }
  if (code.binary !== null) {
    if (!isAbsolute(code.binary)) {
      return changed(
        `its executable is resolved through PATH (${code.binary})`,
      );
    }
    const moved = await firstChanged([code.binary], spawnedAtMs);
    if (moved !== null) return changed(moved);
  }
  const entries = await Promise.all(code.entries.map((e) => realpath(e)));
  const closure = await closureSince(entries, spawnedAtMs);
  switch (closure.kind) {
    case "unmeasurable":
      return {
        kind: "changed",
        reason: `its closure cannot be measured: ${closure.reason}`,
        blind: true,
      };
    case "changed":
      return changed(describe(closure.path, closure.changedAtMs));
    case "unchanged":
      return { kind: "unchanged", label: child.label, entries, closure };
  }
}

async function realpathOr(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT")
      return `(missing) ${path}`;
    throw err;
  }
}

/** `paths`, each directory followed by its direct entries. */
async function expand(paths: readonly string[]): Promise<string[]> {
  const out: string[] = [];
  for (const path of paths) {
    out.push(path);
    let s;
    try {
      s = await stat(path);
    } catch (err) {
      // Reported by `firstChanged` as gone.
      if ((err as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw err;
    }
    if (s.isDirectory()) {
      for (const entry of await readdir(path)) out.push(join(path, entry));
    }
  }
  return out;
}

const STAT_BATCH = 64;

/** The first of `paths` that changed since `sinceMs` (or is gone), described; `null` when none did. */
async function firstChanged(
  paths: readonly string[],
  sinceMs: number,
): Promise<string | null> {
  for (let i = 0; i < paths.length; i += STAT_BATCH) {
    const batch = paths.slice(i, i + STAT_BATCH);
    const found = await Promise.all(
      batch.map(async (path) => {
        try {
          const { ctimeMs } = await stat(path);
          return ctimeMs >= sinceMs ? describe(path, ctimeMs) : null;
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code === "ENOENT") {
            return `${path} is gone`;
          }
          throw err;
        }
      }),
    );
    const hit = found.find((f) => f !== null);
    if (hit !== undefined) return hit;
  }
  return null;
}

function describe(path: string, changedAtMs: number): string {
  return `${path} changed at ${new Date(changedAtMs).toISOString()}`;
}
