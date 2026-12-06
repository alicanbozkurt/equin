import { z } from "zod";

/**
 * The gateway's hold protocol for a tab that already runs the app
 * (`gateway/held_page.go`, "Open tabs"). Go cannot import these: the
 * `backend-held:gateway-in-sync` check pins each to its Go twin.
 */

/**
 * The gateway's public hold routes' prefix (`gateway/held_page.go`), reserved
 * on every app host and answered by the gateway itself. Never a page's URL
 * told apart by a header — a CDN in front keys its cache by URL, so it would
 * answer such a request with the cached shell. Every answer is `no-store`,
 * and a deployed site's edge never makes the prefix cacheable (deploy's
 * `EDGE_LIVE_PATHS` names it). Not `/gateway/` (owner-only, refused at a
 * site's edge) nor `/api/` (a backend's routes).
 */
export const HOLD_ROUTE_PREFIX = "/_gateway/hold/";

/** The hold watch's own path. */
export const HOLD_WATCH_PATH = `${HOLD_ROUTE_PREFIX}watch`;

/** The watch's query parameter: the state the tab believes. */
export const HOLD_WATCH_BELIEF_PARAM = "believe";

/**
 * Echoed (value "1") on every hold-watch answer: what tells the tab this
 * gateway speaks the watch.
 */
export const HOLD_WATCH_HEADER = "X-Equin-Hold-Watch";

/** What a tab believes about its backend's hold. */
export type HoldBelief = "free" | "held";

/** The URL (path and query, on the page's own host) of one hold watch. */
export function holdWatchUrl(belief: HoldBelief): string {
  return `${HOLD_WATCH_PATH}?${HOLD_WATCH_BELIEF_PARAM}=${belief}`;
}

/** Marks an /api or /ws answer as the hold's (503, value "1"). */
export const HELD_HEADER = "X-Equin-Held";

/**
 * The held page on its own path (the gateway's, never edge-cached): where a
 * page whose boot meets a held backend sends the tab. Behind an edge that
 * keeps the app's shell, a page load during a hold gets that shell, not the
 * held page; its boot's first request then answers 503 marked held.
 */
export const HELD_PAGE_PATH = `${HOLD_ROUTE_PREFIX}page`;

/** The held page's query parameter: the address the tab was loading. */
export const HELD_PAGE_RETURN_PARAM = "return";

/**
 * The held page's URL for a tab loading `returnTo` (a path of this host:
 * pathname, search and hash). The page shows `returnTo` in the bar again and
 * reloads into it once the hold ends.
 */
export function heldPageUrl(returnTo: string): string {
  return `${HELD_PAGE_PATH}?${HELD_PAGE_RETURN_PARAM}=${encodeURIComponent(returnTo)}`;
}

/** Whether an /api or /ws answer is the hold's (503 marked `HELD_HEADER`). */
export function isHeldAnswer(res: Response): boolean {
  return res.status === 503 && res.headers.get(HELD_HEADER) === "1";
}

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
 *   `HOLD_WATCH_HEADER`: an older gateway answers the path with the app's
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
