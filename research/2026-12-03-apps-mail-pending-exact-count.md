# Mail: an exact Pending count

## Context

The sidebar's count beside Pending read a live window of at most 99 Inbox
threads and showed `rows.length`, so it said "99" while 234 threads were
still sorting (main, 2026-12-03 00:01 UTC). The user asked for the exact
count instead of a "99+".

`mail.threads` cannot simply declare `count: true`: a DataView over it would
then ask every Mail view for a count, and a provider-evaluated view has only
the provider's estimates.

## Design

- **The cache counts a residual view exactly** — `mailCache.count(where)`
  (`cache/server/internal/engine.ts`): for a filter whose provider part is
  locally maintained (`mailboxes` / `unread` / `starred` only — the Inbox)
  and whose residual a deriver names candidates for (sorting: `sortState`,
  `bundle`, `needsYou`). It reads only the candidates' cached summaries,
  keeps those whose summary matches the provider part (`localMatchAt`, the
  same per-message test the locally maintained queries are re-checked with),
  derives them (`derivedOf`) and counts those passing the residual and not
  held. No provider call, no query row, no coverage needed: a cached
  candidate below the Inbox's floor counts too (the list reaches it by
  filling). Anything else throws — there is no exact local count of it.
  No account held → `{ kind: "none" }`.
- `candidateBelowFloor`'s candidate intersection moves into one helper
  (`candidateIds`) shared with `count`.
- **`mail-sorting.pending-count`** (sorting core: `mailPendingCount`, and
  `MAIL_PENDING_WHERE` — the Inbox ∧ sortState in sorting/failed, moved from
  threads web): served external in sorting server, loader
  `mailCache.count(MAIL_PENDING_WHERE)`, reads `mailCacheReads`, re-read on
  every thread change the cache announces (`onMailThreadsChanged` — a sort's
  answer goes through `derivedChanged`, so it is announced too), throttled.
- **Threads web** `usePendingCount` reads it (`useLive(mailPendingCount)`);
  the 99 cap goes.

Cost per recompute: one select of the candidates' summaries (234 today), the
sorting deriver's reads for them; only while the sidebar is subscribed.

## Verification

- engine test: count of a residual over the fake provider — a candidate in
  the Inbox counted, an archived one not, a held one not, a non-local base
  throws.
- `./equin build`; query main-like data on this worktree: the count equals
  `select count(distinct thread_id)` of Inbox threads sorting/failed.
