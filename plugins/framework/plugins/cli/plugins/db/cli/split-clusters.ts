import { z } from "zod";
import { rename, writeFile } from "node:fs/promises";
import { readFile } from "@plugins/packages/plugins/timed-fs/core";
import type { CliAction } from "@plugins/framework/plugins/cli/core";
import {
  buildConnectionString,
  DATABASE_CONFIG_PATH,
  type ClusterEndpoints,
  type DatabaseConfigFile,
} from "@plugins/database/core";
import { createDbClient } from "@plugins/database/plugins/connection/server";
import { PG_SCRATCH_SERVICE_NAME } from "@plugins/database/plugins/embedded/server";
import { PGBOUNCER_SCRATCH_SERVICE_NAME } from "@plugins/database/plugins/pgbouncer/server";
import { laneUser } from "@plugins/database/plugins/pgbouncer/core";
import { queryOne } from "@plugins/database/plugins/sql-rows/core";
import {
  clusterEndpoints,
  splitDatabaseConfig,
} from "@plugins/infra/plugins/launcher/server";

/**
 * `./equin db split-clusters` — turn on the split of this host's databases
 * between the durable and the scratch cluster (decision D46). Dry run by
 * default; `--apply` writes it.
 *
 * The switch is one write: `clusters` in `database.json`
 * (`splitDatabaseConfig`). From then on, code that names a cluster reads it:
 * a new worktree's fork, the test pool, migration shadows and fork temps are
 * made in the scratch cluster; main's and each composition's database stay in
 * the durable one. Nothing is moved here and nothing restarts:
 *
 * - code from before the split reads the legacy keys, which keep naming the
 *   durable cluster, so it reaches every database where it was made;
 * - a worktree's database made before the split moves at its first build on
 *   split-aware code (`moveToOwnCluster`), its backend held down meanwhile;
 * - the durable cluster's idle test-pool members and leftovers go by their
 *   sweeps, a reaped worktree's database by the reaper, in either cluster.
 *
 * Refused unless the scratch cluster and its PgBouncer are supervised and
 * answer, the background lane included.
 */
const run: CliAction<[], { apply?: boolean }> = async (opts) => {
  const file = JSON.parse(
    await readFile(DATABASE_CONFIG_PATH, "utf-8"),
  ) as DatabaseConfigFile;
  if (file.clusters !== undefined) {
    console.log("This host's databases are already split; nothing to do.");
    return;
  }
  const names = new Set(file.services.map((s) => s.name));
  for (const service of [
    PG_SCRATCH_SERVICE_NAME,
    PGBOUNCER_SCRATCH_SERVICE_NAME,
  ])
    if (!names.has(service))
      throw new Error(
        `The gateway does not supervise "${service}" (${DATABASE_CONFIG_PATH}): ` +
          "the scratch cluster comes with the dev gateway (main's follow, or ./equin start). Nothing was written.",
      );
  const durable = clusterEndpoints("durable");
  if (
    file.connection.host !== durable.connection.host ||
    file.connection.port !== durable.connection.port ||
    file.connection.user !== durable.connection.user
  )
    throw new Error(
      `${DATABASE_CONFIG_PATH} reaches Postgres at ${file.connection.host}:${file.connection.port} ` +
        `as ${file.connection.user}, not the embedded durable cluster ` +
        `(${durable.connection.host}:${durable.connection.port}): this host's databases are not the ` +
        "embedded clusters' to split. Nothing was written.",
    );
  const scratch = clusterEndpoints("scratch");
  await assertAnswers(scratch);
  const split = splitDatabaseConfig(file);
  console.log(
    [
      "Split this host's databases (decision D46):",
      `  durable  ${durable.connection.host} — main's and each composition's database (unchanged)`,
      `  scratch  ${scratch.connection.host} — every new worktree fork, the test pool, migration shadows`,
      "",
      "  A worktree's database made before now moves into the scratch cluster at its next build.",
      "  Code from before the split keeps reaching the durable cluster, unchanged.",
    ].join("\n"),
  );
  if (opts.apply !== true) {
    console.log("\nDry run: pass --apply to write it.");
    return;
  }
  const temp = `${DATABASE_CONFIG_PATH}.split-${process.pid}`;
  await writeFile(temp, JSON.stringify(split, null, 2) + "\n");
  await rename(temp, DATABASE_CONFIG_PATH);
  console.log(
    `\nWritten: ${DATABASE_CONFIG_PATH}.\n` +
      "A process reads it once: main's backend sees the split at its next " +
      "deploy (until then its fork jobs still fork into the durable cluster, " +
      "and each worktree's build moves its database).",
  );
};

/** The scratch cluster answers directly and through its PgBouncer, as each lane's role. */
async function assertAnswers(scratch: ClusterEndpoints): Promise<void> {
  const { connection, pgbouncer } = scratch;
  if (pgbouncer === undefined)
    throw new Error("The scratch cluster has no PgBouncer endpoint.");
  const probes = [
    {
      what: "the scratch Postgres",
      url: buildConnectionString(connection, "postgres"),
    },
    {
      what: "the scratch PgBouncer (interactive lane)",
      url: buildConnectionString(
        { host: pgbouncer.host, port: pgbouncer.port, user: connection.user },
        "postgres",
      ),
    },
    {
      what: "the scratch PgBouncer (background lane)",
      url: buildConnectionString(
        {
          host: pgbouncer.host,
          port: pgbouncer.port,
          user: laneUser(connection.user, "background"),
        },
        "postgres",
      ),
    },
  ];
  for (const probe of probes) {
    const client = createDbClient({
      name: "admin-short-lived",
      connectionString: probe.url,
    });
    try {
      await client.connect();
      await queryOne(client, {
        sql: "SELECT 1 AS one",
        row: z.object({ one: z.number() }),
      });
    } catch (err) {
      throw new Error(
        `${probe.what} does not answer (${err instanceof Error ? err.message : String(err)}). Nothing was written.`,
        { cause: err },
      );
    } finally {
      await client.end();
    }
  }
}

export default run;
