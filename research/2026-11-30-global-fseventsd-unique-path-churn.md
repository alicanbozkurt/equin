# fseventsd's 11-30 stuck state: the event table's cap, and who fills it

Task: task-1796067594-kakbpu (report-1796063909-23ed48). Follows
research/2026-11-10-global-fseventsd-relapse-orphaned-churn.md.

## What happened

fseventsd pid 55179 (19 days old) sat at 16–26 MB RSS until 16:03 UTC on
2026-11-30. From then on it grew at about 1 GB/h (4.2 GB by 19:40) and has been
pinned at ~100 % CPU since 18:15. Nothing was flooding: the id rate stayed at
3–35k/s, under `fsevents-flood`'s 20k/s hour median. The 11-10 cause (orphaned
create/unlink loops) was absent.

**The onset is one line in fseventsd's own log** (`log show --predicate
'process == "fseventsd"'`, readable without root):

```
2026-11-30 16:06:46 UTC  fseventsd[55179] event table has grown too large. (filled 196608 / mask 0x3ffff)
```

That is the table the 11-10 disassembly found: path-hashed buckets that double
up to a hard cap (`mask*2+2 < 0x80000`, so mask 0x3ffff, 262,144 buckets).
The line fires at 75 % fill (196,608 paths). RSS went 48 → 56 → 106 MB across
that tick and never came back. Before the cap the table empties as fseventsd
works through its events, which is why 19 days of 3–25M ids/h left RSS flat.
After it, the table stops growing and its chains lengthen, so every event costs
more. fseventsd then falls behind and holds what it has not processed. The CPU
pin and the ~1 GB/h growth both follow from that.

**So the trigger is more than ~196k distinct paths reaching fseventsd within
one table window**, not a high event rate. 16:00–17:00 was the day's busiest
hour (load 50–67; 40 builds, 59 test runs, 29 checks and 41 e2e runs started,
against 14–22 builds an hour earlier). No single writer stood out.

## Who creates the unique paths (no root)

An FSEvents tap on `/` (`FSEventStreamCreate`, file events, 10 min at
~20:00–20:10 UTC, load ~10) saw 327k events on **202k unique paths**, i.e.
~1.2M unique paths an hour on a quiet evening. That is already the table's
whole cap every 10 minutes. By source:

| source | unique paths / 10 min | share | what |
|---|---|---|---|
| `/private/tmp/equin-test-tmp/` | 66.3k | 33 % | tests' temp dirs. **One run of `codegen/core/regen-pipeline.test.ts` was ~39k by itself** (a full `git clone --shared` checkout of the repo: 35k under `plugins/`, 2.4k `research/`, 1.2k `config/`); it runs ~23×/day. Then `sg-spawn` (4.5k), `main-slots` (3.6k + 0.8k), `pglite-stored` (2.4k), `install-dry-run` (1.2k) |
| `~/.equin/postgres/data-pg18/base/` | 48.9k | 24 % | throwaway test DBs and worktree forks: each new database is a new `base/<oid>/` with ~1.5–2k relation files, all new paths (5 of the 7 OIDs in a 20 s sample were already dropped when queried) |
| `~/.equin/cache/type-check-*` | 31.2k | 15 % | the pass-set stores (contracts, name records, lint results, walk/run bases). **Half were tmp names**: 15.7k `.<sha12>-<pid>.tmp` against 15.5k entries |
| `/private/tmp` (other) | 15.0k | 7 % | type-check worker batches (3.8k), `sg-spawn` (3.1k + 1.4k), layout harness assets (1.6k), `fsmt` repos (1.9k) |
| main checkout | 10.3k | 5 % | worktree tree-pool claims (`.claude/worktree-trees/.claimed-*`: a recycled tree's `git reset`/`clean`), `.git/objects` |
| `~/.equin/cache/check/flights` | 5.4k | 3 % | 5 paths per check flight key (lock, leader, verdict, two tmp); 100k files in the dir |
| web-artifacts store + leases | 7.1k | 4 % | chunk publishes, one `pins.<n>` per lease batch |

## What changed (commit with this doc)

**The type-check pass-set store writes through one tmp name per writer**
   (`.<pid>-<threadId>.tmp`, reused for every record) instead of one per
   record. A writer's records run one at a time (a sync write and a rename),
   and two writers never share a name. This removes ~15.7k unique paths per
   10 min (~8 % of the machine's) and changes no stored file.

**Input for the root-monitor trigger** (task-1796078316-varndd owns it). A
"fseventsd RSS rose ≥ 16 MB since the previous tick, same pid" rule, replayed
over every tick since 11-09 (49.8k), fired in each stuck episode (11-09,
11-10, 11-30 from 16:0x) and only twice outside them. On 11-30 it would first
have fired at the 16:06:31 tick, during the burst that filled the table. The
`event table has grown too large` log line is an exact onset signal too.

## What is left, and needs a choice

The table window is shared by everything on the machine, so prevention is
"keep the distinct paths per window well under ~196k". The three big sources
are inherent to how they work, not leaks:

- **Throwaway test files** (33 %) and **throwaway databases** (24 %): every run
  creates fresh names by design (mkdtemp, a new database OID). Reusing names
  is not possible for Postgres (a new database or relation is always a new
  file name). The structural lever is to keep this scratch off the logged
  volume: a dedicated APFS volume (same container, no size cost) with
  `.fseventsd/no_log`, holding the test runner's temp root and a Postgres
  tablespace for `createTestDb` databases. That would cover ~57 % of today's
  unique paths. Unverified: that fseventsd skips its event table for a volume
  it does not log (the table feeds the on-disk log; live clients would still
  get events). Testing it means churning the machine's one fseventsd, so it is
  left for a deliberate experiment. Creating a volume is a machine change and
  the user's call.
- **regen-pipeline.test.ts's full checkout** (~39k paths in seconds, ~23×/day)
  is the largest single burst. The test-side churn is task-1796078307-mczsj6
  (the user's direction: a shared read-only fixture checkout).
- **Non-test churn is minor beside it.** Without the tests and test DBs, what
  remains is ~40 % of the unique paths, spread across stores of 3–8 % each.
  This commit removes the largest piece that is pure waste (the pass-set tmp
  names). check/flights (3 %) and the web-artifacts leases (1 %) are keyed by
  content or by build, so cutting them would mean redesigning those stores for
  a few percent.

## Not done here

- Restarting fseventsd (root, the user's call, decision D34). The pinned
  process will not recover by itself: the 11-10 doc saw the memory never
  returned after the writer stopped.
