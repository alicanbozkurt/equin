import { z } from "zod";

/**
 * The gateway's hold protocol for a tab that already runs the app
 * (`gateway/held_page.go`, "Open tabs"). Go cannot import these: the
 * `backend-held:gateway-in-sync` check pins each to its Go twin.
 */

/** A hold watch's request header; its value is the state the tab believes. */
export const HOLD_WATCH_HEADER = "X-Equin-Hold-Watch";

/** What a tab believes about its backend's hold. */
export type HoldBelief = "free" | "held";

/** Marks an /api or /ws answer as the hold's (503, value "1"). */
export const HELD_HEADER = "X-Equin-Held";

/** A hold watch's 200 body. */
export const HoldWatchAnswerSchema = z.strictObject({
  held: z.boolean(),
  reason: z.string().optional(),
});

/** Where the tab's backend stands, as far as a hold watch said. */
export type BackendHold = { held: false } | { held: true; reason: string };

/**
 * One hold watch's answer, read:
 *
 * - `changed` — the hold differs from what the tab believed (200);
 * - `unchanged` — the gateway's wait ran out with nothing to say (204): ask again;
 * - `unsupported` — the gateway predates the watch (its answer does not echo
 *   `HOLD_WATCH_HEADER`: an older gateway answers the request with the app's
 *   shell, or the held page). Nothing will ever answer it, so the tab stops
 *   asking — the open tab shows no hold until the gateway is updated, as before.
 *
 * Anything else (a 400 for a bad belief, a 5xx) is a bug, thrown.
 */
export type HoldWatchResult =
  | { kind: "changed"; hold: BackendHold }
  | { kind: "unchanged" }
  | { kind: "unsupported" };

export async function readHoldWatch(res: Response): Promise<HoldWatchResult> {
  if (res.headers.get(HOLD_WATCH_HEADER) === null)
    return { kind: "unsupported" };
  if (res.status === 204) return { kind: "unchanged" };
  if (res.status !== 200)
    throw new Error(
      `hold watch: the gateway answered HTTP ${res.status}: ${await res.text()}`,
    );
  const body = HoldWatchAnswerSchema.parse(await res.json());
  if (!body.held) return { kind: "changed", hold: { held: false } };
  if (body.reason === undefined)
    throw new Error("hold watch: the gateway answered held with no reason");
  return { kind: "changed", hold: { held: true, reason: body.reason } };
}

/** The belief a watch sends for a hold the tab holds. */
export function beliefOf(hold: BackendHold): HoldBelief {
  return hold.held ? "held" : "free";
}
