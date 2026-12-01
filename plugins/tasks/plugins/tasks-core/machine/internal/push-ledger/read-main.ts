/**
 * The git read behind the ledger. Deliberately DB-free, so `read-main.test.ts`
 * can exercise it against a throwaway repo with no database and no plugin
 * runtime — the same split `attempt-work` keeps between `measure.ts` and
 * `work.ts`.
 */
import { runGit } from "@plugins/primitives/plugins/commit-list/server";
import {
  TRAILER_LOG_FORMAT,
  parseTrailerLog,
  type TrailerCommit,
} from "../../../core";

/**
 * `main`'s trailer-bearing commits, newest first, as of `tip` (a sha or a
 * ref name).
 *
 * `since` bounds the walk; `null` walks the whole history, which is only the
 * right answer for an empty ledger. `coveredTip`, when given, excludes every
 * commit reachable from it (`tip ^coveredTip`): the commits a previous walk
 * of that tip already offered, so a `main` advance reads only what it added.
 * Throws on any git failure — a failed read
 * must never resolve to "no commits landed", which is the exact absorbable
 * emptiness this design exists to remove.
 */
export async function readMainCommits(
  mainRepoRoot: string,
  since: Date | null,
  tip: string,
  coveredTip?: string,
): Promise<TrailerCommit[]> {
  const raw = await runGit(
    [
      "log",
      "--no-color",
      ...(since ? [`--since=${since.toISOString()}`] : []),
      `--format=${TRAILER_LOG_FORMAT}`,
      tip,
      ...(coveredTip ? [`^${coveredTip}`] : []),
    ],
    mainRepoRoot,
  );
  return parseTrailerLog(raw);
}
