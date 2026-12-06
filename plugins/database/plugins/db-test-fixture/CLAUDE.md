# db-test-fixture

The sanctioned primitive for DB-backed test suites. `createTestDb()` leases an
isolated database on the running gateway-owned cluster and hands back a drizzle
handle, its name and a libpq connection string; `drop()` gives it back.

Use it whenever a suite must run **real SQL** (triggers, `NOTIFY`, `ON CONFLICT`,
ordering predicates) against a real Postgres in isolation. `prefix` labels the
lease (recorded as the member's comment, see `\l+`).

```ts
import { createTestDb } from "@plugins/database/plugins/db-test-fixture/server/testing";
const t = await createTestDb({ prefix: "cf_test" }); // empty `public`

// The full real schema, exactly what production's migrations create:
import { createMigratedTestDb } from "@plugins/database/plugins/db-test-fixture/plugins/migrated/server/testing";
const m = await createMigratedTestDb({ prefix: "my_test" });
```

Never hand-write mirror `CREATE TABLE` DDL (it drifts; the
`imperative-create-table-allowlisted` check rejects it). Genuinely imperative
tables keep their own DDL helpers (e.g. live-state-snapshot's
`ensureSnapshotTable`).

The pool lives in the **scratch** cluster by default (decision D46: a
throwaway belongs in the crash-unsafe cluster); `createTestDb({ cluster:
"durable" })` leases from the durable cluster's own pool, for a suite whose
subject is that cluster (lane isolation). Each cluster has its own pool and
its own leases; `TestDb.cluster` says which.

## A pool, never CREATE / DROP DATABASE per suite

Members are `test_<n>__testpool` (`core/internal/pool-name.ts`), never dropped
by a suite. Why: Postgres forces an immediate checkpoint on every `DROP DATABASE`
(~18/min while tests ran, WAL mostly full-page images), and a throwaway per
suite was ~1,500 files created and removed under `data-pg18/base/` (most of
the machine's file events while fseventsd was saturated, Nov 30).

- **Lease**: a session-held advisory lock on `postgres` (`server/internal/lease.ts`,
  connection `test-db-lease`). A killed run releases it with its connection.
  Tries free members in `leaseOrder` (`core/internal/pool-name.ts`): those
  already holding the wanted baseline, then those holding none, then those
  holding another baseline nobody leased for an hour
  (`TEST_POOL_FOREIGN_TAKEOVER_IDLE_MS`). Otherwise it grows the pool (smallest
  free index). Never a member of a baseline still in use: wiping one makes
  its next lease replay every migration (13–40 MB of WAL), so two baselines
  (or two checkouts' migration sets) keep a member set each.
- **Rebuilds are the pool's WAL cost.** A suite that changes a migrated
  member's schema (installs views, triggers, rollups, a queue schema; a
  `TRUNCATE` counts — it gives the table a new file) makes the next lease of
  it replay all migrations. Before 2026-12-02 sixteen suites did so on every
  run (~2,500 replays in 28 h, most of the cluster's ~180 GB/day of WAL).
  So DDL a suite needs is part of its baseline:
  - **`extendBaseline(base, layer)`** — a `TestDbLayer` `{ id, digest,
    build({ db, connectionString }), keptTables? }` built on top of `base`,
    the key `<base>+<id>@<digest>`. The digest names everything `build`
    installs, from code and data (never the database). E.g. jobs'
    `queueSchemaLayer` (graphile's version + the superseded trigger set).
  - **`createMigratedTestDb({ derived, layers })`** (`plugins/migrated`) —
    `derived`: views, rollups, trigger sets, derived `updated_at` specs,
    installed by the boot schema layer itself and keyed by its stamp.
  - **`drop()` throws** when the member's schema no longer matches the
    baseline it was leased with, naming the suite. A suite whose subject is
    the DDL passes `changesSchema: "<why>"` and pays the rebuild. No flaw to
    design away: a suite's connection must run any SQL the code under test
    runs, so the fixture cannot refuse DDL up front.
- **Reset on lease** (`server/testing/reset.ts`), after ending every other
  session on the member:
  - same baseline key and the schema fingerprint unchanged → rows only:
    non-kept tables emptied (`session_replication_role = replica`), vacuumed
    to zero pages, sequences restarted. No file created or removed.
  - otherwise → back to template1's state (user schemas, extensions, event
    triggers, publications, large objects, casts, languages, database settings
    dropped; a fresh `public`), then `baseline.build`. Anything left with a
    user OID → the member is dropped and recreated, with a warning naming it.
- **Fingerprint**: per database-local catalog, row count + every row's `xmin`
  (any DDL, TRUNCATE or COMMENT moves it; VACUUM/ANALYZE's in-place updates
  don't), the database's settings, and the kept tables' content.
- **Record**: key, fingerprint, called sequences, last lease — the member's
  `COMMENT ON DATABASE` (a shared catalog, invisible to the suite's schema).
  It is set to "holds nothing" (no key, a fingerprint no member has) before a
  reset, and to the baseline only once its build is done: a build that threw
  or a run killed mid-build used to leave an emptied member under its old
  key, failing every later lease of that baseline with "relation does not
  exist" on the migrations ledger (task-1796169730-4y3ob6). A
  kept table a suite dropped reads as missing in the fingerprint, so the
  member is reset rather than failed.
- A **baseline** (`TestDbBaseline`) is `{ key, build, keptTables }` (`build`
  gets the member's drizzle handle and connection string; a kept table is a
  `public` name or `schema.table`); the key
  must name everything `build` depends on (`migratedBaseline` hashes the
  migration list), so a member is never reused across migration sets.
- The `test-db-sweep` job drops members unleased for 24 h
  (`TEST_POOL_IDLE_TTL_MS`), under their lease. It still reclaims legacy
  `__testdb` throwaways (older checkouts mint them).

A suite therefore sees a database whose tables are empty but not freshly
created: OIDs, relfilenodes and `pg_stat_*` counters carry over. Don't assert on
them.

<!-- AUTOGENERATED:BEGIN — do not edit; regenerated by `./equin build` -->

## Plugin reference

- Description: Shared throwaway-database fixture for DB-backed test suites.
- Server:
  - Uses: `database/connection.createDbClient`
  - Exports (types): `TestPoolLease`
  - Exports (values): `tryLeaseTestPoolDb`
- Cross-plugin:
  - Imported by:
    - `backup/sources/databases`
    - `database/db-test-fixture/sweep`
- Core:
  - Exports (types):
    - `TestDbName`
    - `TestPoolRecord`
  - Exports (values):
    - `parseTestDbName`
    - `parseTestPoolDbName`
    - `parseTestPoolRecord`
    - `TEST_DB_SUFFIX`
    - `TEST_DB_TTL_MS`
    - `TEST_POOL_IDLE_TTL_MS`
    - `TEST_POOL_LEASE_CLASS`
    - `TEST_POOL_SUFFIX`
    - `testPoolDbName`
    - `testPoolRecordSchema`
- Test helpers:
  - Server: `@plugins/database/plugins/db-test-fixture/server/testing`
    - `createTestDb` — Lease an isolated database on the running cluster: a drizzle handle, its connection string, and `drop()` for the suite's `afterAll`.
    - `extendBaseline` — `base` with `layer` built on top of it, keyed by both (and the layer's code).
    - Types: `CreateTestDbOptions`, `TestDb`, `TestDbBaseline`, `TestDbLayer`, `TestDbTarget`
  - Core: `@plugins/database/plugins/db-test-fixture/core/testing`
    - `mintTestDbName` — `<prefix>_<pid>_<base36 mintedAt>__testdb`.
- Sub-plugins:
  - **`migrated`** [test helpers] — createMigratedTestDb: a leased test database holding every migration (the real schema), reused across suites with only its rows cleared while its schema is untouched.
  - **`sweep`** — Reclaims throwaway test databases left behind when a test process is killed before its afterAll can drop them — the backstop half of createTestDb's lifetime, since a hook cannot run in a process…
  - **`worktree-db`** [test helpers] — Rolled-back-transaction harness for suites that must drive the REAL worktree DB (derived views included) rather than a throwaway: one scenario per transaction, always rolled back, with the…

<!-- AUTOGENERATED:END -->
