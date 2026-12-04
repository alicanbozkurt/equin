import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "react-compiler:no-silent-skips",
    paths: [
      "web/components/floating-foreground.tsx",
      "web/components/floating-tabs-bridge.tsx",
      "web/components/window-snapshot.tsx",
      "web/floating-placement.tsx",
    ],
    kind: "debt",
    task: "task-1795087496-4w8ni5",
    reason:
      "Left uncompiled by the React Compiler — floating-foreground.tsx: FloatingForeground (an eslint-disable of a react-hooks rule in it makes the compiler skip it); floating-tabs-bridge.tsx: FloatingTabsBridge (an eslint-disable of a react-hooks rule in it makes the compiler skip it); window-snapshot.tsx: WindowSnapshot (an eslint-disable of a react-hooks rule in it makes the compiler skip it); floating-placement.tsx: FloatingChrome (calls a hook carried as a value).",
  },
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/components/tab-drag-overlay.tsx"],
    kind: "sanctioned",
    reason:
      "The dragged tab's ghost: a fixed box floating over the page under the pointer, its hairline edge beside its drop shadow; nothing clips it.",
  },
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/hooks/use-window-motion.ts"],
    kind: "sanctioned",
    reason:
      "A floating window's 0.5px contrast edge beside its drop shadow, against the wallpaper; a maximised window filling the screen has no neighbour to separate from, and its peek accent is WindowEdge, drawn inside the window (task-1796415288-bnt37m).",
  },
] satisfies Exemptions;
