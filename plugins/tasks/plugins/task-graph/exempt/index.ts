import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "endpoints/no-void-fetch-endpoint",
    paths: ["web/components/task-graph.tsx"],
    kind: "sanctioned",
    reason:
      "Whole-file genuine fire-and-forget: every fetchEndpoint here is a write whose failure is silent + self-correcting (drag/click again) AND whose state refreshes via a live-state push, not the response. This is the sanctioned `void fetchEndpoint()` use named in the endpoints CLAUDE.md. Files with a MIX of fire-and-forget and user-triggered calls are NOT listed here — they carry per-line inline disables instead.  DnD edge connect; tasksResource push re-renders the graph.",
  },
  {
    rule: "react-compiler:no-silent-skips",
    paths: ["web/components/edge-actions.tsx"],
    kind: "debt",
    task: "task-1795087496-4w8ni5",
    reason:
      "Left uncompiled by the React Compiler — EdgeActions (unsupported syntax: Handle TryStatement without a catch clause).",
  },
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/components/task-graph.tsx"],
    kind: "sanctioned",
    reason:
      "The selected node's ring on the graph canvas: the pan/zoom canvas fits the graph with room around each node; a node is only cut at the viewport's edge when the user pans it there, and then its ring and its box are cut together.",
  },
] satisfies Exemptions;
