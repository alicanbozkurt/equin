# A section that leaves a DataView folds out

## Context

Mail's day-section "Done all" drew no motion: the section vanished in one
frame. A single Done does fold out — `row-fold`'s departure path
(`detectDeparture`, keyed on the view's rows query) holds a leaving row and
folds it while the rows below slide. But a Done all empties the whole
section: the section leaves `sections`, its `PlainRows` / `VirtualRows`
host unmounts with it, and there is nothing left to animate.

## Design

The section list is itself a flat list of the same shape: run the SAME
primitive over it. `GroupedSections` calls `useRowFold` over every section
(pre-order, before `visibleSections`, so collapsing a parent is no
departure) with a new optional `query` prop:

- a section that leaves while `query` holds is held (the old section object,
  its old entries — so its own rows do not fold a second time inside it),
  `inert`, and folds out; the sections below and what follows the stack
  slide up on the same clock (`FoldPlan.follow`);
- a section's two boxes — its sticky header and its body box (the sortable
  wrapper when it drags, else the collapsible content) — both carry
  `rowProps(key)`: one run, folding as one block. Nested hosts (each
  section's rows) are skipped by `planRowFold`'s `closest` test;
- the held section stays in `StickyStack`'s keys and in the `first` test
  through the drawn list.

Opt-in by `query`: the list passes `foldQuery` (the rows query it already
hands its rows), not while a cross-section drag preview reshapes the
sections. Gallery / icons pass none, unchanged.

## Files

- `plugins/primitives/plugins/data-view/web/internal/grouped-sections.tsx`
- `plugins/primitives/plugins/data-view/plugins/list/web/components/list-view.tsx`
- tests: `web/__tests__/grouped-sections.test.tsx` (a section leaving under
  the same query is still drawn, inert; under a new query it is gone)
- docs: data-view CLAUDE.md (grouped sections), row-fold CLAUDE.md
  (departures: sections too)

## Verification

`./equin test` on the data-view and row-fold suites; build; Mail has no
Gmail in a worktree, so check on a grouped list on this build (Agent tasks
grouped, a section emptied) with the row-fold e2e probe or a screenshot
mid-fold.
