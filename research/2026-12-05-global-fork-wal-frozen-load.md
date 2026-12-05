# A worktree fork's WAL: why ~1.4× its size, and the frozen load

Task: task-1796493270 (filed by the Performance and responsiveness supervisor,
from task-1796491796-p27z7d's measurements). Decision D37: main's cluster
config is the user's call and is not changed here.

## Measured split (before)

`plugins/database/plugins/admin/e2e/fork-wal-bench.ts` forks main through
`./equin db fork` and attributes every WAL record to the database whose blocks
it touches (`pg_walinspect`, read every 3 s; a temporary physical slot holds
the segments so a checkpoint cannot recycle one before it is read). The settle
phase lasts until autovacuum owes the fork nothing, plus a minute.

Cluster: PG 18.7, `wal_level=replica`, data checksums on, `wal_compression=off`,
`max_wal_size=1GB`, `checkpoint_timeout=5min`. Main completed 3,161
checkpoints from Dec 1 01:21 to Dec 5 (one every ~1.9 min, 74% of them
requested by WAL volume).

| run (old code) | fork | fork's WAL during the fork | first autovacuum | total |
|---|---|---|---|---|
| no checkpoint before the vacuum | 27.3 s | 297.5 MB | 5.0 MB | 302.5 MB |
| one checkpoint before the vacuum | 27.3 s | 297.5 MB | **214.7 MB** | **512.2 MB** |

The restore's ~298 MB is the copy itself: heap rows (`Heap2/MULTI_INSERT`
~175 MB, `Heap/INSERT` ~32 MB for TOAST chunks) and the index builds, which
log every page whole (`XLOG/FPI` 81 MB). At `wal_level=replica` that is the
floor for a logged copy of ~340 MB.

The second pass is not a second copy of the data. COPY writes rows without
their commit hint bits and pages without all-visible. The first pass over them
(insert-triggered autovacuum ~40-75 s later, or the worktree backend's first
reads) sets hint bits and `PD_ALL_VISIBLE`. With checksums on, the first such
change to a page after a checkpoint is logged as a full-page image:
`Heap2/VISIBLE` 179 MB of FPIs plus `XLOG/FPI_FOR_HINT` 32 MB, ≈ the fork's
whole heap again. When no checkpoint falls between restore and vacuum it
costs 5 MB, which is why it depends on timing. On main, with a checkpoint
every ~2 min and the fork's pages read for hours, the 512 MB case is the
usual one (matching the ~0.52 GB per attempt measured from main's WAL).

## Fix: load the rows frozen

`COPY … WITH (FREEZE)` writes rows already frozen (hint bits set) and marks
the pages all-visible and all-frozen in the visibility map, in the load's own
WAL. Postgres allows it only into a table created or truncated in the same
transaction, and `pg_restore` never emits it. So the fork restores in three
steps (`admin/server/internal/fork.ts`, `restoreFrozen`):

1. `pg_restore --section=pre-data --section=data -f load.sql` (a plain script),
2. `FreezeCopies` (`freeze-copies.ts`) rewrites each `COPY … FROM stdin;` to
   `… WITH (FREEZE);`, and `psql --single-transaction -v ON_ERROR_STOP=1` runs
   it, so every table is created and filled in one transaction,
3. `pg_restore --section=post-data -d` builds indexes, constraints and
   triggers after the rows, as before.

| run (new code) | fork | fork's WAL during the fork | first autovacuum | total |
|---|---|---|---|---|
| no checkpoint before the vacuum | 42.4 s* | 298.4 MB | 5.0 MB | 303.4 MB |
| one checkpoint before the vacuum | 42.3 s* | 298.4 MB | 37.7 MB | **336.1 MB** |

\* with the first line-by-line rewriter (13.6 s of the 42 s). After rewriting
it to slice on `indexOf`: rewrite 0.1 s, fork 27.0 s, the same as before
(steps: dump 3.0 s, script 0.5 s, rewrite 0.1 s, psql load 2.2 s, post-data
0.9 s; the rest of the 27 s is the CLI's own setup). Final code, with a
checkpoint before the vacuum: fork 30.4 s, 298.4 + 37.7 = 336.2 MB.

What remains of the second pass (≈ 30 MB of `Heap2/VISIBLE`) is the TOAST heap
(32 MB in a fork): TOAST chunks go in through single-row `heap_insert`, which
freezes them but does not mark their pages all-visible, so the first vacuum
still logs one FPI per TOAST page. That is a Postgres limit and is left as is.

Equivalence: a fork made each way, compared through the catalogs (indexes,
constraints with validation, triggers and their enabled state, functions,
relations with kind, persistence, ACL and owner, columns with types, defaults
and not-null, extensions, policies, publications, comments, sequences):
10,045 objects, identical hash. Row counts of tasks, conversations,
page_blocks, test_file_results, conversation_turns, op_log_ops and
graphile_worker.migrations: identical.

Result in the usual case: **512 → 336 MB of WAL per fork (−34%)**, fork time
unchanged, main untouched. At 4-5 forks an hour that is ~17-21 GB/day less
WAL on main's 87-127 GB/day, and fewer requested checkpoints in proportion
(the fork never forces a checkpoint itself; WAL volume does).

Costs that came with it (from the independent review):

- The plain script and its rewritten copy exist on local temp disk for a few
  seconds (≈ 2 × the uncompressed data, ~0.5-0.7 GB written per fork, never
  fsynced, deleted at once). Not WAL and not on main's cluster; the restore
  could not be fed through a pipe because of the Bun pipe-tail bug noted in
  fork.ts.
- The whole pre-data + data load is now one transaction (a few seconds,
  AccessExclusive on each table it creates, in a database nobody else uses).
- `COPY FREEZE` refuses a partitioned parent and a foreign table. `pg_dump`
  only loads through a parent for hash partitioning on an enum key; main has no
  partitioned or foreign table today. Such a table would fail every fork
  loudly (the psql error names it), not degrade it.

## Options considered and not taken

- **`CREATE DATABASE … TEMPLATE … STRATEGY FILE_COPY`** writes almost no WAL
  but needs a template nobody is connected to (never main's live database, so
  a periodically refreshed copy, which brings stale forks and the same restore
  cost per refresh) and forces a checkpoint before and after each copy:
  two forced checkpoints per fork, each making every page main touches next
  cost a full-page image again. Worse for the stated metric.
- **`STRATEGY WAL_LOG`** (the default) logs the whole template: no gain.
- **Unlogged load, then `SET LOGGED`**: `SET LOGGED` rewrites and logs the
  table at `wal_level=replica`, so no gain; keeping forks' tables unlogged for
  good breaks migrations (a permanent table cannot reference an unlogged one)
  and loses the fork on any crash.
- **Running `VACUUM` right after the restore**: avoids the FPIs only when no
  checkpoint started since the page was written, which is luck at a
  checkpoint every ~2 min.

## What only a cluster setting can do (D37, not changed)

The remaining ~300 MB is the logged copy itself. Two settings would cut it,
both the user's call:

- `wal_compression = lz4` (or zstd): compresses full-page images, here the
  81 MB of index pages and whatever second-pass FPIs remain, and every FPI
  main's own workload writes after each checkpoint. Cheap in CPU and
  reloadable without a restart. Not measured here, because it is a cluster
  setting.
- `wal_level = minimal` (with `max_wal_senders = 0`): a table created and
  filled in one transaction (which the frozen load now does) would not be
  WAL-logged at all. Needs a restart and rules out streaming replication and
  `pg_basebackup`.
