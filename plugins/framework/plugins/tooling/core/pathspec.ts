// Queries over a sorted path list: a directory's subtree (`pathsUnder`) and
// pathspec globs (`globPaths`) — the ONE matcher both the plain repo
// set (`repoFilesOver`) and the check runner's tree snapshot (`read-set.ts`)
// answer `glob(pattern)` with, so a check's recorded glob fact replays to the
// same answer the check was given.

/**
 * First index in `sorted` whose path is `>= key`, comparing UTF-16 code units
 * — the order `Array.prototype.sort()` produces, which every path source uses.
 */
function lowerBound(sorted: readonly string[], key: string): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid]! < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Every path in `sorted` under directory `dir` (no trailing slash; "" = all of
 * it), recursive, in order, as a fresh array. `sorted` must be in
 * `Array.prototype.sort()` order. Two binary searches and a slice — never a
 * scan of the list.
 *
 * In a lexicographically sorted list a directory's files are one contiguous
 * run, `[dir + "/", dir + "0")`: "0" is the code unit right after "/", so a
 * path sorts inside that range iff it starts with `dir/`.
 */
export function pathsUnder(sorted: readonly string[], dir: string): string[] {
  if (dir === "") return sorted.slice();
  return sorted.slice(
    lowerBound(sorted, `${dir}/`),
    lowerBound(sorted, `${dir}0`),
  );
}

// `<dir>/**`: a literal directory — no glob magic, no leading `:` pathspec
// magic — followed by `/**`. The subtree form `ctx.repo().under(dir)` records;
// see `globPaths`.
const SUBTREE_GLOB = /^([^:*?[][^*?[]*)\/\*\*$/;

/** Matches every repo-relative path: the answer for a pathspec not understood. */
const EVERY_PATH = /^/;

/** The long-form magic words whose body is still a plain path or glob. */
const UNDERSTOOD_MAGIC = new Set(["glob", "literal", "top"]);

interface PathspecBody {
  body: string;
  /** `:(literal)`: no wildcard at all, the body is a path. */
  literal: boolean;
}

/**
 * The pathspec's body as a repo-relative path or glob, or `null` when the
 * pathspec is not one this translator can prove it reads. Every check scans
 * from the repo root, so git reads `.` as the whole tree and `./x` as `x`.
 *
 * Fails SAFE, not open: an unknown spelling is the whole tree (an unnecessary
 * re-run), never a guess that may match nothing (`"."` once read as a file
 * named `.`, so a new offender replayed a cached PASS). Long-form magic keeps
 * its body only for `glob` / `literal` / `top`; short magic (`:!`, `:^`, `:/`),
 * any other word (`icase`: a case-sensitive regex would under-match), a `\`
 * escape and a POSIX class (`[:alpha:]`) are the whole tree.
 */
function pathspecBody(pathspec: string): PathspecBody | null {
  let body = pathspec;
  let literal = false;
  if (body.startsWith(":(")) {
    const close = body.indexOf(")");
    if (close < 0) return null;
    const words = body
      .slice(2, close)
      .split(",")
      .map((w) => w.trim());
    if (!words.every((w) => UNDERSTOOD_MAGIC.has(w))) return null;
    literal = words.includes("literal");
    body = body.slice(close + 1);
  } else if (body.startsWith(":")) {
    return null;
  }
  body = body.replace(/\/{2,}/g, "/");
  while (body.startsWith("./")) body = body.slice(2);
  if (body === "" || body === ".") return null;
  if (body.split("/").some((seg) => seg === "." || seg === "..")) return null;
  if (!literal && (body.includes("\\") || body.includes("[:"))) return null;
  return { body, literal };
}

/** `^<path>(/.*)?$`: the path itself or anything under it (git's dir prefix). */
function literalPrefix(path: string): string {
  const esc = path.replace(/\/+$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return `^${esc}(/.*)?$`;
}

/** A wildcard body as a regex source, or `null` when it is not one it can read. */
function globSource(body: string): string | null {
  let out = "";
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (ch === "*") {
      // `**` → `.*` and CONSUME a following `/` so zero intermediate segments
      // still match (superset). A single `*` → `.*` (spans `/`, a superset of
      // git-glob semantics — safe).
      if (body[i + 1] === "*") {
        out += ".*";
        i++;
        if (body[i + 1] === "/") i++;
      } else {
        out += ".*";
      }
    } else if (ch === "?") out += ".";
    else if (ch === "[") {
      const end = body.indexOf("]", i);
      if (end < 0) {
        out += "\\[";
      } else {
        // git's negated class is `[!…]`; in a regex `!` is a member. A class
        // whose `]` is its first member (`[]a]`) is not read.
        const cls = body.slice(i + 1, end);
        const negated = cls.startsWith("!") || cls.startsWith("^");
        const members = negated ? cls.slice(1) : cls;
        if (members === "") return null;
        out += `[${negated ? "^" : ""}${members}]`;
        i = end;
      }
    } else out += ch.replace(/[.+^${}()|\\/]/g, "\\$&");
  }
  return `^${out}$`;
}

/**
 * Translate a git pathspec into a SUPERSET-SAFE regex. Erring toward
 * OVER-matching is the load-bearing invariant: an over-broad match set only
 * causes an unnecessary re-check, never a missed invalidation (a stale PASS).
 * This regex feeds `pathspecFingerprint` — the H9 new-matcher guard — so it MUST
 * be a superset of the true `git grep -l … -- <pathspec>` file set, or a brand-
 * new matching file could slip past unrecorded.
 *
 * Handles: the whole tree (`.`, `./`, and every spelling `pathspecBody`
 * cannot read — see there), leading `./` and repeated `/`, long-form magic
 * (`:(glob)…`, stripped first; `:(literal)` a plain path), `**` and `*` (both
 * mapped to `.*`, spanning `/` — a superset of git-glob's `*` which does not),
 * a double-star followed by a slash (the trailing slash is folded into the `.*`
 * so zero intermediate segments still match — `plugins/[**]/x.ts` matches
 * `plugins/x.ts`), `?` → `.`, and `[…]` / `[!…]` char classes. Every body also
 * matches itself OR anything under it, as git does (a wildcard pathspec
 * selects the file literally named so too); a class that does not compile is
 * the whole tree.
 */
export function pathspecToRegex(pathspec: string): RegExp {
  const read = pathspecBody(pathspec);
  if (read === null) return EVERY_PATH;
  const prefix = literalPrefix(read.body);
  if (read.literal || !/[*?[]/.test(read.body)) return new RegExp(prefix);
  const glob = globSource(read.body);
  if (glob === null) return EVERY_PATH;
  try {
    return new RegExp(`${glob}|${prefix}`);
  } catch (err) {
    if (err instanceof SyntaxError) return EVERY_PATH;
    throw err;
  }
}

/**
 * Every path in `sorted` (`Array.prototype.sort()` order) matching `pattern`,
 * a git pathspec read SUPERSET-SAFE (see `pathspecToRegex`): a caller that needs
 * an exact set filters the answer.
 *
 * `**` and `<dir>/**` — what `RepoFiles.all()` / `.under(dir)` record — are one
 * contiguous run of the sorted list: two binary searches instead of a regex
 * over every path. Same answer as the regex, except for a path holding a line
 * terminator, which the regex's `.` never matches and the range includes — the
 * superset side.
 */
export function globPaths(
  sorted: readonly string[],
  pattern: string,
): string[] {
  const subtree = pattern === "**" ? "" : SUBTREE_GLOB.exec(pattern)?.[1];
  if (subtree !== undefined) return pathsUnder(sorted, subtree);
  const re = pathspecToRegex(pattern);
  return sorted.filter((p) => re.test(p));
}
