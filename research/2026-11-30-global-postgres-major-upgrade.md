# Embedded Postgres major upgrade (18 → 19, and every later major)

Task: task-1796023510-kck4xv. Category `global`: database/embedded, infra/deps, gateway, build/converge, launcher, the external `pg-client-embedded` repo.

## Context

PostgreSQL 19.0 shipped 2026-11-19. On 2026-11-30 the deps upgrade tried `@embedded-postgres/*` and `@equin/pg-client-*` 19.0.0(-beta.20). It was refused (`embedded:server-major`, and the `postgres-binaries` smoke). Both package sets are held below `19.0.0-0` (review by 2027-02-27).

A data dir opens only with the major that wrote it, so moving to 19 means migrating it (`data-pg18` → `data-pg19`). Nothing does that today. That migration has to run **unattended on every install**:

- the author's machine;
- every clone (`install.sh` clones; updates arrive as `./equin upstream merge` of a release tag, after which main's convergence run rebuilds and follows the gateway);
- every deployed release host (equin.ai). Its `<DIR>/postgres/data-pg18` outlives every deploy, and its binaries are vendored in the bundle (`PG_BIN_DIR`).

What we gain matters here:

- `NOTIFY` wakes only the backends listening on that channel (our change feed).
- Autovacuum decides what to vacuum first by a score, and vacuums indexes in parallel. `server-settings.ts` documents autovacuum churning `shared_buffers` across ~490 databases.
- Queries can mark pages all-visible (less vacuum work).
- I/O workers scale automatically, foreign-key checks and sorting are faster, and the planner turns `NOT IN` into anti-joins.
- New SQL: `ON CONFLICT DO SELECT … RETURNING`, `REPACK (CONCURRENTLY)`.
- New views `pg_stat_lock` and `pg_stat_autovacuum_scores`, and `log_lock_waits` is on by default.

### Agreed with the user

- **pg_upgrade with the cluster stopped**, `--clone` (or `--copy`), never `--link`/`--swap`, so the old data dir is never modified.
- `--check` runs first while the old cluster is still live. `--jobs` makes the downtime short. Logical replication was considered and rejected: too much fragile machinery for about a minute, once per major.
- **A failure before the commit point leaves the install on 18 and running.** It files a report and is not retried automatically.
- **Backends are held down during the window.** The page says explicitly what is happening: *"Migrating PostgreSQL 18 → 19 — equin will be back shortly."*
- **The old data dir is kept 30 days**, then deleted automatically. A manual revert (it loses the writes made since) works until then.
- **The author's machine goes first** (canonical main). A release is cut only after it has run cleanly there.

### Facts from exploration that shape the design

- **A gateway restart never restarts Postgres.**
  - Follow-main and handover run `AdoptAll` (`gateway/supervisor.go:271`): when the socket answers, `start.ts` is not even run.
  - Only a reboot or a crash runs a fresh start. So the upgrade needs its own trigger.
- **The watchdog re-runs `start.ts` within ~2 s of the socket going away** (`supervisor.go:452-492`).
  - The supervisor has no way to stop or hold a service: its HTTP surface is GET only (`gateway/proxy.go:567-585`).
  - Start commands are bounded at 5 min (`defaultStartCommandTimeout`).
  - So the upgrade cannot live inside `start.ts`, and it cannot stop the postmaster while the watchdog is watching.
- **Backends already have a held stop**: `POST /gateway/worktrees/<wt>/stop?hold=1` (`gateway/proxy.go:671-700`, `Worktree.StopHeld`). A deploy restart releases it.
- **Neither package ships pg_upgrade.**
  - `@embedded-postgres` (third party, Zonky builds) ships only `postgres`, `initdb` and `pg_ctl`.
  - `@equin/pg-client` is ours (external repo `equinai/pg-client-embedded`) and ships only `pg_dump` and `pg_restore`.
  - pg_upgrade needs the old major's `postgres`, `pg_ctl` and `pg_controldata`, and the new major's full set. To verify against the 19 sources: the new set includes `pg_dump`, `pg_dumpall`, `pg_restore`, `psql`, `pg_resetwal`, `initdb` and `vacuumdb`.
- **infra/deps cannot hold two versions of one npm package as two deps today.**
  - `lockEntry` in `infra/deps/deps/internal/package-copy.ts:154-198` requires `spec.startsWith(name + "@")`, which an npm alias fails.
  - The rollback hold `machine-postgres` (`deps/internal/daemon.ts`) keeps the bytes of the last-started binaries, but not the client tools.
- **Several paths still assume the cluster's major is a compile-time constant.**
  - `PG_DATA_DIR` and `pgPostmasterPidFile` are frozen to `PG_MAJOR` (`embedded/shared/internal/paths.ts:39-85`).
  - Their consumers: launcher teardown (`launcher/server/internal/boot.ts:1102`) and root-migration (`root-migration/cli/migrate.ts:333`).
  - Right after a bump, a live 18 postmaster is invisible to them.
- **A data migration is DML only and runs in the boot transaction**, so it cannot `REINDEX` or `ANALYZE`.
  - Forks copy the migrations ledger, so a step done in the base database is not redone in a fork.
  - Every fork lives in the same cluster, though, so a cluster-wide pass reaches them all.

## Design

### 1. The cluster's data dir is a pointer, not a constant

- `postgres/current` is a symlink to `data-pg<N>`. Swapping it atomically (write a temp symlink, then `rename`) is the upgrade's commit point. Swapping it back is the revert.
- `PG_DATA_DIR` becomes `clusterDataDir()`, which reads the pointer. When the pointer is absent (installs from before this change), it is created pointing at the only valid `data-pg<N>`. Two valid dirs and no pointer is a loud failure.
- `clusterMajor()` reads `PG_VERSION` from that dir.
- `pgPostmasterPidFile(root)` resolves through the pointer, so teardown and root-migration see the live postmaster whatever its major.
- `PG_MAJOR` keeps one meaning: **the major main declares** (the binaries' major). `embedded:server-major` and the lockstep group are unchanged.
- The `data-dirs` claim `data-pg*` still covers both dirs.

This ships first, on 18, with no change in behaviour.

### 2. `start.ts` runs the cluster on the binaries of the cluster's major

`start.ts` never upgrades.

- If `clusterMajor() === PG_MAJOR`, it starts on the declared `postgres-binaries`, exactly as today.
- If the cluster's major is older, it starts on the **previous-major binaries** main also declares (§3), and logs `cluster on PG <N>, upgrade pending`.
  - This is what a reboot between "release merged" and "upgrade ran" hits, so the app comes up on 18 instead of refusing.
- `assertSameMajor` / `assertNoOtherMajorCluster` become "binaries major === cluster major".
- `start.ts` takes the cluster lifecycle flock (`packages/flock`) **non-blocking**. If the upgrader holds it, it fails loudly with "PostgreSQL major upgrade in progress (pid …)". The watchdog is held during the upgrade (§4), so this only fires for a rare cold gateway start mid-upgrade, and it names the cause.

### 3. Binaries: previous major and upgrade tools, declared on main

**External repo `pg-client-embedded`**
- `build.sh` also builds and ships `pg_upgrade`, `pg_controldata`, `pg_resetwal`, `psql`, `pg_dumpall` and `vacuumdb` (all frontend programs, same static libpq).
- Publish 18.7.x and 19.x with them.
- Its smoke test gains a pg_upgrade round trip (18 → 19 on a throwaway cluster).

**infra/deps**
- Package-copy accepts an **npm alias** (`"pg18-darwin-arm64": "npm:@embedded-postgres/darwin-arm64@18.7.0-beta.19"`). `lockEntry` resolves the alias key and checks the aliased name, and `install` copies `node_modules/<alias>`.
- The npm updater (`movedAs`) and the `agree: version` groups learn aliases. An alias pinned to an older major is held below the next major by its own hold, reviewed like every hold.

**Declared deps**
- `embedded/plugins/binaries`: `postgres-binaries` (PG_MAJOR) and `postgres-binaries-previous` (alias, PG_MAJOR−1).
- `client-tools`: `pg-client` (PG_MAJOR, now with the upgrade tools) and `pg-client-previous` (alias, PG_MAJOR−1, for `pg_controldata`).

**Lifetime and bundles**
- The previous-major deps stay declared for as long as installs may still be on that major: until the next major bump, which replaces them. A clone that skips a whole major (still on 17 when main is at 19) can't upgrade automatically. It gets the loud "cluster on PG 17; main declares 19 and 18" failure, with the manual path in the message. That's acceptable given one major a year.
- Release bundles vendor both as `pg/` and `pg-prev/` (`framework/cli/plugins/release/cli/run.ts:~1256`, `PG_CLIENT_TOOLS`) plus the extra tools. `launch.ts` sets `PG_PREV_BIN_DIR`.

### 4. Gateway: hold and release a supervised service

This is the twin of the backend's `stop?hold=1`:

- `POST /gateway/services/<name>/hold?reason=…` stands the watchdog down. The state becomes `held` with the reason, and the `/status` JSON gains `held: { reason, since }`. It does not stop the daemon; the holder does that.
- `POST /gateway/services/<name>/release` runs the start command, waits for readiness and re-arms the watchdog (the `recoverService` path, without filing an outage).
- A hold does not survive a gateway restart. A restart re-adopts or re-runs `start.ts`, which meets the flock (§2). The trigger (§6) runs inside the convergence run after `followMainGateway`, under the deploy lock, so no convergence-driven gateway restart overlaps it.

**Backends held with a message**
- `stop?hold=1` gains `&reason=<text>`.
- While a backend is held with a reason, the gateway's held/starting interstitial shows that text: *"Migrating PostgreSQL 18 → 19 — equin will be back shortly."* The page reloads when the backend is back, using the interstitial's existing mechanism; this needs checking in implementation.

### 5. The upgrader: `database/embedded/plugins/major-upgrade`

There is one module and two callers (§6). Its steps run in this order:

1. **Plan (pure, unit-tested).** From `clusterMajor()`, the declared major, both binary dirs and the filesystem, it answers `current` | `blocked { why }` | `upgrade { from, to, mode, jobs }`.
   - `mode` is `clone` if `pg_upgrade --check --clone` accepts it (APFS, btrfs/xfs reflink); otherwise `copy-file-range` (Linux) or `copy`, after a space check.
   - The space check is `statfs` free ≥ data size × 1.2. Its message names how much space is needed.
   - `blocked` covers: a failure mark (step 6), a major gap above 1, missing tools, or not enough space.
2. **Pre-check, live.** `initdb` the new dir into `data-pg<to>.partial/` with the same flags as `start.ts` (`--no-locale --encoding UTF8 -A trust`), then `pg_upgrade --check` against the running old cluster. A failure is reported and marked, with **no downtime**.
3. **Window.** Take the lifecycle flock and write the status record (`upgrading`).
   1. Hold every backend with the reason.
   2. Hold the `postgres` and `pgbouncer` services.
   3. `pg_ctl stop -m fast` the old postmaster.
   4. `pg_upgrade --<mode> --jobs <cores> -b <prevBin> -B <newBin> -d data-pg<from> -D data-pg<to>.partial`.
   5. Rename `.partial` to `data-pg<to>`.
   6. Start it on a private socket and run the **per-database fixups** (below).
   7. Stop it.
   8. **Commit:** swap `postgres/current`, then write the status record (`committed`, with `oldDirDeleteAfter = now + 30d`).
   9. Release the `postgres` and `pgbouncer` services (which runs `start.ts` on the new major).
   10. Restart the backends (deploy restart, which releases the holds).
4. **After the window, in the background:** `vacuumdb --all --analyze-in-stages --missing-stats-only`, then `--analyze-only`, as the 19 docs ask. The app works meanwhile, with coarser plans for a few minutes.
5. **Failure before the commit.**
   - Remove `data-pg<to>*`.
   - The pointer is unchanged, so releasing the service starts 18 again. Restart the backends.
   - Write the failure mark `postgres/upgrade-failed.json` (`{ from, to, step, error, at }`).
   - File report kind `pg-major-upgrade-failed` via `fileReportFromProcess`, naming the step and the output tail.
   - The mark stops any automatic retry. `./equin db upgrade --retry` clears it.
6. **Interrupted** (a crash or reboot inside the window, found as a stale `upgrading` record with no live holder of the flock).
   - Before the commit: clean up and retry **once**. A second interruption is marked as a failure.
   - After the commit: the pointer is the truth. Nothing to undo; finish the release steps.
7. **Fixups registry.** A plugin contributes `MajorUpgradeFixup { id, crossing: 19, perDatabase(sql) }`, collected through the plugin's own folder (generic, so the upgrader names no contributor).
   - The first is `search/engine`'s: rebuild `search_documents.tsv` (`UPDATE … SET title = title` recomputes the stored generated column) and `REINDEX` its GIN index. The 19 notes require this after pg_upgrade (full-text search now classifies characters by the database's locale provider).
   - It runs on every database in the new cluster before the backends come back, so forks made before the upgrade are covered.
8. **Old dir retention.** A scheduled `defineJob` (daily) deletes `data-pg<from>` once `oldDirDeleteAfter` has passed and the pointer is not on it.
   - `./equin db upgrade --revert` (before deletion) holds the backends, swaps the pointer back, starts the old cluster and says plainly that writes made since the upgrade are lost.

**CLI:** `./equin db upgrade [--check | --retry | --revert]`.
- `--check` prints the plan and runs the live pre-check.
- Without flags it runs the upgrade now. That's for the author to run deliberately, and it is what the trigger calls.

### 6. Triggers

**Clones and the author's main**
- The convergence run (`framework/cli/plugins/build/cli/internal/converge.ts`), after `followMainGateway`, calls the upgrader's plan.
- On `upgrade` it runs the upgrade in the same deploy-locked run. On `blocked` it files the blocked reason once (a fingerprinted report).
- Every install therefore upgrades at the first convergence after it merges the release, a moment the user chose.

**Release hosts**
- The launcher's host boot (`launch.ts` / `launcher/server/internal/boot.ts`) runs the same upgrader before it starts Postgres, when the bundle's `pg/` major is newer than the data dir's.
- Nothing is running yet there, so no holds are needed. A `launch swap` that changes Postgres already restarts the host (exit 3).

### 7. Visibility

- The status record (`postgres/upgrade-status.json`) is watched (no polling) by a machine plugin and served as a `liveValue`.
- A **Database cluster** row in the health report:
  - `info` "PostgreSQL 19 (upgraded from 18 on …; 18's data kept until …)";
  - `attention` on a failure or block, linking the report and the `--retry` hint;
  - `info` "upgrading" while the window is open.
- The daemon-binaries row keeps covering the binary versions.
- The release notes of the release that bumps the major say "this release upgrades your database to PostgreSQL 19", with the window's estimate.

### 8. The update agent owns the update until main serves it

Today the upstream-merge agent hands back once its worktree builds. Main's redeploy runs after that, and so does the upgrade with it, so no one is watching when they run. The update task owns the update **end to end**: merge → push → main redeployed (the database upgrade included) → app verified. This applies to every update, not only this one.

**Waiting for main's deploy: a new target of the existing `./equin await`, `./equin await main-deploy [<sha>]`** (not a new command: `await` is already how an agent waits on a long op and is woken when it ends. Today it only reads this checkout's ops, and nothing lets an agent wait on main's convergence run after a push)
- It waits until main's convergence run that includes `<sha>` (default: the commit just pushed) has ended.
  1. It first waits for a run that has started on a commit containing `<sha>`.
  2. Then it waits for the deploy lock (`worktreeArtifacts.deployLock("main")`) to be free. The shared lock is granted as soon as no run holds it, so there is no polling: the same mechanism as `awaitDeploySettled` in `e2e-harness/e2e/deploy-settled.ts`.
- It answers one verdict:
  - `ok`: main serves `<sha>`, `/api/health` names that run, the gateway follow succeeded, and the cluster is on `PG_MAJOR`;
  - `failed { step, report }`: the build, the gateway follow, or the database upgrade (with the `main-deploy-failed` or `pg-major-upgrade-failed` report it filed);
  - `blocked { why }`: the upgrade's plan answered `blocked`.
- Exit codes follow `./equin await`: 0 ok, 1 failed, 70 still running.
- It is long-running, so an agent runs it in the background and is woken when it exits.

**`UPSTREAM_MERGE_PROMPT` (`plugins/upstream/shared/merge-prompt.ts`)**
- **Step 3 gains the pre-check:** `./equin db upgrade --check` (live, no downtime). The agent's report says what landing will do ("upgrades your database to PostgreSQL 19; equin is offline about a minute"), or why this install can't upgrade yet.
- **A new last step, before the agent may exit:** *"After the push lands, run `./equin await main-deploy` in the background and wait for it. You are done only when it answers ok AND you have opened main's app and checked it works (it loads, the health report has no new attention row, Debug → Reports holds nothing new). If it fails, investigate it as your own task: this conversation owns the update until main serves it. Tell the user what failed and what you did, and offer to file the failure as a GitHub issue upstream with the report attached (the user approves before anything is sent)."*
- **When the user, not the agent, lands the push**, the same rule holds: the agent's conversation stays open for it.
- **Failure wake-up:** a `main-deploy-failed` or `pg-major-upgrade-failed` report whose deploy contains an update task's merge wakes that task's conversation with the report (`message_agent`).
  - This covers the cases where the agent had already exited (the user landed it later, or an interrupted window failed on retry).
  - The health row already links the update to its conversation, which is how the report finds it.
- **To verify in implementation:** whether a changed default `prompt` reaches installs that never edited the Upstream merges config (the automation commits its default into the config). If it doesn't, the new step must reach them some other way, for example a part of the prompt the user can't edit.

**Implemented (P6b, task-1796054227-ebqn6s):**
- `./equin await main-deploy` reads a new record the convergence run writes under the deploy lock (`deploy-run.json`, `build/converge/core/deploy-run.ts`) rather than `/api/health`: the head it converged toward, its exit, its builds' outcome and its gateway follow. A record with no end beside a free lock is a run that died. The DB upgrade adds its step there.
- The prompt verification: a changed default `prompt` does reach installs that never edited it (the committed `upstream-merge.origin.jsonc` is the default layer, replaced by the merge); an edited prompt is the user's. The release that brings the new step still runs on the old prompt, which the failure wake-up covers.
- The wake-up keys on "main holds the release but does not serve it" (`releaseAwaitingInstall`), since the gateway's `main-deploy-failed` payload names no commit; `build-failed` must also have failed on a commit holding the release.
- Left to P6: the `db upgrade --check` pre-check step, the `pg-major-upgrade-failed` wake-up kind, and the update notice line.

**The update notice**
- The "equin is out of date" row and notification gain one line when the release crosses a Postgres major: *"This update moves your database to PostgreSQL 19 (about a minute offline)."*
- It is read from the release's declared `PG_MAJOR` against the install's `clusterMajor()`.

**Implemented (P6, task-1796054242-kywzk5):**
- Main's trigger: the convergence run, after its follow, runs `./equin db upgrade --unattended` **from the slot main now serves** — the run's own code is the previous deploy's, so its `PG_MAJOR` is the old one. Its verdict is the deploy record's `database` step; not asked while the gateway is being restarted onto main's (`switching`), since the window holds through the gateway.
- `blocked` is filed once per reason (`postgres/upgrade-blocked.json`); a failure mark's block files nothing more.
- The statistics pass runs in main's backend (`major-upgrade.analyze`, queued at boot while the status says it has not finished), not in the trigger, which holds the deploy lock or the boot.
- The update notice reads the release's major from `pg-major.json` at the release tag (PG_MAJOR became data for this), and the time from `estimateWindowSeconds` on this machine's database count — never a fixed "about a minute".
- The wake-up: `pg-major-upgrade-failed` comes after main serves the release, so it wakes the newest release's update task whether or not it is installed.
- Not done: pruning finished forks right before the window (a CLI run cannot run main's supervised reap and wait for it) — a follow-up; and a release host's report has no outbox drainer (no main there).

### 9. Rule for the release cycle after a bump

An install can stay on the previous major: an upgrade that failed or was blocked, or a reboot before the next rebuild. So **for one release cycle no code may require the new major's features**.
- This is part of the bump's checklist.
- It is a check: no SQL that only 19 accepts, enforced once `libpg-query` has a 19 grammar.

### 10. Gate for future majors

`scripts/smoke.ts`, for a lock whose major is PG_MAJOR+1, stops refusing and runs an **upgrade smoke** instead:
1. `initdb` a throwaway cluster on the previous binaries and seed it (a table, a generated `tsvector` column with a GIN index, a sequence).
2. Run the real upgrader's steps on it, fixups included.
3. Start it on the new binaries and check the data.

`embedded:server-major` keeps requiring the lock's major to equal `PG_MAJOR`, so the bump stays one deliberate change: PG_MAJOR+1, the deps, and the previous-major aliases, together.

## Phases (each lands on its own, behaviour-neutral until P7)

| # | What | Where |
|---|---|---|
| P0 | **Measure.** On a `cp -c` clone of the author's `data-pg18` (scratch dir, private socket), hand-run pg_upgrade 18→19 with locally built binaries, `--clone --jobs 8`. Record the downtime (per step), the fixup time and the ANALYZE time. Run the 19 release-note checks (`btree_gist` inet, CR/LF in names). | scratch only |
| P1 | pg-client builds the upgrade tools (18.7 + 19) | external `pg-client-embedded`; `client-tools/server/internal/bin.ts` (`PgClientTool`), `client-tools/lint/no-path-pg-client.ts` |
| P2 | npm-alias package-copy and updater support; declare the `*-previous` deps (aliases pinned to 18 today; they become real at the bump) | `infra/deps/deps/internal/package-copy.ts`, npm updater, `embedded/plugins/binaries/deps/index.ts`, `client-tools` deps |
| P3 | Cluster pointer, `clusterDataDir()` and `clusterMajor()`; `start.ts` picks binaries by the cluster's major; lifecycle flock | `embedded/shared/internal/paths.ts`, `embedded/scripts/start.ts`, `launcher/server/internal/boot.ts`, `root-migration/cli/migrate.ts` |
| P4 | Gateway service hold/release, and backend hold reason on the interstitial | `gateway/supervisor.go`, `gateway/proxy.go`, the held-page template |
| P5 | Upgrader plugin: plan, steps, fixups registry (+ the search fixup), failure mark, report kind, status record, retention job, CLI | new `database/embedded/plugins/major-upgrade`; `search/engine` fixup |
| P6 | Triggers (converge, launcher boot), health row, release bundle `pg-prev/` | `build/cli/internal/converge.ts`, `infra/launcher`, `framework/cli/plugins/release` |
| P6b | `./equin await main-deploy`; the merge prompt's pre-check and await-and-verify steps; failure wake-up of the update conversation; the update notice line. Useful on its own, for every update. | `framework/cli/plugins/await`, `upstream/shared/merge-prompt.ts`, `upstream` machine/web, `reports-investigation` |
| P7 | Upgrade smoke as the gate; then **the bump**: PG_MAJOR 19, lift both holds, aliases → 18. Land on canonical main; the author's machine upgrades at its next convergence; watch it; then cut the release. Ideally on 19.1 (expected ~Feb 2027, which matches the hold's review date). | `embedded/scripts/smoke.ts`, both `package.json` |

## Risks kept in view

- **Unattended on unknown machines**: filesystems, low disk, a postmaster that won't stop. Handled by the live `--check`, the space check, never modifying the old dir, and a failure meaning "still on 18, with a report".
- **Revert after the commit loses writes.** It is manual only, and says so.
- **The interstitial reload.** Pages already open must come back by themselves when the backends restart (verify in P4).
- **19-only SQL** stays unusable until `libpg-query` (sql-writes) moves to a 19 grammar. That's a follow-up, not a blocker.
- **`db-triggers` fingerprints** use `md5(pg_get_*def)`. If 19 prints definitions differently, the first boot reinstalls the triggers once per database. That's benign; watch its time in P0.

## Verification

- **Unit:** the plan function (every branch: current, clone, copy, not enough space, failure mark, major gap, missing tool), pointer resolution (absent → created, two dirs → loud), and the interrupted-window recovery logic.
- **Integration:** the upgrade smoke (§8) runs the real steps on throwaway clusters in `./equin test`, both the success path and an injected failure at each step (asserting the pointer, the old dir, the mark and the report).
- **Gateway:** Go tests for hold/release (the watchdog does not restart a held service; release re-arms it; a restart drops the hold).
- **The update loop:**
  1. In a throwaway clone with an upstream, take a release with a trivial change.
  2. Have the update agent merge, push and run `await main-deploy`.
  3. Check it answers `ok` and the agent exits only after verifying.
  4. Inject a build failure and an upgrade failure. Check the verdict is `failed` with the report, and that a pushed-then-exited conversation is woken.
- **End to end before the bump:** `./equin db upgrade --check` on the author's machine, against the 19 deps declared in a worktree, with the live pre-check only.
- **The bump itself:** the author's main upgrades at convergence. Check:
  - the health row reads PostgreSQL 19;
  - `SELECT version()` reports 19;
  - search returns results;
  - no `pg-major-upgrade-failed` report;
  - the ANALYZE pass finishes;
  - the timeline shows the window's length against the P0 measurement.

  Only then cut the release.

## P0 measurements (2026-11-30)

Task: task-1796054194-gzbzac. Measured on a copy of main's cluster, in a scratch dir, on a private socket and ports. The live cluster was never stopped or signalled.

### Setup

- **Host.** The author's machine: 18 cores, 64 GB, APFS. Its load average was **31–38 for the whole session** (other agents building), so every number below is pessimistic for a quiet machine.
- **Cluster.** PostgreSQL 18.6 (Zonky build), 81 databases (79 connectable: `singularity` 1.7 GB plus worktree forks of ~450 MB each), 24 GB, **136,077 relation files**. Data checksums are on, the locale provider is libc `C` (`--no-locale`), UTF8, and the only extension is `plpgsql`.
- **Binaries.** 18.6 and 19.0 built from the official tarballs (sha256 checked), `--with-icu --with-lz4 --with-zstd`, about 6.5 min for both in parallel. 18.6 was the old bindir, 19.0 the new one. The new cluster was `initdb`'d with `start.ts`'s flags (`-U singularity -A trust --no-locale --encoding UTF8`).
- **The copy.** A consistent copy is harder to take than expected.
  - The live cluster recycles WAL within seconds. Every worktree fork's `CREATE DATABASE` requests a checkpoint: since 2026-09-09, 61,975 checkpoints were requested and 17,659 timed. `wal_keep_size` is 0 and WAL runs at 130–400 MB/min.
  - `pg_basebackup -X stream` failed twice with "requested WAL segment … has already been removed", once with its temporary slot and once with a slot created by `-C`. The second failure is not explained.
  - A first attempt that copied `pg_wal` after `pg_backup_stop` had lost its checkpoint segment.
  - What worked: `pg_receivewal` started first, waited until its `write_lsn` passed the current insert LSN, then `pg_backup_start(fast)`, `cp -c -R` of the data dir, `pg_backup_stop`, and the streamed WAL plus the `backup_label` put into the copy. It took 67 s, and recovery on 18.6 took 55 s.
- **Not visible:** the live postmaster's stderr. `services/postgres.log` stops on 2026-11-17 22:04, when the gateway restarted and re-adopted the postmaster. Its fds 1 and 2 are a pipe that nothing appends to the log any more.

### Compatibility: no blocker

`pg_upgrade --check --clone` (19.0) against the running old cluster: **"Clusters are compatible"**. Every check passed, including the 19 release-note ones: `gist_inet_ops`/`gist_cidr_ops` (no `btree_gist` anywhere), objects affected by the Unicode update, not-null constraint inconsistencies, and names of databases, roles and tablespaces (no CR/LF). It also passed the data type usage, required libraries and logical slot checks. The upgrade itself completed every time.

### Timings, as the design is written (`--clone --jobs 18`)

| Step | Time | In the window? |
|---|---|---|
| `initdb` 19 into `.partial` | 4.6 s | no (pre-check) |
| `pg_upgrade --check --clone`, old cluster live | 83.8 s | no |
| `pg_ctl stop -m fast` of the old cluster | 1.0 s on the copy (cold buffers); the live one also writes its shutdown checkpoint | yes |
| `pg_upgrade --clone --jobs 18` | **246 s**, 299 s, 297 s (`--no-sync`) over three runs | yes |
| start 19 on the private socket | 0.35 s | yes |
| search fixup, 78 databases (72 with rows), sequential | **118 s** (101 s on a second run) | yes |
| stop 19 after the fixups (shutdown checkpoint of what they dirtied) | 58 s, 19 s | yes |
| `vacuumdb --all --analyze-in-stages --missing-stats-only --jobs 4` | 168 s | no (after) |
| `vacuumdb --all --analyze-only --jobs 4` | 237 s | no (after) |

**Window as designed: about 7 minutes**, not "under a minute". That is 1 + 246 + 0.4 + 118 + 58 s, plus `start.ts` and the backend restarts.

**Where pg_upgrade's 246–299 s goes** (run 3, from the retained output's file times):

| Phase | Time |
|---|---|
| Checks plus the globals dump (the in-window checks run again) | 30 s |
| Schema dumps of 81 databases (parallel) | 11 s (32 s in another run) |
| Schema restores into the new cluster (parallel) | 53 s (61 s) |
| **Cloning user relation files** | **~150 s** (~185 s) |

`--jobs` parallelizes the dumps and restores per database, but the file transfer only **per tablespace**. With one tablespace, 136k files are cloned one after another at about 1.1 ms per file; plain `cp -c` costs about 0.75 ms per file. `--no-sync` saved nothing.

**The cost is linear in the number of databases.** The same cluster reduced to the main database alone (3,264 files, 1.7 GB):

| Step | Time |
|---|---|
| `pg_upgrade --clone` | **5.2 s** |
| fixup | 2.4 s |
| `--missing-stats-only` | 0.4 s |
| `--analyze-only` | 33 s |

So a clone install, with one database and a few forks, is in the "under a minute" range. The author's main, with 79 databases, pays about 3–4 s per database.

**Variant: parallel clone, then `--swap` on the copy** (the old dir is still never modified):
- With the old cluster stopped, `cp -c` the top level and the `base/<oid>` dirs with `xargs -P 18`: **20–29 s** for 136k files.
- Then `pg_upgrade --swap --jobs 18` on that copy: **114 s** (the checks, dumps and restores; the swap itself only renames).
- **Window: 135 s**, against 246–299 s.

### Fixups

- **Search fixup** (`UPDATE search_documents SET title = title`, then `REINDEX` the GIN index). It takes 0.7–0.9 s per database warm and 2.4–4.6 s cold. The time is CPU in `to_tsvector('english', …)` over about 2.7 MB of `body` text per database (263 rows, 10 MB with TOAST).
  - `EXPLAIN ANALYZE` reads about 50k shared buffers for 263 rows.
  - The change-feed statement trigger costs 0.3–1.2 ms warm, and 140–410 ms on its first call in a fresh backend (plpgsql compile).
  - `REINDEX` is about 0.3 s, and opening a connection about 0.2 s per database.
  - It is independent per database, so it parallelizes.
- **db-triggers fingerprints.** All 65,947 objects stamped `db-triggers:` across 79 databases have `md5(pg_get_functiondef / pg_get_triggerdef)` **identical on 19** (0 mismatches, and 0 on 18 before the upgrade). The first boot on 19 reinstalls nothing.

### Consequences for the design

1. **The downtime estimate is ~7 min on the author's main, < 1 min on a typical install.** The page text and release note ("about a minute") must say "a few minutes" or be computed from the database count. Downtime scales with the databases in the cluster, not with the data size.
2. **Prefer parallel `cp -c` plus `--swap` on the copy over `--clone`** (§5 step 3.4). It keeps the old dir unmodified, roughly halves the window on main, and makes the file transfer use every core. On Linux without reflink the copy is a real copy, so keep `--clone`/`--copy` as the plan's fallback and keep the space check.
3. **Run the fixups in parallel** across databases (`--jobs`, like pg_upgrade): ~118 s becomes ~10 s.
4. **Skip the private start/stop around the fixups.** The fixups are idempotent, so run them on the cluster `start.ts` brings up, before the backends are released. That saves the shutdown checkpoint (19–58 s) and a start. The commit point then moves before the fixups, and an interrupted fixup is re-run after the commit.
5. **Fewer databases means a shorter window.** Worktree forks whose worktree is gone are dead weight in the window, at 3–4 s each. Sweep them before the window (or let the pre-check report how many there are and the estimated time).
6. **ANALYZE after the window is long on main:** 168 s + 237 s with `--jobs 4`. It's fine in the background as designed. pg_upgrade 19 carries most statistics, which is why `--missing-stats-only` is the shorter pass.
7. **The upgrade smoke (§10) and the space check can rely on these facts:** `--check` passes on today's schema, and the triggers need no reinstall.
8. **Side findings, to file:**
   - The live postmaster's log goes nowhere since the 2026-11-17 re-adoption.
   - Every worktree fork requests a checkpoint: 62k requested in 82 days, so WAL is recycled within seconds. Any future base-backup-style tool (backup, P0-like measurements) needs the receive-first approach above.
