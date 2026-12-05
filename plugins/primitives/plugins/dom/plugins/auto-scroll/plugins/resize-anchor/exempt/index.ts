import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "scroll-safety/no-adhoc-scroll-write",
    paths: ["web"],
    kind: "sanctioned",
    reason:
      "A scroll role of the auto-scroll primitive (the sanctioned home for raw scroll writes), kept in a child plugin because auto-scroll imports ui-kit and ui-kit's sidebar is its consumer.",
  },
] satisfies Exemptions;
