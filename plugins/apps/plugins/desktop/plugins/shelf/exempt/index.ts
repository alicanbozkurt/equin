import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/components/shelf.tsx"],
    kind: "sanctioned",
    reason:
      "The dock's and the peek panel's hairline edges: both float over the wallpaper, where nothing clips them.",
  },
  {
    rule: "ui-kit/no-outside-ring",
    paths: [
      "web/components/pager.tsx",
      "web/components/desktop-preview.tsx",
      "web/components/peek-thumbs.tsx",
    ],
    kind: "sanctioned",
    reason:
      "The pager's active mini-desktop ring, the desktop preview's edge and the focused peek thumbnail's ring: the pager row, the preview popover and the peek strip have room around each box and none scrolls or clips (measured in the app). A window rect's 0.5px separator inside a mini-desktop is cut only where the window meets the desktop's edge, where there is no neighbour to separate it from.",
  },
] satisfies Exemptions;
