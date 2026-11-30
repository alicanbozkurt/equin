import type { FieldOptionMeta } from "@plugins/fields/core";
import type { StatusTone } from "@plugins/primitives/plugins/css/plugins/badge/core";
import type { BuildStatus } from "./build-status";

/**
 * How each build status reads — its label and its status tone — as data, so a
 * field declared in core (the build arm of the runs union) and the web chips
 * and dots (`BUILD_STATUS_META`) share one spelling of it. The `variant` IS
 * the tone (a `StatusTone` is a badge variant), so the web reads it as the
 * dot's tone too, and nothing repeats it.
 *
 * Colour carries the one distinction that matters: `failed` is the failed tone
 * because it is the only status a human must act on. `superseded`,
 * `interrupted` and `killed` are faint — none of them is a code defect (the
 * run stopped being the answer, like run-outcome's `canceled`), so none of
 * them should draw the eye the way a real failure must. `out-of-memory` is
 * neither: not a code defect, but the user must see that nothing deployed and
 * why, so attention.
 *
 * Declaration order is the order a filter dropdown offers.
 */
export const BUILD_STATUS_OPTIONS_META = {
  running: { label: "Running", variant: "live" },
  success: { label: "Success", variant: "success" },
  failed: { label: "Failed", variant: "failed" },
  superseded: { label: "Superseded", variant: "faint" },
  interrupted: { label: "Interrupted", variant: "faint" },
  killed: { label: "Killed externally", variant: "faint" },
  "out-of-memory": { label: "Out of memory", variant: "attention" },
} as const satisfies Record<
  BuildStatus,
  FieldOptionMeta & { variant: StatusTone }
>;
