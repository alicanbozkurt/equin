import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "react-compiler:no-silent-skips",
    paths: ["web/components/hop-probes.tsx"],
    kind: "debt",
    task: "task-1795087496-4w8ni5",
    reason:
      "Left uncompiled by the React Compiler — hop-probes.tsx: HopProbe calls a step's hook carried as a value (EmailFlow.Hop's useHop), the health report's own StatusProbe shape; the same redesign (a contribution handing a component instead of a hook) settles both.",
  },
] satisfies Exemptions;
