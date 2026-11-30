import type { BadgeVariant } from "@plugins/primitives/plugins/css/plugins/badge/web";

// Trigger-kind → badge color for the list's Trigger column. An OPEN vocabulary
// (any plugin may mint a trigger kind), so this is a best-effort tint with a
// muted fallback — it never gates which kinds render, only how they look. A
// kind is not a status, so the hues are categorical.
const KIND_VARIANT: Record<string, BadgeVariant> = {
  stall: "categorical-5",
  "op-time": "categorical-5",
  loader: "categorical-10",
  http: "categorical-6",
  db: "categorical-10",
  push: "categorical-6",
  flush: "categorical-6",
  sub: "categorical-6",
  job: "muted",
  boot: "categorical-10",
  element: "categorical-7",
  "page-load": "categorical-7",
  update: "categorical-7",
  confirm: "categorical-7",
};

export function triggerVariant(kind: string): BadgeVariant {
  return KIND_VARIANT[kind] ?? "muted";
}
