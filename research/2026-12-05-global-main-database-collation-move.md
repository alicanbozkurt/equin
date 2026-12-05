# Main's database onto the declared locale (builtin `C`) — plan, rehearsal, swap

Decision D40 (dec-1796305243-hjo6ik), planning task task-1796305213-9llfh3.
Status: the code side has landed; **the swap on main waits for the user's
second approval**. Nothing here has been run on main.

## The problem

- Main's database `singularity` is the only one of 287 on libc `en_US.UTF-8`.
  Every other one is libc `C`. Main kept that locale from its 2026-05 import
  off a system Postgres.
- Text sorts on main are 4–14× slower (task-1796304918-h35uck). The boot step
  `onReadyBlocking:database` goes over its 500 ms budget most evenings, up to
  1,343 ms, and the rollup scan's text sorts are its biggest part.
- The live layer assumes `C` in SQL and in memory: byte order, and case folded
  on A–Z only. On main that assumption is false.

## Target: builtin provider, locale `C` — not `C.UTF-8`

The supervisor recommended builtin `C.UTF-8`. Verified, and changed on one
point:

- **Builtin provider: kept.** It is Postgres's own code, versioned with
  Postgres. An OS update cannot change its order, and so cannot corrupt text
  indexes, which libc `en_US` can.
- **Locale `C`, not `C.UTF-8`.** Both sort in byte order and take the same fast
  path. But `C.UTF-8` folds Unicode case in SQL (`lower('É') = 'é'`, `ILIKE`),
  while the live filter's in-memory twin folds A–Z only
  (`filter/core/internal/scalars.ts` `asciiLower`, pinned by
  `filter/server/internal/parity.test.ts`). `C.UTF-8` would keep SQL and
  memory disagreeing on accented text, which main does today.
  - Unicode case folding stays possible later, as one change made on both
    sides at once.
  - Postgres documents builtin `C` as behaving like libc `C`, so every
    existing worktree database already has these semantics.
- **libc `LC_COLLATE` / `LC_CTYPE` = `C`.** It exists on every OS. On PG 18,
  full-text search's parser still reads libc ctype.

Human-language order (accents beside their letter, case-insensitive) is not the
database default. Where a list needs it, that is a live-layer feature to add:
the sort key, the keyset seek and the in-memory twin would all need the
collation. A bare `COLLATE "und-x-icu"` on one ORDER BY would page wrongly,
because the seek predicate would still compare in `C`. Filed as a follow-up.

## What changes for people on main

The same lists, in the order every worktree already shows:

- **Text sorts become byte order** (`Zebra` before `apple`, `École` after `zoo`):
  - by default: supervisor role names, Mail labels, site-feed destinations,
    test paths, backlinks and instruction pages by title;
  - when the user picks a text sort: page and task titles, Sonata titles and
    composers, runs, reports, events, jobs.
- **Case-insensitive filters** (`contains`, `eqCi`) stop matching `É` against
  `é`. Today the SQL path matches them and the in-memory path does not.
- **Full-text search** (`search_documents.tsv`, recomputed on restore):
  - Accented words index the same (`café`, `été`).
  - Tokens around non-ASCII punctuation next to numbers differ: `→`, `—`, `–`,
    `×`, `…` become tokens, and `1–2` stays one token. That is 1,303 lexemes
    only after and 572 only before, out of about 110k (rehearsal measure).
    Worktrees already index this way.
- **Nothing else.** Row data is byte-identical.

## Code side (landed)

- `database/core` `DATABASE_LOCALE` is stated by every creator:
  - `createDatabaseSql(name)`: the base database, `ensureDatabase` (test
    pool, compositions, release host), forks, the migrations check's scratch
    database;
  - `INITDB_LOCALE_ARGS`: the start script, the smoke test, the major
    upgrade's new cluster.
- **Boot assert.** The machine driver's readiness probe reads the database's
  collation in the same round trip. A database without `C` semantics fails its
  boot. Main (the host singleton) logs a warning instead, until the swap.
- **`./equin db relocale [target] [--revert | --drop-backup] [--main]`**, in
  `database/admin`'s `relocale.ts`:
  1. Hold the backend through the gateway; the held page names the reason.
  2. Pause the database in PgBouncer.
  3. End stragglers and rename the original away, to
     `rl_<hash>__relocale_old`.
     - At once, an empty **placeholder** takes the name and refuses every
       connection. Whatever ensures the name exists meanwhile (the cluster
       start's base database, a deploy's `ensureDatabase`) creates nothing,
       and whatever dials it fails loudly.
     - At the swap, the placeholder is dropped only if it is still this
       move's (its oid).
  4. `pg_dump -Fd -j8`, create the copy (`createDatabaseSql`),
     `pg_restore -j8 --exit-on-error`, and copy the database-level settings.
  5. `vacuumdb --analyze-only`.
  6. Compare every table: row count, plus an order-free hash of `to_jsonb(row)`
     with generated columns left out.
  7. Rename the copy in, resume PgBouncer, and deploy-start the backend.
  - **Failure:** any failure before step 7 puts the original back under its
    name first, then drops the placeholder and the copy. Each step runs even
    if another failed, and a failed put-back is reported alongside the error.
    The move never drops the original.
  - **`--drop-backup` refuses** unless the name is a moved database: on the
    declared locale, accepting connections, with as many tables as the
    original.
  - **Verify** runs under a 30 min statement bound, not the 60 s default.
  - **`--revert`** can be re-run if it stopped half-way.
  - **Reviewed** by an independent agent. Its four findings are fixed: the
    placeholder, the put-back order, the `--drop-backup` check and the verify
    bound. So are its minor ones: a list-valued database setting is refused
    loudly, partitioned parents are not hashed twice, and `--revert` is
    re-runnable.
  - **Refusals:** a database with an ACL, a comment or another owner (none on
    main), and main's name without `--main`.

## Rehearsal (measured 2026-12-05, client under darwinbg)

| Run | Source | Hold | Dump | Restore | Analyze | Verify | Publish | Restart | Total offline |
|---|---|---|---|---|---|---|---|---|---|
| Snapshot dump of main → builtin `C` copy (main only read) | 2.0 GB | – | 23.2 s | 10.7 s | 2.1 s | – | – | – | – |
| `db relocale` on a full copy of main, restored onto `en_US.UTF-8` | 1.3 GB | 0.0 s | 24.6 s | 11.5 s | 0.4 s | 22.1 s | 0.0 s | – | 58.7 s |
| `db relocale` on this worktree's database (libc C, registered backend) | ~0.5 GB | 1.9 s | 8.1 s | 3.6 s | 0.4 s | 5.6 s | 0.0 s | 3.8 s | 23.6 s |
| `--revert` of the full copy | – | – | – | – | – | – | – | – | 0.6 s |
| After the review fixes: `db relocale` on an `en_US` copy of this worktree's database | ~0.5 GB | – | – | – | – | 8.7 s | 0.8 s | – | 24.8 s |

- **Paths tested after the fixes,** on a small `en_US` database with a
  database setting: move → `--revert` → move → `--drop-backup`. The order went
  `apple < École < Zebra < zoo` → `Zebra < apple < zoo < École` and back, and
  the setting was carried both ways.
- **Rows:** 343 tables and 2,406,324 rows are identical under the JSON hash.
  - Recomputed under the new locale and not compared:
    `search_documents.tsv`, `notifications.state_tone`, `job_runs.id`, and
    graphile's `is_available`.
  - A first comparison by `r::text` flagged 4 more tables (`places`,
    `sonata_songs`, …). They were false alarms: record output quotes text
    using libc `isspace`, which differs between locales. The JSON hash shows
    those tables identical.
- **Size:** the copy is 1.3 GB against 2.0 GB on main, because the restore
  drops the bloat.
- **Sorts** (server execution time, median of 5, main → builtin `C` copy):

  | Sort | Rows | Main | Copy | Faster |
  |---|---|---|---|---|
  | `tasks` by id | 10,654 | 31.6 ms | 4.8 ms | 6.6× |
  | `conversations` by id | 9,856 | 24.4 ms | 3.4 ms | 7.2× |
  | `page_blocks` by (page_id, id) | 28,001 | 66.0 ms | 14.3 ms | 4.6× |

**Expected downtime for main:** about 60 s of data window, plus main's backend
boot after the deploy start. These are upper bounds: the client tools ran at
background priority here. Main's dump reads 2.0 GB with bloat, which the
snapshot rehearsal measured at the same ~23 s.

## The swap on main (needs the user's approval; not run)

From main's checkout, once this code is on main:

1. **Check before starting:**
   - no deploy is in flight (`./equin await main-deploy` settled);
   - more than 3 GB free on the data volume;
   - `query_db` (equin): `select datlocprovider, datcollate from pg_database
     where datname = 'singularity'` returns `c | en_US.UTF-8`.
2. **Run** `./equin db relocale singularity --main`.
   - It prints each step's time and the comparison, then restarts main's
     backend.
   - On any failure it has already put `singularity` back and restarted main.
     Read the error; nothing is lost.
3. **Verify:**
   - `query_db`: `singularity` reads `b | C | C`;
   - main's boot log has no `sorts text by` warning;
   - `onReadyBlocking:database` timing in the next boot-budget samples;
   - main loads (agents list, a page, Mail).
4. **Keep the original** as `rl_<hash>__relocale_old` (its name is printed).
   - **Rollback**, while it is kept: `./equin db relocale singularity --main
     --revert`. It takes about 1 s plus main's restart. Every write made since
     the swap is LOST.
   - **After a week** of normal use: `./equin db relocale singularity --main
     --drop-backup`.
5. **Follow-up push:** delete the host-singleton warning branch in
   `pg-driver.ts`'s `assertCollation`, so main also fails boot on drift.

## Follow-ups

- Make the collation assert strict on main once the swap is done (step 5).
- Human-language order for lists people read: a live-layer sort-key feature
  (SQL `COLLATE`, seek predicate and in-memory comparator together). It is not
  a per-query `COLLATE`.
- Existing libc-`C` databases (worktree forks, the persistent test pool) keep
  `C` semantics and age out. Nothing to do.
