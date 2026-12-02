import type { Pool } from "pg";
import { z } from "zod";
import { queryOne, queryRows } from "@plugins/database/plugins/sql-rows/core";

// Putting a leased pool member back into the state a suite expects, in place:
// no `DROP DATABASE` (a forced checkpoint) and, when the suite left the
// baseline's schema alone, no file created or removed. See
// ../../core/internal/pool-name.ts for why.

// Schemas Postgres owns. A per-backend temp schema (`pg_temp_<n>`,
// `pg_toast_temp_<n>`) outlives its session as an empty namespace, reused by
// the next backend in that slot — not something a suite left.
const SYSTEM_SCHEMA_SQL = `nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast') AND nspname !~ '^pg_(toast_)?temp_'`;

// The first OID a user object can get: initdb's objects are all below it.
const FIRST_NORMAL_OID = 16384;

const qident = (name: string): string => `"${name.replaceAll('"', '""')}"`;

// A kept table's name: unqualified (in `public`, on the search path) or
// `schema.table` (a queue schema's ledger).
const qtable = (name: string): string => name.split(".").map(qident).join(".");

/**
 * End every other session on the member — a killed run's, or one a finished
 * suite left open — waiting for each to exit, so its temp tables, LISTENs,
 * advisory locks and session settings go with it (what `DROP DATABASE … WITH
 * (FORCE)` did).
 */
export async function endOtherSessions(member: Pool): Promise<void> {
  const rows = await queryRows(member, {
    sql: `SELECT pid, pg_terminate_backend(pid, 10000) AS ended FROM pg_stat_activity
          WHERE datname = current_database() AND pid <> pg_backend_pid()`,
    row: z.object({ pid: z.number(), ended: z.boolean() }),
  });
  const stuck = rows.filter((r) => !r.ended).map((r) => r.pid);
  if (stuck.length > 0) {
    throw new Error(
      `test pool: sessions ${stuck.join(", ")} on ${await currentDb(member)} did not exit within 10 s of pg_terminate_backend`,
    );
  }
}

async function currentDb(member: Pool): Promise<string> {
  return (
    await queryOne(member, {
      sql: "SELECT current_database()::text AS name",
      row: z.object({ name: z.string() }),
    })
  ).name;
}

/**
 * The member's schema and kept rows as one hash: per database-local catalog,
 * its row count and the xmin of every row (so any DDL — a new object, a
 * dropped one, an ALTER, a TRUNCATE's new relfilenode, a COMMENT — moves it,
 * while VACUUM / ANALYZE's in-place updates do not), the database's own
 * settings, and the full content of each kept table. Statistics are left out:
 * ANALYZE rewrites them as rows change.
 */
export async function fingerprint(
  member: Pool,
  keptTables: readonly string[],
): Promise<string> {
  const catalogs = await queryRows(member, {
    sql: `SELECT relname::text AS name FROM pg_class
          WHERE relnamespace = 'pg_catalog'::regnamespace AND relkind = 'r' AND NOT relisshared
            AND relname NOT IN ('pg_statistic', 'pg_statistic_ext_data', 'pg_largeobject')
          ORDER BY 1`,
    row: z.object({ name: z.string() }),
  });
  const part = (k: string, from: string, by: string): string =>
    `SELECT '${k.replaceAll("'", "''")}' AS k, count(*)::text || ':' || coalesce(md5(string_agg(${by}, ',' ORDER BY ${by})), '') AS v FROM ${from}`;
  const parts = [
    ...catalogs.map(({ name }) =>
      part(
        name,
        `pg_catalog.${qident(name)}` +
          (name === "pg_namespace"
            ? ` WHERE nspname !~ '^pg_(toast_)?temp_'`
            : ""),
        "xmin::text",
      ),
    ),
    part(
      "db_role_setting",
      "pg_db_role_setting WHERE setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())",
      "setconfig::text",
    ),
    // A kept table that is not there (a suite dropped it) is a fingerprint
    // like any other, never a failed read: the member then differs from its
    // record and is reset, rather than failing every lease of its baseline.
    ...(await presentTables(member, keptTables)).map(({ t, present }) =>
      present
        ? part(`kept:${t}`, `${qtable(t)} t`, "t::text")
        : `SELECT '${`kept:${t}`.replaceAll("'", "''")}' AS k, 'missing' AS v`,
    ),
  ];
  return (
    await queryOne(member, {
      sql: `SELECT md5(string_agg(k || '=' || v, '|' ORDER BY k)) AS fp FROM (${parts.join(" UNION ALL ")}) parts`,
      row: z.object({ fp: z.string() }),
    })
  ).fp;
}

/** Each of `tables` (resolved on the search path), and whether it exists. */
async function presentTables(
  member: Pool,
  tables: readonly string[],
): Promise<{ t: string; present: boolean }[]> {
  if (tables.length === 0) return [];
  const rows = await queryRows(member, {
    sql: `SELECT t, to_regclass(q) IS NOT NULL AS present FROM unnest($1::text[], $2::text[]) AS k(t, q)`,
    params: [[...tables], tables.map(qtable)],
    row: z.object({ t: z.string(), present: z.boolean() }),
  });
  return rows;
}

/** Sequences currently called, `[last_value, is_called]` by qualified name. */
export async function calledSequences(
  member: Pool,
): Promise<Record<string, [string, boolean]>> {
  const rows = await queryRows(member, {
    sql: `SELECT format('%I.%I', schemaname, sequencename) AS name, last_value::text AS last
          FROM pg_sequences WHERE last_value IS NOT NULL`,
    row: z.object({ name: z.string(), last: z.string() }),
  });
  return Object.fromEntries(rows.map((r) => [r.name, [r.last, true]]));
}

/**
 * The schema is the baseline's: put its rows back. Every non-kept table is
 * emptied (triggers and foreign keys off, as a restore would), what had rows
 * is vacuumed back to zero pages, and every sequence restarts where the
 * baseline left it.
 */
export async function clearRows(
  member: Pool,
  keptTables: readonly string[],
  sequences: Record<string, [string, boolean]>,
): Promise<void> {
  // Kept tables are resolved as the fingerprint resolves them (`qtable`), so
  // the two always agree on which tables are kept.
  const candidates = (
    await queryRows(member, {
      sql: `SELECT format('%I.%I', n.nspname, c.relname) AS name
            FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE c.relkind = 'r' AND n.${SYSTEM_SCHEMA_SQL}
              AND c.oid NOT IN (SELECT to_regclass(q)::oid FROM unnest($1::text[]) AS q
                                WHERE to_regclass(q) IS NOT NULL)`,
      params: [keptTables.map(qtable)],
      row: z.object({ name: z.string() }),
    })
  ).map((t) => t.name);
  if (candidates.length > 0) {
    const filled = await queryRows(member, {
      sql: candidates
        .map(
          (t) =>
            `SELECT '${t.replaceAll("'", "''")}' AS name WHERE EXISTS (SELECT 1 FROM ${t})`,
        )
        .join(" UNION ALL "),
      row: z.object({ name: z.string() }),
    });
    if (filled.length > 0) {
      const names = filled.map((r) => r.name);
      await member.query(
        [
          "BEGIN",
          "SET LOCAL session_replication_role = replica",
          ...names.map((t) => `DELETE FROM ${t}`),
          "COMMIT",
        ].join(";\n"),
      );
      // Dead rows gone and the heap truncated to zero pages, as a fresh table.
      await member.query(`VACUUM ${names.join(", ")}`);
    }
  }
  await member.query(
    `SELECT setval(seqrelid, seqstart, false) FROM pg_sequence`,
  );
  for (const [seq, [last, called]] of Object.entries(sequences)) {
    await member.query("SELECT setval($1::regclass, $2::bigint, $3)", [
      seq,
      last,
      called,
    ]);
  }
}

/**
 * Back to template1's state: every user schema (and with it every extension,
 * table, function and type in it), event trigger, publication, large object,
 * foreign-data wrapper, cast, language and database setting dropped, and a
 * fresh `public` as initdb makes it.
 */
export async function resetToTemplate(
  member: Pool,
  dbName: string,
): Promise<void> {
  await member.query(`DO $reset$ DECLARE r record; BEGIN
    FOR r IN SELECT evtname FROM pg_event_trigger LOOP
      EXECUTE format('DROP EVENT TRIGGER %I', r.evtname); END LOOP;
    FOR r IN SELECT pubname FROM pg_publication LOOP
      EXECUTE format('DROP PUBLICATION %I', r.pubname); END LOOP;
    FOR r IN SELECT oid FROM pg_largeobject_metadata LOOP
      PERFORM lo_unlink(r.oid); END LOOP;
    FOR r IN SELECT extname FROM pg_extension WHERE oid >= ${FIRST_NORMAL_OID} LOOP
      EXECUTE format('DROP EXTENSION IF EXISTS %I CASCADE', r.extname); END LOOP;
    FOR r IN SELECT nspname FROM pg_namespace WHERE ${SYSTEM_SCHEMA_SQL} LOOP
      EXECUTE format('DROP SCHEMA %I CASCADE', r.nspname); END LOOP;
    FOR r IN SELECT fdwname FROM pg_foreign_data_wrapper WHERE oid >= ${FIRST_NORMAL_OID} LOOP
      EXECUTE format('DROP FOREIGN DATA WRAPPER IF EXISTS %I CASCADE', r.fdwname); END LOOP;
    FOR r IN SELECT castsource::regtype AS s, casttarget::regtype AS t FROM pg_cast WHERE oid >= ${FIRST_NORMAL_OID} LOOP
      EXECUTE format('DROP CAST IF EXISTS (%s AS %s) CASCADE', r.s, r.t); END LOOP;
    FOR r IN SELECT lanname FROM pg_language WHERE oid >= ${FIRST_NORMAL_OID} LOOP
      EXECUTE format('DROP LANGUAGE IF EXISTS %I CASCADE', r.lanname); END LOOP;
    CREATE SCHEMA public AUTHORIZATION pg_database_owner;
    GRANT USAGE ON SCHEMA public TO PUBLIC;
    COMMENT ON SCHEMA public IS 'standard public schema';
  END $reset$`);
  await member.query(`ALTER DATABASE ${qident(dbName)} RESET ALL`);
}

/**
 * What `resetToTemplate` could not take away: each database-local catalog
 * still holding a user object (OID ≥ 16384) other than the fresh `public`,
 * and the database's settings. Empty when the member is template1's state.
 */
export async function leftAfterReset(member: Pool): Promise<string[]> {
  const catalogs = await queryRows(member, {
    sql: `SELECT c.relname::text AS name FROM pg_class c
          JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'oid' AND NOT a.attisdropped
          WHERE c.relnamespace = 'pg_catalog'::regnamespace AND c.relkind = 'r' AND NOT c.relisshared
          ORDER BY 1`,
    row: z.object({ name: z.string() }),
  });
  const rows = await queryRows(member, {
    sql:
      catalogs
        .map(
          ({ name }) =>
            `SELECT '${name}' AS k, count(*)::int AS n FROM pg_catalog.${qident(name)} WHERE oid >= ${FIRST_NORMAL_OID}` +
            (name === "pg_namespace"
              ? ` AND nspname <> 'public' AND nspname !~ '^pg_(toast_)?temp_'`
              : ""),
        )
        .join(" UNION ALL ") +
      ` UNION ALL SELECT 'pg_db_role_setting', count(*)::int FROM pg_db_role_setting
          WHERE setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())`,
    row: z.object({ k: z.string(), n: z.number() }),
  });
  return rows.filter((r) => r.n > 0).map((r) => `${r.k} (${r.n})`);
}
