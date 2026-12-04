# Mail Inbox: a bundle row stands for the whole bundle

Task: task-1796261597-1dy93e ("Fix Done all loading conversations one by one").

## Context

The Inbox (`mail/threads`, while `mail-sorting` is on) is ONE DataView over the
paged live window `mail.threads`, folded **client-side** by Bundle
(`MAIL_INBOX_FOLD`, DataView `fold.by` → `data-view/web/internal/fold-by.ts`
`foldByValue`). A bundle row therefore holds only the members the list has
**loaded**: its count is "n+", and Done all (`threads/web/internal/done-all.ts`
`doneAllTarget`) archives only those ids.

Observed (user, main, 2026-12-03): "Going out 2+" held Nina (locked) and DURE
VIE while ~304 Going-out threads sat in the Inbox back to September. Done all
archived DURE VIE; the read's last page is a live "next 25 after cut" query, so
it refilled by exactly as many rows as left — one — and that row was another
Going-out thread. Each click: one out, one in.

Cause: the bundle's membership is a function of scroll depth. Fix the model,
not the symptom.

## Target UX (agreed)

- A bundle row is the **whole bundle in the Inbox**: its count, unread count and
  first senders, at its newest mail's date among the loose rows. Scrolling
  never changes it.
- Opening it pages its members through **their own read** (newest first, "Show
  more" in the open fold, "Open as a view" kept).
- **Done all** on a bundle = every thread of the bundle in the Inbox, server-side,
  except locked, up to the newest date the row showed (`through`), one toast,
  one Undo. Mark all as read: same scope.
- **Locked threads leave bundles** (own row), like pinned.
- The main list pages only loose rows + one head row per bundle, so a refill can
  never land inside a bundle.
- **A day's Done all never touches mail inside a bundle** — only the
  conversations drawn as their own rows in that day (user's answer).

## Design

### 1. `fold` / `foldHead` derived columns (cache core)

`cache/core/internal/threads.ts`:

- `fold: text | null` — the bundle a thread folds under in the Inbox, null when
  it keeps its own row (needs you, pinned, **locked**, sorting / failed, Direct).
  One server-side definition replaces the client `keep` group, so count, head,
  members read, Done all and the bundle views all read the same rule.
- `foldHead: boolean | null` — true on the one row per `fold` value a window
  answers for it (the bundle's newest Inbox member). Window-relative.
- Carried `foldSummary: { count, complete, unread, senders (≤4), oldestAt } | null`
  — set on head rows only.
- Add both to `MAIL_DERIVED_COLUMNS` / `MAIL_DERIVED_OPS` (`fold` as `bundle`,
  `foldHead` eq/ne).

### 2. Who decides `fold` (cache server + sorting)

- `cache/server/internal/derivers.ts`: new contribution
  `MailRowDerivers.Fold({ id, foldOf(derived), candidates(account, values | "any") })`,
  at most one (a second throws). The engine's `derivedOf` (engine.ts ~1388)
  runs it after composing the derivers — `pinned` / `locked` come from
  `mail/pins`, a different deriver, so no single deriver can compute it.
- `sorting/server/internal/fold.ts` registers it: `MAIL_INBOX_KEEP`
  (`sorting/core`, a live `Filter`: needsYou, pinned, **locked**, sortState in
  sorting/failed, non-folding bundles) → null; sorting off → null; else
  `bundle`.
- Candidates: built-in bundles from `mail_message_sorts` (as `candidatesOf`
  today); label bundles `l:<id>` from summaries carrying the label or a
  sub-label (jsonb `?|`). Extending `candidateClause` / `candidatesOf` to
  `fold` and labels also removes `count`'s throw on label bundles.

### 3. Fold heads and summaries (cache engine)

New `cache/server/internal/folds.ts`, wired from `engine.ts` like `reads.ts`:

- `foldsOf(account, query)` → per value `{ count, unread, senders, head {at,id},
  oldestAt }`, for a **locally maintained** query only (the Inbox). Built like
  `count`: candidates → cached summaries in `CANDIDATE_SCAN_PAGE` chunks →
  `localMatchAt` → `derivedOf`, held threads and `fold == null` skipped.
  `complete = query.exhausted`.
- Kept in memory, invalidated per value: `notifyThreads(ids)` first calls
  `folds.changed(ids)` (records old values / heads, marks them dirty; `ids`
  undefined drops all). The next read recomputes dirty values only.
- `window()`: a residual naming `foldHead` on a non-local query is refused
  `filter-refused` (loud). `pick` sets `foldHead` from the table before
  testing the residual; `rowOf` writes `foldSummary` on heads. Rows read by id
  carry `foldHead: null`, `foldSummary: null`.
- The head is the newest member in the cache, so it sits above every member and
  appears exactly when paging reaches its date — no placement heuristic.
- `touched()` (engine.ts ~3775): for a `foldHead` window, add the old and new
  heads of every value a changed id belonged to, then the existing range test —
  archiving a deep member re-reads its head's page (count changed); a new
  newer member moves the head.
- Perf gate: measure `foldsOf` on a real Inbox; if a build is > ~200 ms, replace
  the summary scan with a SQL aggregate (perfs skill) — no cache over it.

### 4. Done all by filter (cache)

- Refactor `count` (engine.ts ~1195) into `localMatches(where) → {id, at,
  derived}[]`; `count` = its length.
- `cache/core/internal/endpoints.ts`: `POST /api/mail/threads/apply-where`
  `{ where (canonical encoded filter), op, through }` → `MailOpApplied`.
- `engine.applyWhere`: `localMatches(where)` with `at ≤ through`, in one
  `holding`, chunked by 1000 into `applyHeld` (locked excluded by
  `lockedAgainst`, undo groups concatenated → one answer). Route beside
  apply in `cache/server/index.ts`.
- `threads/web/internal/actions.tsx`: `send` chunks ids by 1000 (an Undo of
  300+ must fit `applyMailThreadOp`); new `runWhere(where, op, { through,
  predict })` predicts the head + loaded members gone (`writeRows`) so the row
  leaves at once.

### 5. DataView: headed fold (generic)

`plugins/primitives/plugins/data-view`:

- `FoldByRule.head?: string` — a boolean field true on the one row per value
  the source returns. `head` with `keep` throws. `DataViewFoldByConfig.count?(row)`
  required with `head` (throws when missing). `DataViewFoldGroup.head`.
- `live-source.tsx`: while the fold applies (list view, no search), lower
  `where ∧ (by isEmpty ∨ head = true)`.
- `fold-by.ts`: with `head`, each head row is a fold entry, count from
  `config.count`, members from the members read. **Delete** `ReleasedFolds`,
  `nextReleasedFolds`, `releasedValues`, `above` and their callers in
  `use-data-view-sections.ts` (they exist only because membership was
  client-derived). `fold.by` over a growing read without `head` throws — that
  client fold over a partial read is this bug's cause (complete local reads,
  e.g. exhibits, still fold client-side).
- New `web/internal/fold-members-read.tsx` (the `SectionRead` pattern,
  `useLivePagesPaging`): an open headed fold reads `where ∧ by = value`, newest
  first; `plugins/list/.../fold-row.tsx` ends the open group with a paging row.
- Drop the held-row-keys page holding for headed folds (`data-view-body.tsx`,
  `use-visible-row-keys.ts`): members no longer live in the main read.
- Docs: data-view CLAUDE.md "Fold by a field".

### 6. Mail web

- `threads/core/internal/views.ts`: `MAIL_INBOX_FOLD = { by: "fold", head:
  "foldHead" }`; bundle views filter on `fold = X` (locked), so "Open as a
  view" lists exactly what the row counts.
- `threads/web/internal/sort-fields.tsx`: `fold` presented with the bundle's
  names / glyphs, hidden; `foldHead` hidden.
- `bundle-row.tsx`: `BundleRow` reads `group.head.foldSummary` and its date;
  Done all → `runWhere(Inbox ∧ fold = value, archive, { through: head.date })`,
  tooltip from `foldSummary.count`; Mark all as read on the same filter.
- `done-all.ts`: `drawnThreads` skips fold rows — a day's Done all marks its
  loose rows only (user's rule); `doneAllTarget` keeps only that use.
- `mail-screen.tsx`: `foldBy.count` from `foldSummary` (head without one
  throws).
- Docs: threads, cache, sorting, pins CLAUDE.md.

## Count = what Mail has processed (decided)

`floor_at` is not a constant: it is the Inbox query's coverage watermark, how
far down Mail has read Gmail's Inbox. Scrolling fills it further (a page of
loose rows reads Gmail until 25 pass), and every thread read is sorted. So:

- A bundle's count = its members among the Inbox mail Mail has processed
  (the cache), not the rows the list happens to hold in memory.
- "+" while Gmail's Inbox has more below the watermark (query not
  `exhausted`); no "+" once Mail has read to the end.
- Scrolling down processes older mail → counts grow live (the head re-reads
  through `touched`).
- Done all marks the processed members up to `through`; older members found
  later by scrolling form a bundle row again at their own date.
- No background fill of the whole Inbox.

## Tests

- `cache/server/internal/engine.test.ts`: one head per value across pages, at
  its newest member; `foldSummary` counts cached members below the floor;
  `complete` follows `exhausted`; held not counted; non-local query refuses
  `foldHead`; `touched` reaches the old head on a deep archive and on a newer
  member; `applyWhere` cutoff, locked skipped, > 1000 chunked into one undo,
  label bundles.
- `derivers.test.ts`: double `Fold` throws; `fold` composed after derivers.
- sorting: `candidate-clause.test.ts` (`fold`, labels); `fold.test.ts`
  (locked keeps its own row, Direct null, sorting off null).
- `threads/core/internal/views.test.ts`: rule shape; bundle views on `fold`.
- data-view `fold-by.test.ts`: headed fold; throws (keep+head, no count,
  growing read without head); released-folds tests deleted.
- `done-all.test.ts`: a section's Done all ignores fold rows.

## Verification

1. `./equin build`; `./equin test` on mail cache / sorting / threads / pins and
   data-view.
2. Worktree Mail is read-only on Gmail (auth checkout access): verify reads
   in the worktree (counts, head placement, opening a bundle, scrolling never
   changes a count, a refill never enters a bundle); verify Done all / Undo
   with engine tests and a local-provider fixture, never the user's real Gmail.
3. Lock a bundled thread: it gets its own row and the bundle count drops by 1.
4. `register_before_after` for the bundle row.
