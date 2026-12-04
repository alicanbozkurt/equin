import {
  GitError,
  runGit,
  tryRunGit,
} from "@plugins/primitives/plugins/commit-list/server";

/**
 * Which of `relPaths` git ignores, by git's own rules (every `.gitignore`,
 * `info/exclude`, `core.excludesFile`) — never a second matcher that could
 * drift from them. A path git tracks — a tracked file, or a folder holding
 * one — is never ignored, as `git status` shows it; a path inside an ignored
 * folder is ignored whether or not it still exists. A checkout that is gone
 * throws (`WorktreeGoneError`): the caller says what that means for it.
 *
 * Two steps, each costing what it is asked: `check-ignore --no-index` matches
 * the rules alone, then one `ls-files` of the matched paths keeps what git
 * tracks — only when some path matched. Never `check-ignore` with the index:
 * it scans the whole index once PER PATH asked (~0.45 ms a path on a 29k-entry
 * index, 0.95 s for one rebase's batch of 2,000 paths, against 47 ms for the
 * rules alone), so a checkout watch's batch cost grew with the batch times the
 * repo (3,578 calls, 394 s summed in 5 min when 26 checkouts rebased at once).
 */
export async function ignoredPaths(
  root: string,
  relPaths: readonly string[],
): Promise<ReadonlySet<string>> {
  const matched = await matchingExcludes(root, relPaths);
  if (matched.size === 0) return matched;
  for (const t of await trackedAmong(root, [...matched])) matched.delete(t);
  return matched;
}

/**
 * Which of `relPaths` git's exclude rules match — `--no-index`, so the index
 * is not read: tracked paths are {@link trackedAmong}'s. Each path is asked
 * as `./<path>`, so a name that starts like pathspec magic (`:(glob)…`,
 * `:!…`) is read as a name (check-ignore refuses `--literal-pathspecs`).
 * Exit 1 is git's "none".
 */
async function matchingExcludes(
  root: string,
  relPaths: readonly string[],
): Promise<Set<string>> {
  if (relPaths.length === 0) return new Set();
  const args = ["check-ignore", "--no-index", "-z", "--stdin"];
  const res = await tryRunGit(args, root, {
    stdin: relPaths.map((p) => `./${p}\0`).join(""),
  });
  if (!res.ok && res.exitCode === 1) return new Set();
  if (!res.ok) {
    throw new GitError({
      args,
      cwd: root,
      exitCode: res.exitCode,
      stderr: res.stderr,
    });
  }
  return new Set(
    res.stdout
      .split("\0")
      .filter(Boolean)
      .map((p) => (p.startsWith("./") ? p.slice(2) : p)),
  );
}

/** The most argv bytes one `ls-files` call is given (macOS ARG_MAX is 1 MB). */
const PATHSPEC_CHUNK_BYTES = 128 * 1024;

/** `paths` cut into runs whose summed length stays under the argv budget. */
function chunked(paths: readonly string[]): string[][] {
  const chunks: string[][] = [];
  let chunk: string[] = [];
  let bytes = 0;
  for (const p of paths) {
    if (chunk.length > 0 && bytes + p.length + 1 > PATHSPEC_CHUNK_BYTES) {
      chunks.push(chunk);
      chunk = [];
      bytes = 0;
    }
    chunk.push(p);
    bytes += p.length + 1;
  }
  if (chunk.length > 0) chunks.push(chunk);
  return chunks;
}

/**
 * Of `relPaths`, those git tracks — a tracked file, or a folder holding one.
 * Git shows what it tracks whatever the exclude rules say (`git status
 * --ignored` lists such a folder's ignored files, not the folder). Literal
 * pathspecs, chunked under the argv limit; asked only about paths a rule
 * matched, which are rarely tracked.
 */
async function trackedAmong(
  root: string,
  relPaths: readonly string[],
): Promise<Set<string>> {
  const asked = new Set(relPaths);
  const tracked = new Set<string>();
  for (const chunk of chunked(relPaths)) {
    const out = await runGit(
      ["--literal-pathspecs", "ls-files", "-z", "--", ...chunk],
      root,
    );
    for (const path of out.split("\0")) {
      if (path === "") continue;
      if (asked.has(path)) tracked.add(path);
      for (
        let cut = path.indexOf("/");
        cut >= 0;
        cut = path.indexOf("/", cut + 1)
      ) {
        const dir = path.slice(0, cut);
        if (asked.has(dir)) tracked.add(dir);
      }
    }
  }
  return tracked;
}
