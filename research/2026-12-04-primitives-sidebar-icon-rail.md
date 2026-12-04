# Sidebar: icon rail when narrow, peeks open on hover

> **Outcome (2026-12-04):** this was the first draft. After review, the user asked
> that EVERY custom section have a real collapsed form, enforced structurally, so
> the `"adapts" | "hidden"` field below became a required
> `rail: "self" | "icon" | <Component>` on `AppShellSidebarComponent`. That landed
> in task-1796392698-3jnl95 (primitive + Mail), and the per-app rail forms in
> task-1796392705-bzveyz (Pages), task-1796392708-r0af40 (Agent manager),
> task-1796392712-bgg2rk (Deploy, File explorer) and task-1796392716-9v0go2 (the
> rest). The current rules are in app-shell's CLAUDE.md ("The icon rail").

## Context

When a desktop window is narrower than 768px, the app sidebar disappears and can't
be brought back. The user reported it on Mail. The cause is in ui-kit's
`Sidebar` (`plugins/primitives/plugins/css/plugins/ui-kit/web/components/ui/sidebar.tsx`):

- The desktop branch is `hidden md:block`, so it is gone below 768px **by viewport**.
- The drawer (Sheet) branch only runs when `useIsPhone()` is true. That means a phone
  (under 768px and **no mouse**) or Mobile view. A desktop window made narrow by hand
  is not a phone on purpose (`input-mode.ts`).
- So a narrow desktop gets neither: no sidebar and no drawer. The toggle flips `open`,
  but nothing that is drawn depends on it.

What we want (user):
- **Phone:** unchanged. The top-left toggle opens the drawer.
- **Narrow desktop:** the sidebar shrinks to an icon rail, like the Mail prototype
  `proto-1795656296-rtsmk5` at ≤800px (a 52px rail with icons only, headings turned into
  dividers, Compose as an icon, the account as its avatar). **On hover it expands to full
  width and floats over the content**, without pushing it.

## Design

### 1. ui-kit `Sidebar`: a third desktop form, `rail` (the primitive fix)

- `SidebarProvider` measures **its own box** (`useElementSize` from
  `primitives/dom/element-size`), not the viewport, so a narrow desktop window gets the
  rail too. Below `SIDEBAR_RAIL_BELOW = 800px` (the prototype's breakpoint) the desktop
  form is `rail`.
- The context gains `form: "drawer" | "panel" | "rail"` (`drawer` = phone), plus
  `peek: boolean`. `state`/`open` keep their meaning for `panel`. At wide widths the
  toggle still hides the whole panel (offcanvas), as it does today.
- Drop `hidden md:block` / `md:flex`. The rail never vanishes.
- In `rail` form:
  - The **gap** (`sidebar-gap`) stays `--sidebar-width-icon` wide, so the content is laid
    out against the rail.
  - The **container** is `--sidebar-width-icon` wide while at rest. While peeking it grows
    to `--sidebar-width` (same width transition) with a shadow and a z-index above the
    content. The gap does not change, so the content does not move and the panel floats
    over it.
  - The container carries `data-sidebar-form="rail"` and `data-peek`, so content can style
    itself by CSS alone, with no re-mount on hover.
- **Peek opens on:** the pointer entering (after about 120ms, so passing over doesn't flash
  it), focus inside it (keyboard), or the toggle being pressed (it stays open until a
  click outside or a navigation; `CloseDrawerOnNavigate` is generalised to close it).
  **Peek closes on:** the pointer leaving (after about 250ms) with no focus inside and no
  menu open from inside. It uses React's `onPointerLeave`/`onBlur`, which bubble through
  portals, so a ⋯ menu or label popover opened from the rail doesn't collapse it under
  the cursor.
- A new Tailwind variant `sidebar-rail:` (rail form and not peeking) is defined once next
  to the sidebar, for content to use (`sidebar-rail:hidden`, …).

### 2. app-shell: nav entries adapt by themselves; custom sections must say

- `SidebarItem` nav rows (`SidebarMenuButton`): in the rail, the label, badge text and
  trail are hidden and the icon is centred (the existing
  `group-data-[collapsible=icon]` rules are re-keyed to the rail form). Peeking shows
  them again. No change is needed in any app with plain nav entries (Debug, Settings, …).
- `AppShellSidebarComponent` gets a **required** `rail: "adapts" | "hidden"` (type error
  until each contributor picks one):
  - `"hidden"`: the section is `display:none` in the rail (still mounted, so its state and
    scroll are kept) and appears when the rail peeks. This is for trees and search boxes
    that have no icon form. Every existing component contribution starts here, except Mail.
  - `"adapts"`: the section draws its own rail form with `sidebar-rail:` classes.
- The brand header (`AppShellBrand form="header"`) shows its icon form in the rail.

### 3. Mail: `rail: "adapts"`, following the prototype

In `plugins/apps/plugins/mail/plugins/threads/web/components/mail-sidebar.tsx`
(and `mail/compose`'s `ComposeButton`, `DataViewViewList` rows):
- Compose becomes a square icon button (label `sidebar-rail:hidden`).
- View rows show the icon only. Counts, the dirty dot, ⋯ and "+ New view" are hidden.
- The Labels / Bundles headings become a 1px divider. Labels show their colour dot only,
  with no disclosure. More/Less is hidden.
- The account foot shows its avatar only.
- If `DataViewViewList` / `TagPickerPanel` rows need a hook point, add one there
  (`sidebar-rail:` classes on their label/trailing parts) and don't fork them.

### Not in scope
- Phone drawer: unchanged.
- Rail forms for other apps' custom sections (Pages tree, agent-manager tasks, …): they use
  `"hidden"` and show on peek. Follow-ups can make them adapt.

## Files

- `plugins/primitives/plugins/css/plugins/ui-kit/web/components/ui/sidebar.tsx`: forms,
  measuring, peek, the `sidebar-rail:` variant, no more `md:` hiding
- `plugins/primitives/plugins/app-shell/web/components/app-shell-layout.tsx`,
  `sidebar-nav-item.tsx`: `rail` field, hidden-in-rail wrapper, close peek on navigate
- `plugins/ui/plugins/sidebar-framing/plugins/{flush,floating,inset}`: check the rail
  widths per variant (the icon-width calc already exists for floating/inset)
- Each `component:` sidebar contribution: add `rail: "hidden"`
- Mail: `mail-sidebar.tsx`, compose button, the view list / tag picker row hooks
- Docs: app-shell CLAUDE.md (rail section), threads CLAUDE.md

## Verification

- `./equin build`, then screenshots of `/mail` at 1400px (panel, unchanged), 700px (rail,
  matching the prototype at ≤800px) and 700px hovered (floating panel, content not moved),
  plus `/debug` at 700px (nav rail) and `/pages` at 700px (section hidden in the rail,
  shown on peek).
- Phone emulation: the drawer still opens from the top-left toggle.
- Open a label's ⋯ menu from the peeked rail: the rail stays open.
- Tests: a jsdom test for the form choice (width → rail/panel, phone → drawer) and the
  peek open/close rules; run the app-shell and mail threads suites.
- `register_before_after` for /mail at 700px.
