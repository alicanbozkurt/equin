import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [
      "plugins/sources/plugins/source-detail/plugins/runs/plugins/caveats/web/components/caveats-section.tsx",
      "plugins/sources/plugins/source-detail/plugins/runs/plugins/model-call/web/components/model-call-section.tsx",
    ],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Content inside two section cards of the run pane that still states its own inset (an <Inset> inside a sunken box: a caveat's text, a model call's detail). Every Events pane is on the pane part; the rest of the app is linted.",
  },
] satisfies Exemptions;
