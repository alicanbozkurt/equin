import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "mutation-observer-safety/no-raw-mutation-observer",
    paths: ["web/internal/size-motion.ts"],
    kind: "sanctioned",
    reason:
      "The size tween must start BEFORE the frame's layout: the content change is seen in the observer's microtask, the new box measured and the tween started from the old one, so the frame lays the element out at the size its ResizeObserver last reported and no notification is raised. Run after layout (watchMutations), the element is already laid out at its new size — its size report records that as the resting box, so no tween starts — and a tween started there would resize the element its own ResizeObserver was just handed ('ResizeObserver loop completed with undelivered notifications'). The callback watches only the surface's own subtree and reads its one box.",
  },
] satisfies Exemptions;
