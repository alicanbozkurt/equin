# Row-exit motion: a row that leaves a list folds out

## Context

Clicking Done on a mail thread (or Delete, or any action that takes a row out of
a DataView) makes the row vanish in one frame; the rows below jump up. The user
asked for an animation, and for it to be generic to every DataView rather than
a mail-only effect.

`row-fold` (`primitives/virtual-rows/plugins/row-fold`) already owns exactly
this motion for disclosures: hidden rows stay drawn (`withFoldingRows`), shrink
out (bottom clip + fade), and the rows below slide (`planRowFold`). It only
fires on a flip of `openKeys`; any other change "lands as is" — so live
removals never animate.

## Design

**A departure is derived, never announced.** No call site says "this row was
removed"; the renderer reads it from the change, as it reads a toggle.

- New core `detectDeparture({ prevItems, nextItems, getKey })` →
  `RowDisclosure | null`: a change is a departure when some rows vanished, the
  surviving rows keep their order, and every inserted row sits after the last
  survivor (a paged window refilling its tail). Anything else (a row moved, a
  live insert above, a sort) is not a departure. The departed rows are the
  disclosure's `hidden`, `revealed` empty.
- New `useRowFold` option **`query?: string`** — the identity of what `items`
  lists (a DataView's filter, sort, search, grouping). While it holds, a
  departure folds out; across a change of it (a filter narrowing the list) the
  change lands as is. Absent: no departures (every other caller unchanged).
  It is state the owner already has, like `openKeys`.
- `foldStep` order: reduced motion → nothing; an `openKeys` flip → the toggle
  path as today; else the awaited-reveal continuation; else, when `query` is
  given and unchanged, `detectDeparture`.
- `VirtualRows` and `DataTable` forward `query`.
- DataView: the list layout passes `query` (a canonical key of
  `state.filter / sort / query / groupBy / filterScope`) to `VirtualRows`, and
  its unwindowed branch (sections ≤ 100 rows — the mail inbox case) goes through
  `useRowFold` too (a small `FoldingRows` in list-view: host props on the
  `Stack`, row props on each row's wrapper). Table layout forwards it to
  `DataTable`.

Not covered now: gallery (grid; the fold plan is one column).

## Files

- `virtual-rows/plugins/row-fold/core/internal/disclosure.ts` (+ test) — `detectDeparture`.
- `virtual-rows/plugins/row-fold/web/internal/use-row-fold.ts` — `query`, `foldStep`.
- `virtual-rows/web/internal/virtual-rows.tsx` — forward `query`.
- `data-table/web/internal/data-table.tsx`, `data-view/plugins/table/...` — forward.
- `data-view/plugins/list/web/components/list-view.tsx` — pass `query`, fold the plain branch.
- `row-fold/CLAUDE.md` — document departures.

## Verification

- Unit: `detectDeparture` cases (single removal, tail refill, insert above → null,
  reorder → null, nothing removed → null).
- jsdom: `use-row-fold.test.tsx` — a removal with a stable `query` keeps the row
  drawn `inert`; with a changed `query` it is gone at once.
- Build, then in the app: archive a mail thread from the list, watch the row fold
  out (screenshot mid-tween / before-after).
