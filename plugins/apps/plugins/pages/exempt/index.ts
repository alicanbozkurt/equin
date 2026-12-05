import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [
      "plugins/content-search/web/components/pages-search.tsx",
      "plugins/history/web/components/edited-history-action.tsx",
      "plugins/history/web/components/page-version-preview.tsx",
      "plugins/page-author/web/components/page-kind-control.tsx",
      "plugins/page-tags/web/components/header-tags.tsx",
      "plugins/page-tree/web/components/backlinks-section.tsx",
      "plugins/page-tree/web/components/change-cover-popover.tsx",
      "plugins/page-tree/web/components/page-cover.tsx",
      "plugins/page-tree/web/components/page-header.tsx",
      "plugins/page-tree/web/components/pages-sidebar.tsx",
      "plugins/page-tree/web/components/trashed-page.tsx",
      "plugins/page-tree/web/panes.tsx",
      "plugins/shell/web/components/pages-sidebar-row.tsx",
      "plugins/welcome/plugins/quick-create/web/components/quick-create-section.tsx",
      "plugins/welcome/plugins/recent-pages/web/components/recent-pages-section.tsx",
      "plugins/welcome/web/panes.tsx",
    ],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "The tree column is on the pane part. Two pane bodies still pad themselves: the landing pane (a centred column under a max width, 32px around) and the page and block panes (the editor's reading column, which also needs the pane's overlay layer, not available on the part yet). The rest is content inside a pane, a popover or the sidebar (rows, headers, the cover, the trashed-page banner). The rest of the app is linted.",
  },
] satisfies Exemptions;
