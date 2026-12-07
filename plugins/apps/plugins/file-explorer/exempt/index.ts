import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [
      "plugins/browser/web/components/file-browser-header.tsx",
      "plugins/browser/web/components/file-browser.tsx",
      "plugins/browser/web/components/file-tree.tsx",
      "plugins/places/web/components/places-sidebar.tsx",
      "plugins/places/web/components/storage-meter.tsx",
    ],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Content that still states its own insets: the browser's header and listing rows, the tree, the Places sidebar and its storage meter. Every Files pane drawn in a PaneChrome is on the pane part (layout fill, rollout batch 5); the previewed document's reading inset is the renderer's (a sub-theme), not the pane's. The rest of the app is linted.",
  },
  {
    rule: "rail/no-rail-in-feature",
    paths: ["plugins/browser/web/components/file-browser.tsx"],
    kind: "debt",
    task: "task-1796601568-etl7n6",
    reason:
      "Opens a region of its own at a distance that is not its surface's, which its children read (rows that follow, a state on a hand-padded edge, a table that bleeds). No surface part states that distance; a padding class in its place would double a follower placed inside. Goes when the box is a surface (a card, a pane layout) or the parts export a region placement.",
  },
] satisfies Exemptions;
