import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "gateway-port:no-port-literal",
    paths: ["rust/src/gateway.rs"],
    kind: "sanctioned",
    reason:
      "LEGACY_PORT: the port of an install that has not moved off 9000 yet (no port file), the helper's one spelling of it — Rust cannot import the TypeScript owner.",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: ["."],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Not migrated to surface parts yet: 1 file states its own insets (padding or margin classes, rail-*, <Inset>). The entry goes when this app is built from parts.",
  },
  {
    rule: "rail/no-rail-in-feature",
    paths: ["plugins/app-grid/web/components/app-grid.tsx"],
    kind: "debt",
    task: "task-1796601557-bo8xit",
    reason:
      "Its host (a popover, a dialog or a companion panel) is not a `Part.Panel` yet, so a strip or a list inside it still reaches or follows the host's rail by hand. Goes when the host stands on the panel part.",
  },
] satisfies Exemptions;
