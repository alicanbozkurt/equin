import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [
      "plugins/canvas/web/components/canvas-frame-view.tsx",
      "plugins/canvas/web/components/frame-box.tsx",
      "plugins/canvas/web/components/options-pill.tsx",
      "plugins/canvas/web/components/prototype-detail.tsx",
      "plugins/canvas/web/components/size-chip.tsx",
      "plugins/canvas/web/components/version-list.tsx",
      "plugins/present/web/components/present-page.tsx",
      "plugins/present/web/components/present-stage.tsx",
    ],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      'Files that still state their own insets. The gallery and its column pane are on the pane part (layout="fill", the theme\'s content inset); the canvas pane keeps a card header (header="card", no `layout`), and the present page draws no PaneChrome. These files are the canvas pane\'s missing state, the present stage, and content floating over the canvas (frame boxes, the options pill, the size chip, the version list). The rest of the app is linted.',
  },
] satisfies Exemptions;
