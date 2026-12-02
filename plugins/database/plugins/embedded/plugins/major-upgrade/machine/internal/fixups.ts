import { z } from "zod";
import { loadCollectedDir } from "@plugins/framework/plugins/tooling/plugins/collected-dir/core";
import { buildConnectionString } from "@plugins/database/core";
import {
  createDbClient,
  withQueryDeadline,
} from "@plugins/database/plugins/connection/server";
import { queryRows } from "@plugins/database/plugins/sql-rows/core";
import { pgUpgradeFixupEntries } from "../../core/pg-upgrade-fixup.generated";
import {
  isMajorUpgradeFixup,
  type FixupSession,
  type MajorUpgradeFixup,
} from "../../core";
import { forEachLimited } from "./tool";

/**
 * Every declared fixup: each plugin's `pg-upgrade-fixup/index.ts`, collected
 * by codegen. Strict: a fixup that fails to load would otherwise read as "no
 * fixup" and the upgrade would skip work the new major needs.
 */
export async function declaredFixups(): Promise<MajorUpgradeFixup[]> {
  return loadCollectedDir<MajorUpgradeFixup>(pgUpgradeFixupEntries, {
    isItem: isMajorUpgradeFixup,
    strict: true,
    label: "major-upgrade fixup",
  });
}

/** Where the fixups connect: the upgraded cluster's own socket, as its superuser. */
export interface ClusterAddress {
  socketDir: string;
  port: number;
  user: string;
}

/** A fixup statement may rewrite a table (the search index): bounded far above that. */
const FIXUP_STATEMENT_DEADLINE_MS = 30 * 60_000;

/**
 * Run `fixups` on every connectable database of the cluster at `address`, in
 * parallel across databases (`jobs` at once; P0: 118 s one database after
 * another on main, ~10 s in parallel). Each database runs the fixups in order
 * on one session. Every database is tried; the failures are thrown together.
 */
export async function runFixups(
  address: ClusterAddress,
  fixups: readonly MajorUpgradeFixup[],
  jobs: number,
  say: (line: string) => void,
): Promise<{ databases: number }> {
  if (fixups.length === 0) return { databases: 0 };
  const databases = await listDatabases(address);
  say(
    `running ${fixups.map((f) => f.id).join(", ")} on ${databases.length} databases (${jobs} at once)`,
  );
  await withQueryDeadline(
    {
      ms: FIXUP_STATEMENT_DEADLINE_MS,
      reason: "a major upgrade's fixup may rewrite a table",
    },
    () =>
      forEachLimited(databases, jobs, async (database) => {
        const client = createDbClient({
          name: "major-upgrade",
          connectionString: buildConnectionString(
            { host: address.socketDir, port: address.port, user: address.user },
            database,
          ),
        });
        await client.connect();
        try {
          const session: FixupSession = {
            database,
            rows: (sql, row) => queryRows(client, { sql, row }),
            execute: async (sql) => {
              await client.query(sql);
            },
          };
          for (const fixup of fixups) {
            try {
              await fixup.perDatabase(session);
            } catch (err) {
              throw new Error(
                `fixup ${fixup.id} on database "${database}": ${err instanceof Error ? err.message : String(err)}`,
                { cause: err },
              );
            }
          }
        } finally {
          await client.end();
        }
      }),
  );
  return { databases: databases.length };
}

async function listDatabases(address: ClusterAddress): Promise<string[]> {
  const client = createDbClient({
    name: "major-upgrade",
    connectionString: buildConnectionString(
      { host: address.socketDir, port: address.port, user: address.user },
      "postgres",
    ),
  });
  await client.connect();
  try {
    const rows = await queryRows(client, {
      sql: "SELECT datname FROM pg_database WHERE datallowconn AND NOT datistemplate ORDER BY datname",
      row: z.object({ datname: z.string() }),
    });
    return rows.map((r) => r.datname);
  } finally {
    await client.end();
  }
}
