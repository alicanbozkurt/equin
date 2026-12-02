import { join } from "node:path";
import {
  dataDirName,
  PG_DIR,
  resolveClusterDir,
} from "@plugins/database/plugins/embedded/server";
import { estimateWindowSeconds } from "../../core";
import { canCloneIn } from "./copy";
import { countDatabases, diskUsage } from "./upgrade";

/** What landing a release would do to this machine's cluster: move it from `from` to `to`, offline about `estimateSeconds`. */
export interface UpgradeNotice {
  from: number;
  to: number;
  estimateSeconds: number;
}

/**
 * The notice an update gives when the release declares a newer PostgreSQL
 * major than this machine's cluster runs ("This update moves your database to
 * PostgreSQL 19 (about 3 minutes offline)"): the cluster's major from its
 * pointer, the window's estimate from its database count and copy mode — the
 * same `estimateWindowSeconds` the plan uses. `null` when the release declares
 * no newer major, or there is no cluster yet.
 *
 * The data size is read (`du`, seconds on tens of GB) only when the disk
 * cannot clone, where the byte copy is part of the window; the answer is kept
 * per (release major, cluster major), so a status recomputed on every ref
 * move does not re-walk the data dir.
 */
export async function upgradeNoticeFor(
  releaseMajor: number,
  pgDir: string = PG_DIR,
): Promise<UpgradeNotice | null> {
  const cluster = await resolveClusterDir(pgDir);
  if (cluster.kind !== "cluster" || cluster.major >= releaseMajor) return null;
  const key = `${pgDir}:${cluster.major}->${releaseMajor}`;
  let notice = notices.get(key);
  if (notice === undefined) {
    notice = readNotice(pgDir, cluster.major, releaseMajor);
    notices.set(key, notice);
    notice.catch(() => notices.delete(key));
  }
  return notice;
}

const notices = new Map<string, Promise<UpgradeNotice>>();

async function readNotice(
  pgDir: string,
  from: number,
  to: number,
): Promise<UpgradeNotice> {
  const dataDir = join(pgDir, dataDirName(from));
  const [databases, clone] = await Promise.all([
    countDatabases(dataDir),
    canCloneIn(pgDir),
  ]);
  return {
    from,
    to,
    estimateSeconds: estimateWindowSeconds({
      databases,
      mode: clone ? "clone" : "copy",
      dataBytes: clone ? 0 : await diskUsage(dataDir),
    }),
  };
}
