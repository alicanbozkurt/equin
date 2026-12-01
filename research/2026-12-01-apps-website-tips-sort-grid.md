# Website Tips page: search, sort, List / Grid (from proto-1795638872-dneup6)

## Context

The user designed the Tips page in prototype proto-1795638872-dneup6. The
design has a sticky bar with search, a sort menu (Newest / Oldest / A to Z /
Shuffle) and a List / Grid toggle. In the list, each tip has its date in a left
column, on the title's baseline. The grid shows cards with the whole text, and a
card opens its tip in a dialog with round ‹ › buttons beside it. The user asked
to bring it to the real site **pixel perfect**.

Today `/about/tips` (`apps/website/pages/tips`) draws one bordered `Card` per tip in
a 53.75rem column, newest first. The prototype's categories and New badges were
removed on purpose, and real tips have none, so nothing is lost there.

## What changes (all in `plugins/apps/plugins/website/plugins/pages/plugins/tips/web/`)

**Bar** — new `components/tips-bar.tsx` and `tips-bar.css`
- Sticky under the site header: `top: var(--chrome-pane-h)`, in a CSS file,
  since `Sticky`'s offset only takes the spacing ramp.
- Transparent at rest. Once stuck, it takes the page colour with a blur and a
  hairline, using a sentinel `IntersectionObserver` as the prototype does.
- Left: `SearchInput` from `primitives/search`, 320px max, pill-shaped as in
  the mock. It filters on title plus the body's plain text. `/` focuses it,
  with the same `useSurfaceShortcuts` binding as `apps-search.tsx`.
- Right:
  - The sort control uses `DropdownMenu` + `DropdownMenuRadioGroup` from
    `ui-kit`. Its trigger shows an icon, the sort's label and a caret.
  - When Shuffle is picked, a dice `IconButton` (Shuffle again) sits beside
    the trigger.
  - The List / Grid toggle is `SegmentedControl variant="track"` with icon
    options (`view_agenda`, `grid_view`). The index layout is a prototype
    option only and is not ported.
- Below 760px, sort shows its icon only.

**State**
- `view` and `sort` are each a `defineKept({ tier: "view" })`, read with
  `useKept`, as the apps page keeps its query. A visitor's choice of List or
  Grid is then remembered.
- The shuffle order is a per-render-session seed in `useState`. It is a
  reshuffled rank map, so it stays stable across re-renders.
- The search query is a kept text, like `apps-search`.

**Permalink**
- `tipsPane` gets `segment: "tips;tip"`, the keyed param the apps page uses
  (`apps;app`).
- Each tip gets a Copy link action that copies `tipsPane.link({ tip: id })`.
- In List, opening a permalink scrolls the tip into view and flashes its title.
  In Grid, it opens the dialog. If the tip is hidden by the search, the search
  is cleared first.

**List** — `components/tips-list.tsx` and `.css`
- Each item is a grid with a 150px left column and a 32px gap, 40px vertical
  padding, a hairline between items and `align-items: baseline`.
- The date is 14px `muted-foreground` medium, sticky under the bar.
- The title is 24px semibold with −0.025em tracking. Body text is 16.5px.
- Media and actions keep `TipCard`'s content: `FormattedTextView`, the
  `ImageGallery` of images and the looping silent `MediaPlayer`.
- Below 760px there is no left column, and the date sits above the title with
  a 6px gap.
- The column widens from 53.75rem to the site measure (`--website-measure`),
  as in the mock.

**Card actions**
- Copy link (icon `link`, turning into a green "Copied" for 1.6 s).
- Discuss on Discord, which opens `DISCORD_URL` from
  `shell/core/site.ts` in a new tab.
- Both are ghost buttons, 30px high, 13px text.

**Grid** — `components/tips-grid.tsx` and `.css`
- Three columns with an 18px gap: two below 960px, one below 760px.
- Each card is a `<a>` to the tip's permalink: 16px radius, `bg-card`, a
  hairline border, and a hover that lifts it 3px with a glow.
- Thumbnail (16:10, `object-position: top left`):
  - A screenshot or video is drawn from the tip's first media, with the
    prototype's play button and duration badge on a video's poster frame.
  - A text-only tip shows the key caps in its text, as in the mock's
    `tp-keys`, if it has any. Otherwise it shows a 💡 key cap.
- Below the thumbnail: the date, the title (17px) and the **whole** text
  (14px / 1.55), never clamped.

**Dialog** — `components/tip-dialog.tsx`
- Built on ui-kit `Dialog`.
- The card is 860px max wide, scrolls within itself, has a 20px radius and
  draws the whole tip (date, title, text, media, actions).
- 48px round ‹ › buttons (`chevron_left` / `chevron_right`) sit 70px outside
  the card, centred vertically, each with its neighbour's title as tooltip.
  ← / → step between tips in the current sort and search order.
- Below 760px the buttons sit in the screen's bottom corners.
- Closing the dialog drops the `tip` key from the URL.

**Shared**
- `TipCard`, used by the editor preview, becomes the list item's content.
- One `TipContent` (date, title, text, media, actions) serves the list item,
  the dialog and `TipPreview`, so the preview still shows the tip as the site
  draws it.
- The analytics stay as they are:
  - `tip_seen` is measured on the list item and on the grid card.
  - `tip_media_open` is unchanged.
- New events: `tip_sort`, `tip_view` and `tip_link_copy`.

**Tokens**
- Colours come from the website theme tokens (the background, card, border
  and muted tokens, and the primary text colour), never hex.
- Sizes that are only this page's go in the CSS files, using `rem` from the
  mock's px.

## Not in scope

- The prototype's hero copy. The site's own lede stays.
- The Discord band at the end of the page: the page already ends on the shared
  Try it band.
- The index layout.

## Verification

- `./equin build`.
- Compare the page with the prototype at 1400 / 960 / 390 using
  `prototypes/compare/e2e/compare-diff.ts`:
  - List, with the date and title on the same baseline.
  - Grid, with the full text.
  - The open dialog with its arrows.
  - The open sort menu.
  - The phone bar.
- With browser MCP:
  - Each sort, and Shuffle again.
  - ← / → in the dialog.
  - Copy link, then reload: the permalink scrolls to the tip or opens it.
  - `/` focuses the search.
  - The view survives a reload.
- `./equin test plugins/apps/plugins/website/plugins/pages/plugins/tips`,
  extending `pane-route.test.ts` for the `tip` key.
- `register_before_after` for the user.
