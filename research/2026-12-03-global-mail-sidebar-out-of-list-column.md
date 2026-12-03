# Mail's sidebar out of the list column; Miller's overlay removed

Task: task-1796259472-3xfcic (follow-up the user asked for on task-1796252086-e14oy0).

## Context

Mail's sidebar (views, bundles, labels, + New view, Compose, account) is the
threads `DataViewSwitcher`'s `aside`
(`apps/mail/threads/web/components/mail-screen.tsx`, `mail-sidebar.tsx`). So it
sits **inside the index pane**, which is Miller's first column, and not in the
app shell's sidebar beside the columns, where every other app has its sidebar
(agent manager, pages: `<AppShellLayout sidebarSlot=…><MillerColumns/></AppShellLayout>`).

It is there only because of a primitive limit: `DataViewViewList` and the view
model (`viewModel`, `activeViewId`) are read through `useDataViewControls()`,
which is provided only around a DataView's toolbar and `aside`.

The cost: at ~880px, Miller's pair rule would leave the list ~225px. To avoid
that, Mail's thread pane sets `chrome.overlayBelow: 1080`, and below 1080px the
reader lies over the list (Miller's `OverlaidPane`). Mail is the only user of
`overlayBelow`. The user's ask is that Mail follow the same column rules as
every app, with the overlay removed.

## Findings that shape the design

- **The view model needs no rows.** `useDataViewModel(storageKey, entries,
  defaultView, pinned?, edits?)` (`data-view/web/internal/use-data-view-model.ts:361`)
  needs only the storage key, the sources' static entries, the default view,
  the view edits (drafts and locked views) and the pane URL param. Rename,
  reorder, drafts, dirty, duplicate and `setActiveView` all come from it.
- **It can't simply be called twice.** Two instances with one storageKey
  would diverge: each keeps its own optimistic config copy, its own
  `renamingId` and its own switch-discards-draft toast. So the model must be
  built **once** and shared.
- **The sidebar can see the route.** The app-shell sidebar renders inside
  `PaneSurfaceProvider` (`PaneStoreContext`, `PaneMatchContext`), as the Pages
  sidebar's `useOpenPane` / `useRouteEntry` show. It is outside every
  `PaneInstanceContext`, though, so `usePaneViewParam` returns `null` there.
  The index pane's instance is stable (`indexInstanceIdFor`), and
  `usePaneViews` already accepts it (`pane.ts:3436`).
- **`DataViewViewList` counts rows even when it doesn't need to.** It calls
  `useViewRowCounts()` (rows and fields) unconditionally, even when the caller
  passes `countFor`, as Mail does.
- **Shell sidebar behaviour:**
  - It is `--sidebar-panel-width` wide (16rem default, a `sidebar-metrics`
    theme token).
  - It collapses off-canvas with a toggle, and Cmd+B toggles it.
  - On a phone it is a drawer.
  - Its header is the shared brand.
  - The toggle goes in `SurfaceChromeContext.leadingControl`.
  - It has no icon rail, so Mail's own 52px rail below 800px goes away.
- **`overlayBelow` is used only by Mail.** Its pieces:
  - `pane.ts` (`overlayBelow` and its normalized field)
  - `miller-columns.tsx` (`overlaidLeaf`)
  - `overlaid-pane.tsx`
  - `column.tsx`'s `overlay` prop
  - the `anchor-pane-overlay-start` utility (`ui-kit/theme/app.css:1965` and its generated registry); its only user is Mail's sidebar
  - the Miller CLAUDE.md "Overlay" section

  `ancestorsHidden` stays: Full-pane sets it too, and that is the ←/× rule.

## Design

### 1. DataView: build a surface's views once and share them (`primitives/data-view`)

New `DataViewViews` provider (web barrel):

```tsx
<DataViewViews
  storageKey={THREADS_VIEW}
  sources={MailSources}          // same props the switcher takes for its model
  defaultSource={MAIL_THREADS_SOURCE}
  defaultView={MAIL_INBOX_VIEW.id}
  viewEdits={{ mode: "draft", locked }}
  pane={mailThreadsPane}         // whose URL holds `;view.<storageKey>` (below)
>
  …the shell sidebar and the Miller columns…
</DataViewViews>
```

- The provider runs `useDataViewModel` **once**. It uses the switcher's entry
  building, moved into a shared hook `useSwitcherEntries(sources,
  defaultSource)` so both build the same entries.
- **`useDataViewViews(storageKey)`** returns `{ viewModel, activeViewId }`.
  Inside a DataView it is the DataView's own model; under a provider, the
  provided one.
- A `DataView` / `DataViewSwitcher` whose `storageKey` a provider above it
  holds **uses the provided model** instead of building its own. It throws if
  it also passes `defaultView` or `viewEdits`, since one owner declares them.
  There are then no two copies, and nothing can be stated twice.
- **`DataViewViewList` reads `useDataViewViews`** rather than the controls
  context, so it works anywhere the views are known:
  - Row counts move into a child that only renders when `countFor` is absent
    and that needs the controls context.
  - Outside a DataView, `countFor` is required. That is a type split: the
    list takes either `countFor` or nothing inside a DataView.
- **`DataViewViewChip` / `DataViewViewStrip`** are unchanged (inside a DataView).
- **CLAUDE.md**: the "One merged context" and aside sections gain "Views
  outside the DataView".

### 2. Pane: bind a surface view to the index pane from outside it (`primitives/pane`)

`usePaneViewParam` binds to the enclosing pane instance. The provider sits
above the panes, so it needs to name the index pane it binds to. I'll add
`indexPane.useViewParam(surface)` on `PaneObject`, typed for `appIndex` panes
only, as `useToggle` is refused for them (`IndexPaneHasNoColumn`). It is the
same binding as `usePaneViewParam`, at the index pane's stable instance id.
`useDataViewModel` takes the binding as an argument:
- a DataView passes `usePaneViewParam(storageKey)`, as today;
- the provider passes `pane.useViewParam(storageKey)`.

No context faking (no `PaneInstanceContext.Provider` outside a pane).

### 3. Mail: the sidebar becomes the shell's sidebar (`apps/mail`)

- **`shell` (`MailLayout`)**:
  - `<AppShellLayout sidebarSlot={Mail.Sidebar}>`, a new render slot that
    `mail/threads` contributes to, as Pages' `Pages.Sidebar` is.
  - The `DataViewViews` provider wraps the shell. The provider lives in
    `mail/threads`, which owns the views: `threads` contributes a
    `Mail.Frame`-style wrapper, or `MailLayout` imports `MailViewsScope` from
    the threads web barrel. **I'll pick whichever the boundary rules allow
    without a cycle.**
  - The `@container/mail` wrapper and its 800px rail query go.
- **`threads`**:
  - A `useMailViews()` hook computes the locked views (built-ins, sorting
    bundles, labels), moved out of `MailScreen`, and the provider uses it.
  - The "wait for labels / sorting before resolving a label view named by the
    URL" gate moves with it. The provider renders its children's views as
    loading until then, so the URL is never rewritten to Inbox.
  - `MailSidebar` reads `useDataViewViews(THREADS_VIEW)`. It drops its own
    brand (the shell's header draws it), `OVERLAY_START`, `SIDEBAR_WIDTH` and
    the `rail:` variants. It keeps:
    - the active view's name and dirty dot,
    - Compose,
    - the views,
    - More,
    - Bundles,
    - Labels,
    - the account foot.
  - `MailScreen` drops `aside`. Its DataViewSwitcher uses the provided model.
- **Width**: Mail's theme sets `sidebarPanelWidth: 13.5rem` (216px, the
  prototype's), a theme token, no new API.
- **The sidebar toggle**: Mail's index pane has no pane header (its toolbar is
  the DataView's). The toolbar draws `SurfaceChromeContext.leadingControl` at
  its start, as Sonata's player header does.
- **`panes.tsx`**: `chrome: { promote: false }`, without `overlayBelow`.

### 4. Delete Miller's overlay (`layouts/miller`, `primitives/pane`, ui-kit)

- Remove:
  - `chrome.overlayBelow` and its normalized field;
  - `overlaidLeaf` and its use;
  - `overlaid-pane.tsx`;
  - `column.tsx`'s `overlay` prop;
  - the `anchor-pane-overlay-start` utility and its generated entry;
  - the Miller CLAUDE.md "Overlay" section;
  - the overlay tests in Miller's suites;
  - the overlay wording in the comments of `thread-reader.tsx`, `panes.tsx` and `mail/threads` CLAUDE.md.
- The ←/× rule is unaffected. The reader keeps `PaneLeadControls` /
  `PaneEndControls`:
  - shown beside the list, it gets ×;
  - shown alone (one column, phone), it gets ←, from Full-pane's or Miller's own rule.
  - **To verify**: that Miller's single-column state actually leads with ←.

## What changes for the user

- **1500px**: the sidebar 216px, the list, the reader. As today, minus the brand moving into the shell header.
- **~900px**: the sidebar, then the list and reader as a pair (~340px each), down to a 600px row (about an 816px window).
- **Narrower**: one column, as in every app; the reader gets ← back to the list.
- **Sidebar**: the shell's toggle (and Cmd+B) hides it, like every app's. The 52px icon rail below 800px is gone.
- **Phone**: the sidebar is the shell's drawer.

## Verification

- **Tests**: `./equin test` on the data-view suites (a new test where a
  provider's model is shared by `DataViewViewList` outside and the switcher
  inside: one config write and one toast on a switch), the pane suites
  (`useViewParam` on an index pane), the miller suites, and the mail
  threads / reader suites.
- **Build**, then on this build's Mail:
  - Screenshots at 1500 / 900 / 700px and on a phone.
  - Check that switching views from the sidebar updates the URL
    (`;view.mail.threads=…`) and the list.
  - Check that + New view, rename, drag reorder and label click work.
  - Check that a reload on a label view stays on it.
  - Check that ← and × appear as above.
- **Before/after**: `register_before_after`.
- **Checks**: `./equin check` (boundary rules), then an Opus review of the diff.

## Open questions for the user

1. Mail loses its 52px icon rail below 800px, in favour of the shell's
   collapsible sidebar like every app. Is that OK?
2. The sidebar's top line: the shell's header is the brand. Should Mail's
   active-view name and dirty dot stay as the sidebar's first row, under it?
