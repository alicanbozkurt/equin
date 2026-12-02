import { z } from "zod";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import { Log } from "@plugins/primitives/plugins/log-channels/server";
import { PG_DIR } from "@plugins/database/plugins/embedded/server";
import { sweepRetainedDirs } from "./upgrade";

const log = Log.channel("major-upgrade");

/**
 * Daily: once a major upgrade's revert window (30 days) has passed, delete the
 * data dir it started from — and a reverted cluster set aside, likewise. The
 * deadline is a date, and nothing signals a date passing, so this is a
 * scheduled job; it reads one small status file and does nothing on almost
 * every day.
 *
 * Main only (`perWorktree` unset): the cluster is the machine's, one per host.
 */
export const oldDirRetentionJob = defineJob({
  name: "major-upgrade.old-dir-retention",
  description:
    "Deletes the previous PostgreSQL major's data dir 30 days after the cluster was upgraded from it, once it can no longer be reverted to.",
  // An `rm -rf` of a data dir: tens of GB of files on the author's machine.
  hold: "minutes",
  inProcess:
    "One status read and at most one directory removal, idempotent: a restart mid-removal leaves the rest for tomorrow's run, which removes it again.",
  input: z.object({}),
  event: z.never(),
  dedup: "singleton",
  schedule: { cron: "30 4 * * *" },
  async run() {
    await sweepRetainedDirs(PG_DIR, Date.now(), (line) => log.publish(line));
  },
});
