import { dirname } from "node:path";
import { z } from "zod";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import { defineWarmup } from "@plugins/infra/plugins/warmup/server";
import { isHostSingleton } from "@plugins/infra/plugins/paths/server";
import { majorUpgradeLog as log } from "./log";
import {
  PG_DIR,
  PG_PORT,
  PG_SOCKET_DIR,
  PG_USER,
} from "@plugins/database/plugins/embedded/server";
import { pgClientBin } from "@plugins/database/plugins/client-tools/server";
import { readStatus, upgradePaths } from "./files";
import { analyzeAfterUpgrade } from "./upgrade";

/**
 * The statistics pass after a major upgrade (`analyzeAfterUpgrade`:
 * `vacuumdb --analyze-in-stages --missing-stats-only`, then `--analyze-only`),
 * run by main's backend rather than by whatever ran the window: the window's
 * caller (main's convergence run, a release host's boot) holds the deploy or
 * the boot until it returns, and the pass takes minutes (P0 on main: 168 s +
 * 237 s) while the app already works on the new cluster.
 *
 * Its vacuumdb is the declared major's client (`pgClientBin`, the bundle's on
 * a release): the pass runs on the cluster the pointer names, which the
 * window made the declared major.
 *
 * `inProcess`: a restart mid-pass kills vacuumdb; the status still says
 * `running`, and the next boot's warm-up runs the whole pass again (analyze is
 * idempotent).
 */
export const analyzeJob = defineJob({
  name: "major-upgrade.analyze",
  description:
    "Updates the planner statistics on every database after a PostgreSQL major upgrade (vacuumdb --analyze-in-stages, then --analyze-only); the app works meanwhile, with coarser plans until it ends.",
  hold: "minutes",
  inProcess:
    "Two vacuumdb runs over the whole cluster, minutes long; a restart kills them, and the next boot's warm-up starts the pass again from the status record (idempotent).",
  input: z.object({}),
  event: z.never(),
  dedup: "singleton",
  async run() {
    const status = await readStatus(upgradePaths(PG_DIR));
    if (status?.state !== "committed" || status.analyze === "done") return;
    log.publish(
      `updating planner statistics after the PostgreSQL ${status.from} → ${status.to} upgrade`,
    );
    await analyzeAfterUpgrade(
      { pgDir: PG_DIR, socketDir: PG_SOCKET_DIR, port: PG_PORT, user: PG_USER },
      dirname(await pgClientBin("vacuumdb")),
    );
    log.publish("planner statistics updated");
  },
});

/**
 * The host singleton's boot (main on a desktop, the one backend of a release —
 * whose boot is what upgraded it) queues the pass when the last upgrade's status says it has not
 * finished (`pending`: the window just ran — it restarted this backend;
 * `running`: a restart cut it). One status read; nothing on any other boot.
 */
export const analyzeWarmup = defineWarmup({
  name: "major-upgrade.analyze-after-upgrade",
  description:
    "Queues the planner-statistics pass when the last PostgreSQL major upgrade has not finished it.",
  scope: "host",
  run: async () => {
    if (!isHostSingleton()) return;
    const status = await readStatus(upgradePaths(PG_DIR));
    if (
      status?.state === "committed" &&
      (status.analyze === "pending" || status.analyze === "running")
    )
      await analyzeJob.enqueue({});
  },
});
