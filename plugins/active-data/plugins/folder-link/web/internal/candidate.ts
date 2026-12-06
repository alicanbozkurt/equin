/**
 * Where a backticked folder candidate would be on the computer's disk, before
 * anything is asked of it:
 *
 * - `path` — the absolute (or `~`-rooted) path a stat would read;
 * - `base` — the folder it starts from: `/`, `~`, or the host's checkout root
 *   for a relative path;
 * - `head` — its first segment, the name `base` must hold for the path to be
 *   there at all; `null` when the first segment is `.` / `..` (no name to look
 *   up) or the path is the base itself.
 *
 * `null`: a relative path with no checkout to be relative to.
 */
export interface FolderCandidate {
  path: string;
  base: string;
  head: string | null;
}

export function folderCandidate(
  text: string,
  root: string | undefined,
): FolderCandidate | null {
  if (text.startsWith("/")) return candidate(text, "/", text.slice(1));
  if (text.startsWith("~/")) return candidate(text, "~", text.slice(2));
  if (root === undefined) return null;
  return candidate(`${root}/${text}`, root, text);
}

function candidate(path: string, base: string, rest: string): FolderCandidate {
  const first = rest.split("/")[0] ?? "";
  const head = first === "" || first === "." || first === ".." ? null : first;
  return { path, base, head };
}

/**
 * Whether a folder whose child names are `children` holds `name`. Compared
 * without case or accent encoding (NFC): the Mac's disk ignores both (`/users`
 * opens `/Users`, a composed `é` opens a decomposed one), and a false "holds"
 * only costs the stat that follows.
 */
export function holdsName(
  children: readonly { name: string }[],
  name: string,
): boolean {
  const wanted = foldName(name);
  return children.some((child) => foldName(child.name) === wanted);
}

function foldName(name: string): string {
  return name.normalize("NFC").toLowerCase();
}
