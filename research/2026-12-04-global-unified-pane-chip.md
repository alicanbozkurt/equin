# Unified pane chip: behaviour in the primitive, presentation in the referent

## Context

A chip whose pane is open beside the text is now highlighted (`LinkTarget.current`,
set by `usePaneToggle`, drawn by `LinkChip`). The user found a chip that does
not highlight (a `block-…` page chip). An audit of the 31 `LinkChip` call
sites shows two spellings of "open this as a column beside me":

- `usePaneToggle()(paneTarget(pane, params))` — highlight, second click closes,
  ⌘-click opens the pane on its own. Used by the generic id chip, attempt,
  task-link, conv, commit-message provenance chips.
- `openPane.to(pane, params, { mode: "push" })` — none of the three. Used by
  ~14 chips: active-data page-link, commit-link, plugin-link, folder-link,
  task card; transcript file / image chips (`useFileTarget`); tool views
  (page-ref, add-task, skill, before-after pair); sections (skill artifacts,
  prompt-origin); contributions-table plugin chip.

Root cause: `idChip` offers only "the generic chip" or "`component`: write the
whole chip". A family wanting a status dot or its own icon takes the escape
hatch and re-implements opening, the not-loaded state and the tooltip — and
drifts. Outside id chips, nothing makes the toggle the easy spelling.

## Design

### 1. `PaneChip` — the one chip that opens a pane

New plugin `primitives/pane/plugins/pane-chip` (web):

```tsx
<PaneChip target={paneTarget(pane, params)} leading tooltip mono …>{label}</PaneChip>
```

`LinkChip` props minus `activation`, plus `target: PaneTarget` and an optional
`afterOpen?: () => void` (skill-section closes its popover). It runs
`usePaneToggle()(target)` itself — so highlight, close-on-second-click and
the ⌘-click href come with the chip and cannot be skipped. (`link-chip` lives
in `primitives/css`, below `pane`, so the pane-aware chip lives on the pane
side.)

Also `PendingChip` semantics: `PaneChip` with `pending` (no target) renders the
inert, `aria-busy` chip — the one not-loaded look (see 3).

### 2. Migrate every `openPane.to(push)` chip

Pattern, per site: `LinkChip activation={openPane.to(X, p, { mode: "push" })}`
→ `PaneChip target={paneTarget(X, p)}`. Hooks that hand a link to a chip
return a `PaneTarget` instead (`useFolderPeekTarget`, `useBlockTargetLink` →
`useBlockPaneById`). Where a primitive takes a `LinkTarget` from its host
(`file-links`' `FileLink target`, before-after `PairIdChip activation`), the
host builds it with `usePaneToggle()(paneTarget(…))`. Sites using a mode
other than plain push keep theirs (checked per site).

Representative files:
- `plugins/active-data/plugins/{commit-link,plugin-link,folder-link,task}/web/components/*.tsx`
- `plugins/conversations/plugins/conversation-view/plugins/markdown-extensions/web/internal/use-file-target.ts`
- `plugins/conversations/plugins/conversation-view/plugins/jsonl-viewer/plugins/tool-call/plugins/{page-tools,add-task,skill}/web/components/*.tsx`
- `plugins/conversations/plugins/conversation-view/plugins/artifacts/plugins/{skill,page}/web/components/*-section.tsx`
- `plugins/apps/plugins/pages/plugins/prompt-origin/web/components/prompt-origin-section.tsx`
- `plugins/plugin-meta/plugins/contributions-table/web/components/plugin-chip.tsx`
- `plugins/conversations/plugins/before-after/web/components/tool-view.tsx`

Out of scope (not a pane beside the text): app navigation chips (trace,
composition, inline-page-link), plain actions (show-me, window.open, date,
ui-context, attachment).

### 3. Presentation in the referent; delete custom id-chip components

`IdReferentState`'s found arm (`plugins/ids/web/slots.ts`) gains optional
presentation, all `ReactNode`:

```ts
{ status: "found"; title: string; leading?: ReactNode; label?: ReactNode; trailing?: ReactNode }
```

- `title` stays plain text (tooltip `title · id`, pickers).
- `leading` replaces the kind icon (a status dot, a page's own icon).
- `label` replaces the title text in the chip (conv: `ConversationItem` inline).
- `trailing` after the label (attempt's conversation count).

The generic chip (`id-chip/web/components/generic-id-chip.tsx`) draws them on
`PaneChip`. One not-loaded rule for every id chip: while `loading`, the inert
`aria-busy` chip with the kind icon and the id as written (mono) — a loading
state, not text that later turns into a chip; `missing` / `failed` render the
id as written (a chip that opens nothing is worse than the text).

Then `idChip`'s `component` option is deleted, and:
- task-link: `useTaskReferent` returns `leading: <StatusDot tone=…/>`; `TaskLinkChip` deleted.
- attempt: `leading` dot, `trailing` count; `AttemptChip` deleted.
- conv: `label: <ConversationItem layout="inline"/>`; `ConvChip` deleted.
- page-link: `leading: <PageIcon/>`, pane `useBlockPaneById`; `PageLinkChip` deleted.

commit-link / plugin-link / folder-link are code-span claims, not id kinds:
they keep their claim and render `PaneChip` (commit-link inside its
`WithHoverCard`; its pending chip becomes `PaneChip pending`).

Docs: id-chip, ids, link-chip, pane-chip CLAUDE.md / descriptions.

## Verification

- Unit: `PaneChip` (current → `aria-current`, click closes when current,
  pending is inert); generic id chip draws leading/label/trailing and the
  loading chip; existing `use-pane-toggle` / link-chip tests.
- `./equin check` (boundaries, active-data checks), `./equin test` on touched plugins.
- Build, then on this build open a conversation and click: a `block-…` page
  chip, a task / attempt / conv chip, a commit sha, a plugin name, a file
  path — each highlights while its pane is open and closes on second click.
  Screenshot one before/after for the user.
