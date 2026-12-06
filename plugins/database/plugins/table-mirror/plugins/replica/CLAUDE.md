# table-mirror/replica

The replica half of the table mirror (`../../CLAUDE.md`). Runs where the copy
lives (this computer). Transport-agnostic: the owner hands it `fetch`.

```ts
await ensureReplica(db, { id, set: analyticsMirror });          // sink "schema" (default) | "custom"
const r = await pullReplica({
  db, replicaId: id, set: analyticsMirror,
  fetch: { changes, copy, keys, rows },  // → page | MirrorRefusal | { kind: "fetch-failed", failure }
  budget: { pages: 20 },                 // one bounded chunk; pull again while !r.caughtUp
  sink,                                  // only for a "custom" replica (site-reports' reduce step)
});
const read = await withReplicaSchema(db, id, (tx, { sourceNow }) => runAnalyticsQuery(tx, q, sourceNow));
// read: { ready: true, value, sourceNow: Date } | { ready: false, phase, progress, missing, unserved }
const stop = await onReplicaApplied("analytics", (replicaId) => served.notify()); // once LISTENing
```

- **State** — `table_mirror_replicas` (one row per replica, keyed by the
  owner's id): `phase` (`empty` → `copying` → `live`, `reconciling` when
  deltas cannot be trusted), `progress` (`tables`: the table and last key
  done; `stream`: catching up from the pass's floor), the identity and
  fingerprints the pass was read under, the cursor (`floor`, `after`,
  `pass_xmin` — the first stream page's xmin, the next floor once `done`;
  `pass_restarts`),
  `copied_at` (a whole copy was first in place — what readers wait for),
  `source_now` (the source's clock at the last applied page: the copy's "as
  of"), `unserved_tables` (see *Version skew*), `last_synced_at`,
  `last_attempt_at`, `last_outcome` (`synced` | `stopped` | `refused` |
  `fetch-failed` | `source-older`).
- **Every step is one transaction**: the replica row moves (`seq` guarded —
  a second pull of the same replica throws `ConcurrentPullError` instead of
  interleaving), the sink applies the page, `pg_notify('table_mirror',
  {replicaId, setId})` — only when the step changed what a reader reads (a
  patch to the replica row, or a row / table of the copy): the per-pull
  local-side check that finds nothing to do commits silently, since every
  NOTIFY recomputes each served answer over the copy. A killed pull resumes
  where it stopped.
- **A copy never holds part of a source transaction** (pull.ts, "A pass is
  one source moment"). No page boundary could give that, not even one on an
  xid: each page reads its own snapshot and the log keeps a key's newest
  writer only, so a transaction's rows a later one rewrote travel under the
  later xid. The copy matches the source only where a pass ends (the
  stream's `done`). So while a schema copy is readable (`copied_at` set),
  every page of a pass — reconcile and stream — is **staged** in
  `table_mirror_staged` (one row per key, the latest delivery winning; the
  cursor moves, the copy, `source_now` and the NOTIFY do not), and the step
  that ends the pass applies the staging and its own page in ONE
  transaction with ONE NOTIFY. A pass that ends on its first page (the usual
  pull) stages nothing. Memory stays a page's whatever a transaction's size:
  pages keep their caps, and the final apply reads the staging back in
  page-sized chunks. A pass that restarts (`startTables`) clears it.
  - **A transaction running across the pass**: each changes page carries its
    snapshot's running xids (`inProgress`); those below the cursor are kept
    (`pending_xids`) and sent with every later request (`pending`); the
    source answers which of them committed rows of this set
    (`pendingWrote`). Those rows lie behind the cursor. The source answers
    them in the same page, from the same snapshot, FIRST (`pendingChanges`:
    every log row of those xids, all or none, within the page's caps — the
    stream's own rows get what they leave, its first row no longer forced
    in; a row one of them wrote that a later transaction rewrote is under
    the later xid, itself ahead or pending — it waited on their row lock);
    the replica takes them with the page (one delivery per key) and the pass
    goes on. When they cannot be answered (one transaction larger than a
    page, or a source released before it), they stay pending and are asked
    again with each later page; only the pass's LAST page failing to answer
    them makes the pass read again from its floor, keeping the staging (the
    re-read replaces it key by key). Before (5661feaf8b) every such write
    restarted the pass, so a set whose writers straddled every pass would
    never end one — the copy, `source_now` and the NOTIFY frozen while
    staging grew. Now only a transaction larger than a page, straddling
    every pass, can; and that shows (below). A pending xid that ended without
    writing the set is forgotten, so the cluster's other transactions never
    restart a pass (a list past `MIRROR_PENDING_MAX` restarts it). Every
    restart is counted (`pass_restarts`, reset where a pass ends or starts
    over; an overflow restart counts too), so a pass that keeps starting
    over is a state its owner shows (site-mirror's freshness line from 3),
    never a silent freeze. A source
    released before `inProgress` sends none, and this race goes unseen
    there.
  - Not staged: a first copy or a copy a rebuild emptied (no reader reads it
    until `copied_at`), and a **custom sink** — a change stream its owner
    reduces at its own pace, handed each page as it comes (site-reports'
    sink refuses more than its pace's rows in one call).
- **The schema sink** (default): schema `tm_<set>_<hash of id>` (≤ 60 chars),
  one table per mirrored table, `CREATE TABLE … (LIKE public.<t> INCLUDING
  DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)` minus omitted columns.
  No FKs (a cascade arrives as tombstones), no triggers (not in `public`, so
  not in the change feed). **Unique / exclusion constraints are relaxed to
  plain indexes**: a copy passes through states the source never had (a
  value moved between two rows applied in one statement, a reconcile page
  ahead of the range still holding the old value).
  - Apply: tombstones `DELETE … WHERE (pk) IN (jsonb_populate_recordset …)`,
    then `INSERT (cols) SELECT cols FROM jsonb_populate_recordset(NULL::<s>.<t>,
    $rows) ON CONFLICT (pk) DO UPDATE`, `cols` = the columns both sides have.
    Rows arrive as the source's jsonb TEXT (core's `MirrorRow`) and are joined
    into one array literal: never a JS value in between, so a `numeric`'s
    scale, a jsonb `2.0` and a `bigint` past 2^53 arrive exactly and hash
    equal (pinned by the "values JSON cannot hold" test).
    A column the source lacks keeps its default on insert and its value on
    update; one it has extra is ignored; one this computer requires (NOT NULL,
    no default) that the source does not send is the outcome `source-older`,
    with nothing applied.
  - **Local rebuild**: at each pull's start the copy's fingerprint (the
    source's catalog digest, over the replica schema) is compared with
    `public.<t>`'s. A difference (a local migration) rebuilds the table in
    one transaction, no network: the old table moved to a scratch schema, a
    new one made LIKE public, the shared columns copied by name (a changed
    type cast), the scratch dropped. Rows are kept when every key column
    survives and every new column is nullable or defaulted, and the copy (in a
    savepoint) succeeds; otherwise the table starts empty, `copied_at` is
    cleared, and the reconcile refills it. A created or
    rebuilt table (or one added to the set) makes the replica reconcile.
  - **Indexes follow in place**: a migration that only adds or drops an
    index moves no column, so no fingerprint. At each pull's start every
    table not just made LIKE public has its non-key indexes compared, by
    definition from ` USING` on (no name; uniqueness relaxed as above;
    exclusion constraints and indexes over omitted columns left out), with
    `public.<t>`'s: a missing one is created on the copy, an extra one
    dropped — one catalog query a pull, no rows moved, no reconcile.
- **First sync** (`empty`): every table paged by `readMirrorCopy`, the floor
  the first page's `xmin`, then the stream until `done` — the only full copy.
  `withReplicaSchema` answers `ready: false` until then (`copied_at`), also
  when the source changed mid-copy and the replica reconciles the partial
  copy instead.
- **Reconciliation**: on `reconcile-required`, another identity or epoch, a
  fingerprint change on the source, or a local table created / rebuilt. Per
  table, per keys page `(afterPk, lastPk]`: the copy's own `(pk, h)` over the
  same range and the same columns (the source's hash expression, under
  `TimeZone = 'UTC'`); local keys the source lacks deleted, differing or
  missing ones fetched with `readMirrorRows` (in chunks, `remaining` asked
  again, `missing` deleted) — the page's deletes, upserts and progress in one
  transaction. Then the stream from the pass's floor. A source that changes
  identity or fingerprints mid-pass restarts the reconcile, and so does a
  pass whose current table the set no longer lists.
- **Version skew** — the two sides are released apart (main follows every
  push, a deployed site waits for a person), so this install's set and the
  source's differ for as long as the site's deploy waits. Before 2026-12-06
  one table added to a set (the source answering `unknown-table`) halted the
  WHOLE set until the site was deployed again: ~2 h of equin.ai's analytics,
  read meanwhile as stale stored totals. Now:
  - A pass that meets `unknown-table` for its current table walks on past it
    (progress `unserved`) and syncs every table both sides serve; where it
    ends the list becomes `unserved_tables`. Only a pass that read no page at
    all (the source serves none of the tables) stops on the refusal.
  - **A table appears in a readable copy only filled.** `prepareSchema`
    never creates one; where a pass ends `settleSchema` makes the copy hold
    exactly the tables the source served in it (an unserved one dropped, a
    served one made LIKE public), then the staged changes fill it — in the
    pass's last transaction. A copy nobody reads yet makes a table on first
    apply. So a read naming a table the copy does not hold fails 42P01 in
    the read, which `withReplicaSchema` answers `ready: false` with
    `missing` (and the `unserved` among them) — "not known yet", never an
    empty table read as current (analytics' `isSettled` would have read an
    empty `analytics_visits_changed_days` as "every stored total is
    current"). A missing relation outside the set is rethrown. A reader that
    needs only served tables reads on.
  - The source starting to serve the table (the site's deploy) changes its
    fingerprints, so the replica reconciles: only the new table's rows
    travel, and the pass's end creates and fills it. No manual step.
  - A refusal is trusted only under the fingerprints the pass adopted: a
    pass whose end finds an unserved table listed in them (the walk skipped
    it before its first page was read, and the site was deployed meanwhile)
    reconciles instead of ending. And the stream never takes a change for
    an unserved table, so none can be filled partly from deltas.
  - A read racing a pass end can see a table just created with an older
    snapshot (empty, once); the pass end's NOTIFY recomputes it — the same
    window as a local rebuild.
  - The other way: a table the source serves and this install does not name
    is never asked for, and its stream changes are ignored; a table the
    source stops serving (a rollback) reconciles and is dropped from the
    copy.
  - No set declares itself all-or-nothing, because partial sync cannot
    break a cross-table rule for a reader: a read is not-ready as soon as it
    names ONE missing table, and a read that names none depends only on
    tables synced whole together (analytics' report names the changed-days
    table, so it waits; its pulse reads visits only, so it reads on). A
    custom sink keeps the key index of a table the source stops serving (no
    tombstone is handed for rows never deleted).
- **A custom sink** (`sink: "custom"`): no schema; the owner's
  `apply(tx, batch, { reconciling, firstCopy })` runs in the page's
  transaction, and the replica keeps the **key index** `table_mirror_keys
  (replica_id, tbl, pk, h)` — key and hash of every applied row, no content —
  which a reconciliation compares against (keys typed by `public.<t>`'s row
  type for the source's order). The hash kept covers this install's columns
  only (recomputed from the row text when a newer source sends more), as the
  keys page's does. **The sink is handed each row content once**: only the
  upserts whose hash the index did not hold (`ON CONFLICT … WHERE h IS
  DISTINCT FROM excluded.h RETURNING`), so a re-delivery — the stream re-reads
  from its floor, and the stream after a copy or reconcile re-reads rows the
  pass already applied — never reaches it; tombstones are all handed. A hash
  moves with no change of the row's meaning, though: a column added on both
  sides moves every row's hash, and the reconcile hands the whole table again
  (the index keeps no content to re-hash it). So a sink that counts what it is
  handed must judge recurrence from the row's own facts, not from being
  handed it (site-reports' delivery ledger, `site_report_imports`).
- **No retention here.** Deletions — cascades, the source's retention, rows
  deleted while the replica was past the horizon — reach the copy only
  through the sync (tombstones, or a reconcile's deletes).
- **`withReplicaSchema`**: a read-only REPEATABLE READ transaction with
  `search_path = <schema>, pg_catalog` — no `public`, so the owner's own SQL
  runs unchanged on the copy and a table the set does not mirror fails
  instead of reading this computer's rows. `fn` also gets `{ sourceNow }`,
  the source's clock at the last applied page, read in the same snapshot: the
  "now" an owner's query runs as of, so it answers what the source would have
  at that moment (a whole copy without one throws).
- **Ownership**: `dropReplica` (schema + row + key index, one transaction);
  `sweepOrphanReplicaSchemas` drops every `tm_*` schema no row names (the
  `tm_` schema namespace is this plugin's) — schemas listed before rows, so a
  replica created meanwhile is never swept.
- **Forks**: `table_mirror_replicas`, `table_mirror_keys` and `table_mirror_staged` are
  `ExcludeFromFork`, `tm_*` is `ExcludeSchemaDataFromFork` with `keep: []`:
  a fork has empty `tm_*` schemas and no replicas, pulls its own copy on open,
  and the sweep drops the empty schemas.
- **Change signal**: `onReplicaApplied(setId, fn)` LISTENs on `table_mirror`
  through the host's `DatabaseDriver.listen` while anyone is subscribed, and
  resolves to the unsubscribe only once the LISTEN is active (a read after it
  cannot miss a page); `fn(null)` once a lost session is open again (a notice
  may have been missed).

Tests: `server/internal/replica.db.test.ts` — source and replica in one
throwaway database, `fetch` the source's readers in-process (counting what
travels): paged first copy, round trips, a cascade and a retention sweep, a
moved unique value, reconcile past the horizon (deletes gone, only differing
rows fetched), an epoch change, an in-flight write, the NOTIFY, concurrent
pulls, a local rebuild fetching only rows whose new column differs, a
local index added / dropped followed in place with no row fetched,
`source-older`, exact numeric / jsonb / bigint values, an unfinished first
copy that stays unreadable through a reconcile, one source transaction over
many pages and two tables reaching a reader whole with one NOTIFY, a
transaction running behind the cursor that commits mid-pass (answered
in-page, no restart; from a source that cannot answer, the pass read again
and its restarts shown in `pass_restarts`), version skew (a table the source does not serve skipped and
read as not-ready, the rest syncing; the site's deploy filling it by
reconcile; a source serving an extra table; a rolled-back source; a source
serving none), the custom sink's key index
(and re-deliveries never handed to it),
drop and sweep.

<!-- AUTOGENERATED:BEGIN — do not edit; regenerated by `./equin build` -->

## Plugin reference

- Description: The table mirror's replica half: one Postgres schema per replica (tm_<set>_<hash>) holding tables LIKE the local install's own (unique constraints relaxed, no foreign keys), filled by pullReplica — a transport-agnostic, budgeted pull, each page committed with its cursor in one transaction: a first copy, then the delta stream; while a copy is readable a pass's pages are staged (table_mirror_staged) and applied to it at once where the pass ends (NOTIFY table_mirror once), so a reader never sees part of a source transaction — a transaction running behind the cursor that commits mid-pass makes the pass read again; key + hash reconciliation (deleting keys the source no longer has, fetching only rows whose hash differs) when deltas cannot be trusted — reconcile-required, another source identity or epoch, a source fingerprint change, a table created or rebuilt locally (LIKE + INSERT … SELECT + swap); a custom sink in place of the schema, backed by the content-free key index table_mirror_keys; withReplicaSchema runs the owner's own SQL on the copy (search_path = the replica's schema, pg_catalog); onReplicaApplied is the change signal; replicas and their schemas are left out of worktree forks.
- Server:
  - Contributes:
    - `fork-data-exclusion` "table_mirror_keys"
    - `fork-data-exclusion` "table_mirror_replicas"
    - `fork-data-exclusion` "table_mirror_staged"
    - `fork-schema-data-exclusion` "tm_*"
    - `change-feed-exclusion` "table_mirror_keys"
    - `change-feed-exclusion` "table_mirror_staged"
  - Uses:
    - `database.DatabaseDriver`
    - `database.ListenSession`
    - `database/admin.ExcludeFromFork`
    - `database/admin.ExcludeSchemaDataFromFork`
    - `database/sql-column.parsedJson`
    - `database/sql-column.parsedText`
    - `database/table-mirror/source.MirroredTable`
    - `database/table-mirror/source.MirrorSetDefinition`
    - `database/table-mirror/source.mirrorSql`
    - `database/table-mirror/source.readTableFingerprints`
    - `ids.externalIdColumn`
    - `network/live/change-feed.ExcludeFromChangeFeed`
  - DB schema:
    - `plugins/database/plugins/table-mirror/plugins/replica/server/internal/schema-sink.ts`
    - `plugins/database/plugins/table-mirror/plugins/replica/server/internal/tables.ts`
  - Exports (types):
    - `EnsureReplicaOptions`
    - `MirrorCustomSink`
    - `MirrorFetch`
    - `MirrorFetchFailed`
    - `MirrorSinkBatch`
    - `PullReplicaOptions`
    - `PullResult`
    - `ReconcileReason`
    - `ReplicaAppliedHandler`
    - `ReplicaAsOf`
    - `ReplicaOutcome`
    - `ReplicaPhase`
    - `ReplicaProgress`
    - `ReplicaRead`
    - `ReplicaSinkKind`
    - `ReplicaTx`
  - Exports (values):
    - `ConcurrentPullError`
    - `dropReplica`
    - `ensureReplica`
    - `onReplicaApplied`
    - `pullReplica`
    - `sweepOrphanReplicaSchemas`
    - `tableMirrorReplicas`
    - `withReplicaSchema`
- Cross-plugin:
  - Imported by:
    - `apps/deploy/analytics/dashboard`
    - `apps/deploy/analytics/sessions`
    - `apps/deploy/site-messages/inbox`
    - `apps/deploy/site-mirror/pull`
    - `apps/deploy/site-subscribers/list`
- Exemptions:
  - Exempts itself from:
    - `sql-writes:fit:hand-written` — `server/internal/schema-sink.ts` (sanctioned)
    - `sql-writes:fit:dynamic` — `server/internal/schema-sink.ts` (sanctioned)
    - `imperative-create-table-allowlisted` — `server/internal/schema-sink.ts` (sanctioned)

<!-- AUTOGENERATED:END -->
