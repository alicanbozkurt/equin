import { PG_CLIENT_TOOLS } from "@plugins/database/plugins/client-tools/core";
import {
  PG_DIR,
  PG_MAJOR,
  PG_PORT,
  PG_SOCKET_DIR,
  PG_USER,
  resolveClusterDir,
} from "@plugins/database/plugins/embedded/server";
import type { PgMajorUpgradeFailed, UpgradeStatus } from "../../core";
import { sideProblems, type ResolvedSides, type UpgradeSide } from "./binaries";
import type { ClusterControl } from "./control";
import { readStatus, upgradePaths } from "./files";
import { declaredFixups } from "./fixups";
import { runTool } from "./tool";
import { runUnattended, type UnattendedOutcome } from "./unattended";
import type { ResolveSides } from "./upgrade";

/**
 * What a release bundle vendors for the cluster (`framework/cli/release`'s
 * staged layout): the server binaries of the major it declares (`pg/`) and of
 * the one before (`pg-prev/`), each with the client tools of its own release,
 * and the compiled start script the gateway supervises the cluster with.
 */
export interface ReleaseBundlePg {
  /** `pg/native/bin` — `PG_BIN_DIR`. */
  serverBin: string;
  /** `pg-client/bin`. */
  clientBin: string;
  /** `pg-prev/native/bin` — `PG_PREV_BIN_DIR`. */
  prevServerBin: string;
  /** `pg-prev/client/bin`. */
  prevClientBin: string;
  /** `pg/pg-start`: the start script, which picks its binaries by the cluster's major. */
  startBin: string;
}

/**
 * The old side's client tools pg_upgrade runs (`check_bin_dir()`); the new
 * side carries every vendored one (`PG_CLIENT_TOOLS`), pg_upgrade among them.
 */
const OLD_CLIENT_TOOLS = ["pg_controldata", "pg_resetwal"] as const;

/**
 * Both sides of an upgrade from the bundle's vendored trees — never the deps
 * engine: a release host has no `bun install`, no network and no source. Each
 * side is checked to BE its major, as on a desktop (`resolveDeclaredSides`).
 */
export function releaseBundleSides(
  pg: ReleaseBundlePg,
  bundleMajor: number = PG_MAJOR,
): ResolveSides {
  return async (fromMajor): Promise<ResolvedSides> => {
    if (fromMajor !== bundleMajor - 1) {
      return {
        kind: "missing",
        from: [
          `the binaries of PostgreSQL ${fromMajor} (this release vendors only ${bundleMajor} and ${bundleMajor - 1})`,
        ],
        to: [],
      };
    }
    const from: UpgradeSide = {
      major: fromMajor,
      serverBin: pg.prevServerBin,
      clientBin: pg.prevClientBin,
    };
    const to: UpgradeSide = {
      major: bundleMajor,
      serverBin: pg.serverBin,
      clientBin: pg.clientBin,
    };
    const missing = {
      from: await sideProblems(from, OLD_CLIENT_TOOLS),
      to: await sideProblems(to, PG_CLIENT_TOOLS),
    };
    if (missing.from.length > 0 || missing.to.length > 0) {
      return { kind: "missing", ...missing };
    }
    return { kind: "ok", from, to };
  };
}

/** The start script's bound: its own readiness wait is 30 s, initdb and the base database a few more. */
const START_BOUND_MS = 5 * 60_000;

/**
 * A release host's boot as the window's control. Nothing runs yet when the
 * launcher boots — no gateway, no backend, no watchdog — so there is nothing
 * to hold, and the backend the gateway starts after the boot needs no restart.
 * Releasing the services is starting the cluster the pointer names, the way
 * the gateway would: the bundle's start script, which picks the binaries of
 * the cluster's major (`PG_BIN_DIR` / `PG_PREV_BIN_DIR`). It is left running
 * and the gateway's own start reattaches to it. PgBouncer is the gateway's to
 * start: nothing in the window needs it.
 */
export function releaseBootControl(
  pg: Pick<ReleaseBundlePg, "startBin">,
  say: (line: string) => void,
): ClusterControl {
  return {
    async holdBackends() {
      // No backend runs before the gateway starts: none to hold.
    },
    async restartBackends() {
      // The gateway starts the backend after the boot; `holdBackends` held none.
    },
    async holdServices() {
      // No watchdog runs before the gateway starts.
    },
    async releaseServices() {
      await startReleaseCluster(pg, say);
    },
  };
}

/** Start the cluster the pointer names with the bundle's start script (a reattach when it already runs). */
async function startReleaseCluster(
  pg: Pick<ReleaseBundlePg, "startBin">,
  say: (line: string) => void,
): Promise<void> {
  const out = await runTool("start", [pg.startBin], {
    timeoutMs: START_BOUND_MS,
  });
  for (const line of out.trimEnd().split("\n")) if (line) say(line);
}

/**
 * What a release host's boot must do about the cluster's major before the
 * gateway starts. Pure:
 *
 * - `recover` — a window was open when the host went down: `runUpgrade`
 *   finishes it (committed) or cleans up and retries (not), starting the
 *   cluster itself;
 * - `finish` — a committed upgrade left fixups to rerun: they need the cluster
 *   running;
 * - `upgrade` — the cluster is older than the bundle's binaries. `startOld`:
 *   the pre-check runs against the LIVE old cluster (pg_upgrade would
 *   otherwise start it itself), so it is started first — when the bundle can
 *   start it at all (one major behind); otherwise the plan answers `blocked`;
 * - `none` — nothing (no cluster yet: the start script initdb's one of the
 *   bundle's major; a cluster of it; or one NEWER, which the start script
 *   refuses loudly).
 */
export type BootUpgradeDue =
  | { kind: "none" }
  | { kind: "recover" }
  | { kind: "finish" }
  | { kind: "upgrade"; from: number; to: number; startOld: boolean };

export function bootUpgradeDue(input: {
  clusterMajor: number | null;
  bundleMajor: number;
  status: UpgradeStatus | null;
}): BootUpgradeDue {
  const { clusterMajor, bundleMajor, status } = input;
  if (status?.state === "upgrading") return { kind: "recover" };
  if (
    status?.state === "committed" &&
    (status.fixups === "failed" || status.pendingRestart.length > 0)
  ) {
    return { kind: "finish" };
  }
  if (clusterMajor !== null && clusterMajor < bundleMajor) {
    return {
      kind: "upgrade",
      from: clusterMajor,
      to: bundleMajor,
      startOld: clusterMajor === bundleMajor - 1,
    };
  }
  return { kind: "none" };
}

/**
 * A release host's boot, before the gateway starts: move the cluster to the
 * bundle's major when it is older (the bundle's `pg/` against the data dir's
 * `PG_VERSION`), with the same unattended run main's convergence uses
 * (`runUnattended`; design: research/2026-11-30-global-postgres-major-upgrade.md
 * §6 "Release hosts").
 *
 * The sequence, for an upgrade due:
 * 1. start the OLD cluster with the bundle's start script (on `pg-prev/`): the
 *    pre-check runs against the live cluster;
 * 2. `runUnattended` → `runUpgrade` — pre-check, then the window: `pg_ctl
 *    stop` on the old binaries, the clone, `pg_upgrade --swap`, the pointer
 *    swap, the start script again (now on `pg/`), the fixups. A failure up to
 *    the start rolls back and starts the old cluster again (marked, reported);
 * 3. the cluster is left RUNNING on whichever major it ended on; the gateway's
 *    start reattaches to it.
 *
 * The statistics pass is not run here: the status stays `analyze: "pending"`
 * and the backend runs it once it boots on the new cluster.
 *
 * A blocked plan is reported once per reason (`runUnattended`) and the boot
 * goes on: the start script starts the cluster on its own major (one behind:
 * `pg-prev/`). Throws when the outcome leaves no cluster to serve.
 */
export async function upgradeReleaseClusterAtBoot(opts: {
  pg: ReleaseBundlePg;
  say: (line: string) => void;
  fileReport: (report: PgMajorUpgradeFailed) => Promise<void>;
}): Promise<UnattendedOutcome | { kind: "none" }> {
  const { pg, say, fileReport } = opts;
  const cluster = await resolveClusterDir(PG_DIR);
  const due = bootUpgradeDue({
    clusterMajor: cluster.kind === "cluster" ? cluster.major : null,
    bundleMajor: PG_MAJOR,
    status: await readStatus(upgradePaths(PG_DIR)),
  });
  if (due.kind === "none") return { kind: "none" };

  if (due.kind === "finish" || (due.kind === "upgrade" && due.startOld)) {
    say(
      due.kind === "upgrade"
        ? `the cluster is PostgreSQL ${due.from}, this release runs ${due.to}: starting it for the live pre-check`
        : "a committed upgrade left work to finish: starting the cluster",
    );
    await startReleaseCluster(pg, say);
  }

  const outcome = await runUnattended({
    host: {
      pgDir: PG_DIR,
      socketDir: PG_SOCKET_DIR,
      port: PG_PORT,
      user: PG_USER,
      control: releaseBootControl(pg, say),
      fixups: await declaredFixups(),
      say,
      fileReport,
    },
    resolveSides: releaseBundleSides(pg),
  });
  if (outcome.kind === "failed" && !outcome.stillServing) {
    throw new Error(
      `${outcome.line}: no cluster to serve — the pointer names the data dir it ended on, the old one was never modified`,
    );
  }
  say(outcome.line);
  return outcome;
}
