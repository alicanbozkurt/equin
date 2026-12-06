import { join } from "node:path";
import { cliExecContext } from "@plugins/infra/plugins/jobs/plugins/supervised-job/cli";
import { markDaemonRunningGood } from "@plugins/infra/plugins/deps/deps";
import { startDaemonOnDeclared } from "@plugins/infra/plugins/deps/plugins/daemon-binaries/deps";
import { packageCopyDir } from "@plugins/infra/plugins/deps/plugins/package-copy/deps";
import {
  postgresBinaries,
  postgresBinariesPrevious,
} from "@plugins/database/plugins/embedded/plugins/binaries/deps";
import { PG_MAJOR } from "../shared";

/**
 * Start the cluster on the server binaries main declares (`postgres-binaries`,
 * an install in the deps cache — never the checkout's `node_modules`, which a
 * `bun install` rewrites under a running postmaster). The gateway runs this
 * script from main's checkout, so a version main lands is what the next fresh
 * start runs; if that start fails, the cluster starts on the last binaries it
 * started on and a `daemon-binary-rollback` report is filed
 * (`infra/deps/daemon-binaries`).
 *
 * `start` gets the binaries' `bin` dir, and must leave no postmaster running
 * when it throws.
 *
 * Imported lazily by `start.ts`: a release's compiled `pg-start` is handed
 * its vendored binaries and never reaches the deps engine.
 */
export async function startOnDeclaredBinaries(
  start: (binDir: string) => Promise<void>,
  instance: string | undefined,
): Promise<void> {
  await startOn(postgresBinaries, start, instance);
}

/**
 * Start a cluster one major behind `PG_MAJOR` (its data not upgraded yet) on
 * the previous-major binaries main declares beside the current ones
 * (`postgres-binaries-previous`, an npm alias of `@embedded-postgres`), with
 * the same fallback as {@link startOnDeclaredBinaries} under a holder of its
 * own. `start` refuses binaries of another major than the cluster's, so a
 * previous-major alias still on `PG_MAJOR` (before the first bump) fails
 * loudly rather than opening the data dir.
 */
export async function startOnPreviousBinaries(
  start: (binDir: string) => Promise<void>,
): Promise<void> {
  await startOn(postgresBinariesPrevious, start, undefined);
}

/**
 * `instance`: the scratch cluster's postmaster is a daemon of its own on the
 * same binaries — holds and a failure mark of its own (`startDaemonDep`), so
 * its start never moves, frees or blocks the install the durable one runs.
 */
async function startOn(
  dep: typeof postgresBinaries,
  start: (binDir: string) => Promise<void>,
  instance: string | undefined,
): Promise<void> {
  await startDaemonOnDeclared(dep, {
    instance,
    exec: cliExecContext(),
    say: (line) => console.log(`pg: ${line}`),
    start: (ready) => start(join(packageCopyDir(ready), "native", "bin")),
  });
}

/**
 * A reattached postmaster started fine on what it runs: make that the
 * fallback — of the dependency the cluster's major starts on (the current
 * binaries for `PG_MAJOR`, the previous-major ones for a cluster behind).
 */
export async function markReattachedBinariesGood(
  clusterMajor: number,
  instance: string | undefined,
): Promise<void> {
  await markDaemonRunningGood(
    clusterMajor === PG_MAJOR ? postgresBinaries : postgresBinariesPrevious,
    { instance },
  );
}
