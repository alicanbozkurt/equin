# Main's WAL: lz4 measured, main's own share, and moving worktree copies out of main's cluster

Task: task-1796571295 (decision D43, dec-1796495405-szgn51). The user said:
"A, as a stopgap. Also plan moving worktree DB copies out of main's crash-safe
cluster (like D37's test-DB move), and report main's own WAL per day without
copies and tests, so we know what's actually justified."

Three parts: (1) `wal_compression = lz4`, turned on and measured; (2) main's
own WAL, attributed per database; (3) the plan, not implemented.

## How WAL was measured

- **Volume and checkpoints over days**: the cluster's own log. `log_checkpoints`
  is on, so every checkpoint logs its start reason and its LSN. The WAL written
  between two checkpoints is the LSN delta, spread over the hours between them.
  The log reaches back to Dec 2 13:37 CET.
- **Per database, live**: `pg_waldump` over `pg_wal` in a pass every 15 s,
  each from the last LSN read to the end of valid WAL. `--follow` was tried
  first and dies at a segment boundary. Records carry no time, so each is
  bucketed by the minute of the latest `COMMIT` timestamp before it. Every
  record is
  attributed to the database of its first block reference (`rel
  <tablespace>/<db oid>/<relfilenode>`). Records with no block (commit, xact,
  running-xacts) are their own class. The oid → name map was read from
  `pg_database` every 20 s, so a fork's temp database (renamed to `att-…` when
  it finishes, same oid) and a test database are named before they are dropped.
  FPI bytes are each FPW record's total length minus its record length.
- Scripts (not committed, one-off): `ckpt.ts` (log → per-hour WAL and
  checkpoints), `agg2.ts` (waldump passes → per-minute bytes by db oid),
  `analyze.ts`, `fpi-ratio.ts` (`pg_waldump -b`: hole and lz4 saving per
  image).

## The cluster's WAL by day (checkpoint log)

LSN deltas between checkpoints. Dec 2 and Dec 6 are partial days.

| Day (UTC) | Hours | WAL | GB/h | Timed checkpoints | Requested checkpoints |
|---|---|---|---|---|---|
| Dec 2 | 12 | 76.0 GB | 6.33 | 78 | 257 |
| Dec 3 | 24 | 73.1 GB | 3.04 | 219 | 285 |
| Dec 4 | 24 | 119.0 GB | 4.96 | 104 | 516 |
| Dec 5 | 24 | 56.6 GB | 2.36 | 252 | 313 |
| Dec 6 (to 18:00) | 18 | ~20 GB | ~1.1 | — | — |

- **Quiet hours bound main from above.** From 20:00 on Dec 5 to 11:00 on
  Dec 6, every hour wrote 0.02–0.15 GB for the whole cluster, mostly
  0.02–0.03 GB. Main's background work (jobs, live state, autovacuum) is
  inside that figure.
- **The volume comes in bursts**, e.g. Dec 5 15:00 wrote 20 GB, and Dec 6
  15:00 wrote 9.9 GB. Those are forks and test runs.
- **Most requested checkpoints are forced**, not WAL-volume ones. Over Dec 2
  13:37 to Dec 6, the checkpoint reasons were: 998 `immediate force wait`, 831
  `time`, 404 `wal`.
  - `immediate force wait` is what `DROP DATABASE` asks for (a fork's temp, a
    removed worktree, a dropped test or scratch database). Each one makes
    main's next touch of every page a full-page image again.

## Part 1: `wal_compression = lz4`

- **Declared** in `database/embedded`'s cluster settings
  (`BUILD_DEPENDENT_CLUSTER_SETTINGS`), which the start script writes with
  `ALTER SYSTEM` + `pg_reload_conf()` on every start. So it survives
  re-provisioning and a new cluster.
- **Applied** to the live cluster at **17:06:30 UTC on Dec 6** by
  `cluster-settings.test.ts`, which writes the same declared values through
  the same function. No other setting changed.
- **Not on Linux.** The linux-x64 and linux-arm64 `@embedded-postgres` builds
  (18.7.0-beta.19) have no lz4: their `postgres` carries the "compression
  method lz4 not supported" error that only a build without `USE_LZ4` compiles
  in, and links no `liblz4`. darwin-arm64 and darwin-x64 link it.
  - An unconditional `ALTER SYSTEM SET wal_compression = 'lz4'` would have
    failed every cluster start on a Linux host (the independent review asked;
    the binaries confirmed it).
  - So the setting applies only where the server's `enumvals` offer the
    value. Elsewhere the start script logs "left as it is". It never falls
    back to pglz, which nobody approved and which costs far more CPU.

- **A known edge, not handled**: once a darwin cluster's file holds `lz4`,
  binaries without lz4 (a future package, a rollback, a `PG_BIN_DIR` tree)
  could not start it. Postgres refuses the value at postmaster start, before
  the start script's skip runs, and could not replay lz4 images either. No
  darwin build lacks lz4 today. If one ever does, the binaries' smoke gate
  can check the new build offers every value the cluster's file holds.

### Before and after

Live per-database read of the WAL, two comparable windows on Dec 6:

- **Before**: 16:15–17:05 UTC, 51 min, 14 checkpoints (9 timed, 5 forced).
- **After**: 17:07–18:02 UTC, 56 min, 13 checkpoints (10 timed, 3 forced).

| | Before (off) | After (lz4) |
|---|---|---|
| WAL, all databases | 464 MB/h | 430 MB/h |
| FPI share of the bytes | 39.6% | 26.7% |
| Bytes per FPW record, all | 10,714 | 4,050 |
| **main: WAL** | **89.0 MB/h** | **47.3 MB/h (−47%)** |
| main: FPI share | 81% | 70% |
| main: FPW records | 10,720 | 11,633 |
| main: bytes per FPW record | 5,957 | 2,790 (−53%) |
| worktree databases: WAL | 374 MB/h | 345 MB/h |
| worktree databases: bytes per FPW record | 21,911 | 7,000 |

- **Exact saving per image**: `pg_waldump -b` after the switch reads each
  image's hole and the bytes lz4 saved. Over 2,268 of main's images, 13.4 MB
  of page content was logged as 6.4 MB: **−52%**.
- **Coverage check**: in the after window, `pg_stat_wal` counted 428 MB and
  the per-record read 401.5 MB (94%). The difference is page headers and one
  2.7 MB gap, when the test's own `DROP DATABASE` forced a checkpoint that
  recycled the segment being read.
- **The windows differ in what ran**: the worktree mix changed, and composition
  and test databases appear only after. Compare the all-database totals with
  care. Main's lines compare like for like: the same checkpoint load and about
  the same number of images.
- **Missed burst**: a 9.9 GB burst at 15:40–16:15, before the before window,
  was missed when `pg_waldump --follow` died at a segment boundary. Its first
  3 minutes were 85% test databases.
- **What to expect per day**: full-page images were about half of the
  cluster's bytes since Dec 1. That is 50.1 M images in 603 GB; at ~6 KB of
  page content per image, ~50–55%. At −52% per image, the cluster's daily WAL
  should fall by about **25–30%**, e.g. 57–119 GB/day to roughly 42–88
  GB/day.
- **Checkpoints are not expected to change much.** Most requested ones are
  forced by `DROP DATABASE`, which compression does not touch. WAL-volume ones
  fall with the volume.
- **The day-after check** reads the same checkpoint log: `ckpt.ts` over Dec 7
  against Dec 3–5.
- **Cost**: CPU for lz4 per logged page, in the backend that writes it. Not
  measured separately; lz4 compresses at GB/s per core, and main logs ~10 k
  images an hour.

## Part 2: main's own WAL, without copies and tests

Main (`singularity`) alone, from the per-record read (blocks of main's
database only, so its commits, under "no-db", are not counted; under 2 MB/h
for all databases together):

| | WAL/h | Of which FPI |
|---|---|---|
| Afternoon, uncompressed (16:15–17:05) | 89 MB/h | 81% |
| Afternoon, lz4 (17:07–18:02) | 47 MB/h | 70% |
| Quiet hours, whole cluster (overnight Dec 5–6) | 20–30 MB/h | — |

- **Per day**, with ~10 active hours like the afternoon and the rest at the
  quiet-hour rate:
  - before lz4: **~1.2 GB/day** (bounds 0.6–2.1 GB, i.e. quiet all day or
    active all day);
  - with lz4: **~0.7 GB/day**.
- **Share of the cluster**: Dec 3–5 wrote 57–119 GB/day, so main is **about
  1–2%**. The earlier estimate of ~9% (~0.39 GB/h, task-1796483884-i5n3jt) was
  a regression intercept, and the direct read is 4× lower.
- **What is justified**:
  - Main's row changes, the non-FPI part, are ~17 MB/h when active: about
    0.3–0.4 GB/day. That is the real write volume of the app.
  - Main's full-page images, 70–81% of its WAL, are the crash-safety price of
    checkpointing every ~4 min (13–14 checkpoints in under an hour here). The
    default `checkpoint_timeout` is 5 min, and forced and volume checkpoints
    come on top.
  - Alone in its cluster, main would checkpoint on time only. A longer
    `checkpoint_timeout` (15 min, at the cost of a longer crash recovery)
    would then cut its images roughly in proportion. That is a later knob,
    not proposed here.
- **Everything else**, ~98% of the cluster's WAL, is worktree copies,
  running worktrees' own writes, test databases and the forced checkpoints
  their drops cause. None of it needs main's crash safety.


## Part 3: plan — worktree databases (and test databases) in a cluster of their own

### What goes where

| Database | Cluster |
|---|---|
| main (`singularity`), a composition's own database (`website`, …), `postgres` | **durable**: today's cluster, unchanged |
| worktree databases (`att-…`, `<composition>.att-…`), fork temps (`f_…__forking`) | **scratch** |
| test pool (`test_<n>__testpool`), test scratch databases | **scratch** |

The split already exists as a concept: `infra/worktree`'s `NamespaceKind`
(`main` / `composition` / `worktree` / `orphan`) and `isPersistentNamespace`.
The backup source uses it today. A namespace's database lives in the durable
cluster exactly when its namespace is persistent; test databases are never
persistent. So the cluster is derived from the namespace, never configured per
database.

### The scratch cluster

A second Postgres cluster started by the same start script with a different
profile:

- **Where**: `~/.equin/postgres-scratch/` (its own `data-pg<N>`, `current`
  pointer, `socket/`, lifecycle lock), declared as a data dir like the durable
  one.
- **Port**: Unix socket only (`listen_addresses = ''`), the same
  `PG_PORT` number in its own socket dir, so `.s.PGSQL.<port>` names a
  different file and no new port exists. No port is written anywhere new.
- **Binaries**: the ones main declares (`postgres-binaries`), as for the
  durable cluster.
- **Crash-unsafe by design**: `fsync = off`, `full_page_writes = off`,
  `synchronous_commit = off`, `wal_level = minimal`, `max_wal_senders = 0`,
  `checkpoint_timeout` 30 min, `max_wal_size` 8 GB. Under `wal_level =
  minimal`, a table created and filled in one transaction writes no WAL at
  all, and the fork's frozen load (task-1796493270) already does exactly that.
  `full_page_writes = off` drops every FPI.
- **Unclean shutdown → wipe and re-initdb**: the start script reads
  `pg_controldata`'s state. Anything but `shut down` means the data cannot be
  trusted: it moves the dir aside, runs initdb, and starts empty (the design
  from task-1796483884-i5n3jt for the test cluster, now for both).
- **A major upgrade never touches it**: on a `PG_MAJOR` bump, the scratch
  cluster is re-initialized on the new binaries instead of pg_upgraded.
  Worktrees re-fork. This removes the second cluster from the major-upgrade
  plugin entirely.
- **Memory**: its own `shared_buffers`. Main's 1 GB was sized for main plus
  the running worktrees' hot copies (`server-settings.ts`), so the split is
  roughly durable 384 MB (main's ~300 MB hot set) + scratch 640 MB: the same
  total. Measure both hit rates after the move before settling.

### Can a fork still copy from main across clusters?

Yes, unchanged in kind. A fork is already a logical copy: `pg_dump -Fc` of the
source to a file, then a `pg_restore` script loaded by `psql
--single-transaction` and `pg_restore --section=post-data` into the target
(`database/admin` `fork.ts`). The dump connects to the durable cluster, the
restore and the `CREATE DATABASE` / `RENAME` / `DROP` of the temp to the
scratch one. Nothing in it relies on both databases being in one cluster
(no `TEMPLATE`, no cross-database reference). What changes: the admin pool and
`libpqSubprocessEnv` take the cluster as an argument instead of reading one
`connection` from `database.json`.

Side effect on main: the dump's read of main is unchanged; every byte the
restore and the copy's first vacuum write goes to the scratch cluster, and the
`DROP DATABASE` of an old fork temp or a removed worktree no longer forces an
immediate checkpoint on main (see the numbers above: forced checkpoints are
most of main's requested checkpoints, and each one makes main's next touch of
every page a full-page image).

### What a worktree loses on a crash

- A Postgres process crash (one backend, or the postmaster): nothing. With
  `fsync = off` the data is in the OS page cache, and crash recovery replays
  WAL as usual.
- An OS crash or power loss (kernel panic, battery out): possibly the whole
  scratch cluster. On the next start the script sees an unclean shutdown and
  re-initializes it. Every worktree database, the test pool and any fork in
  progress is gone.
  - Each live worktree's next backend boot finds no database and forks again
    from main (~30 s each, gated by the fork slots), then applies its own
    migrations at boot. Lost: whatever that worktree wrote into its copy since
    its fork (tasks or pages created while testing, its own jobs' state).
  - The test pool refills on demand.
  - A worktree that must survive a crash (one holding data the user cares
    about) is a composition or main, which stay durable.
- How often: Postgres's log from May 2 to Dec 6 shows **2 unclean stops**
  (Sep 10 and Dec 1), the rest clean shutdowns. Not every unclean stop is an
  OS crash: a postmaster killed with the OS up loses nothing with `fsync =
  off`. So it is at most twice in 7 months that every worktree re-forks.

### Connection routing and PgBouncer

- `database.json` gains a second connection, keyed by cluster:
  `clusters: { durable: { host, port }, scratch: { host, port } }` (written by
  the start command like today's `connection`). One resolver,
  `clusterOf(namespace | test)`, in `database/core`, derives which one a
  database lives in. Every reader of `connection` (the app driver, admin pool,
  graphile, change-feed LISTEN, lock-watch, the test fixture's lease, the
  sentinel, the build's `waitForDatabase`, `query_db`, ~30 files in all) goes
  through it. A database name never chooses a cluster by pattern.
- **One PgBouncer, routed by database**: PgBouncer's `[databases]` keeps the
  `*` fallback for the scratch cluster and gains one explicit entry per durable
  database (main's and each composition's). The durable set is small and
  known to the host singleton, which already converges the PgBouncer config
  (`convergePgbouncerConfig`, SIGHUP on change). The lanes stay per (database,
  user) as today. `max_user_connections` caps span both clusters, so split each
  lane's `clusterCap` between them, and assert each cluster's `max_connections`
  budget (`assertLaneBudget`) per cluster.
- The gateway supervises a third service (`postgres-scratch`) with its own
  readiness socket. The durable cluster and PgBouncer do not depend on it: main
  serves with the scratch cluster down.

### Linux

Nothing platform-specific is new:

- Unix sockets, `pg_ctl`, `pg_controldata` and initdb are the same.
- The gateway's service supervisor runs the scratch cluster like the durable
  one.
- A release host (systemd, `svc-<composition>`, one backend, no worktrees) has
  no worktree or test databases, so it declares no scratch cluster. Its single
  durable cluster is what it has today.
- `fsync = off` on ext4 / xfs has the same contract: safe across a process
  crash, not across an OS crash.

### Downtime and migration of existing worktree databases

- Main: none. The durable cluster is never restarted; it only loses databases.
- Rollout:
  1. Land the code with the scratch cluster declared but no database routed
     to it. The gateway starts it on its next start.
  2. Flip the resolver: new forks and the test pool go to the scratch cluster.
  3. Existing worktree databases: either let them age out (worktrees are
     short-lived; most `att-…` databases are days old and dropped with their
     worktree), or move each live one with the same dump/restore as a fork
     (~30 s per database, its backend stopped meanwhile). Recommendation:
     move the running worktrees once (the few with a live backend), let the
     idle ones be dropped by the worktree cleanup, and re-fork any idle one
     that comes back to life.
  4. Drop the moved databases from the durable cluster: one forced checkpoint
     each, once.
- Per worktree: its backend restarts once, when its database moves.

### Effort

About 3–4 days:

- the scratch profile and wipe-on-unclean in the start script (with its
  tests), and the gateway service entry: 1 day;
- the cluster resolver and moving ~30 connection readers to it, the admin
  pool's per-cluster DDL, fork and fixture routing: 1–1.5 days;
- PgBouncer routing, lane budgets per cluster: 0.5 day;
- the one-off move, measurement, docs: 0.5–1 day.

### Expected WAL on main after the move

- **Main's cluster after the move**: main's own ~0.7 GB/day with lz4
  (~1.2 GB/day without), plus the compositions' own databases (`website`,
  `sonata`: small) and the catalog work.
  - Against 57–119 GB/day before lz4, that is **~98–99% less WAL on main's
    cluster**.
  - Requested checkpoints drop to about none: no `DROP DATABASE` on it, and
    nowhere near 1 GB of WAL per checkpoint interval.
- **The scratch cluster** writes little WAL. Under `wal_level = minimal` the
  frozen load is not logged at all, and `full_page_writes = off` drops the
  images. What it still writes (heap pages, the files of the copies) goes to
  disk without fsync. This is the SSD-wear side, to measure after the move.
- **lz4 becomes optional** after the move. It is still right for main: −47%
  of main's ~1.2 GB/day, for a little CPU.

