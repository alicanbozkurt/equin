import { readFileSync } from "@plugins/packages/plugins/timed-fs/core";
import { join } from "node:path";
import { getWorktreeRoot } from "@plugins/infra/plugins/spawn/core";
import { APP_STYLESHEET_PATH } from "@plugins/primitives/plugins/css/plugins/ui-kit/core";
import type {
  Check,
  CheckResult,
} from "@plugins/framework/plugins/tooling/core";
import { padderCount, paddersWithoutReset } from "./padders";

/**
 * `surface-parts:padders-reset` — every `@utility` of the app stylesheet that
 * pads on the inline axis also resets the surface parts' step-out distances.
 *
 * A part on `fill` or `edge` steps out of its region by the distance the
 * region declared. A box that pads without being a region must zero that
 * distance for what is inside it, or a part below it overhangs the box (the
 * rail's second trap). The padding utilities carry the reset themselves, so a
 * padder that forgets has no spelling among them — as long as a utility added
 * later carries it too, which is what this check holds.
 *
 * No flaw: CSS has no way to make one `@utility` include another's
 * declarations by construction, so the invariant spans declarations and is
 * checked rather than designed away.
 */
const check: Check = {
  id: "surface-parts:padders-reset",
  description:
    "every inline-padding @utility in app.css resets the surface parts' step-out distances (--part-out-fill, --part-out-edge)",
  async run(): Promise<CheckResult> {
    const root = await getWorktreeRoot();
    const css = readFileSync(join(root, APP_STYLESHEET_PATH), "utf8");
    if (padderCount(css) === 0) {
      return {
        ok: false,
        message: `${APP_STYLESHEET_PATH}: found no @utility that pads on the inline axis — the scan no longer matches the stylesheet.`,
        hint: "Update padders.ts in this check to the stylesheet's current shape.",
      };
    }
    const missing = paddersWithoutReset(css);
    if (missing.length === 0) return { ok: true };
    return {
      ok: false,
      message: `these @utility blocks pad on the inline axis without resetting the surface parts' step-out distances: ${missing.join(", ")}`,
      hint: `Add \`--part-out-fill: 0px; --part-out-edge: 0px;\` to each in ${APP_STYLESHEET_PATH} (see "PART RESET" there). A padder that does not reset lets a Row, Rule or Full below it overhang it.`,
    };
  },
};

export default check;
