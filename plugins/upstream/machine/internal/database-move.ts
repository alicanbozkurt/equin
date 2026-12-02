import { spawnCaptured } from "@plugins/infra/plugins/spawn/core";
import {
  parsePgMajorDeclaration,
  PG_MAJOR_DECLARATION_PATH,
} from "@plugins/database/plugins/embedded/server";
import {
  upgradeNoticeFor,
  type UpgradeNotice,
} from "@plugins/database/plugins/embedded/plugins/major-upgrade/machine";
import { upstreamReleaseNamespace } from "@plugins/upstream/core";

/**
 * What landing upstream's release `latest` would do to this machine's
 * database: the PostgreSQL major it declares (its `pg-major.json`, read at the
 * release's tag — data, so no code of the release runs) against the cluster's
 * (`upgradeNoticeFor`). `null` when it declares none newer — or no
 * declaration at all: a release from before the declaration was data, which
 * predates every major bump.
 */
export async function releaseDatabaseMove(
  root: string,
  remote: string,
  latest: string,
): Promise<UpgradeNotice | null> {
  const ref = `${upstreamReleaseNamespace(remote)}${latest}`;
  const r = await spawnCaptured(
    ["git", "show", `${ref}:${PG_MAJOR_DECLARATION_PATH}`],
    { cwd: root, timeoutMs: 30_000 },
  );
  if (r.exitCode !== 0) {
    // `fatal: path '…' does not exist in '…'`: a release older than the file.
    if (/does not exist in|exists on disk, but not in/.test(r.stderr))
      return null;
    throw new Error(
      `git show ${ref}:${PG_MAJOR_DECLARATION_PATH} failed (${r.ended}): ${r.stderr.trim()}`,
    );
  }
  return upgradeNoticeFor(parsePgMajorDeclaration(r.stdout));
}
