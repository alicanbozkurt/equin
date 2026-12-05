import { z } from "zod";

// Forced reads: the one sanctioned way an automation script puts a live read
// into its loading or failed state, so a capture can draw a screen's states on
// demand (no deploy shows them on demand). The page half is
// `NotificationsClient.forceRead` / the armed list it reads; the script half is
// this plugin's `e2e/` barrel (`forceLiveRead`, `armLiveRead`). Both halves
// name the window globals and the spec shape from here, so they cannot drift.

/** What a live read can be forced into, in the page only. */
export type ForcedReadState = "loading" | "error";

/**
 * One forced read, as a script names it: a resource key, the tuple's params,
 * and the state. No `params` (or `{}`) names the read by its key alone — for
 * an armed read every tuple of the key, for a post-load force the one tuple of
 * the key the page draws.
 */
export interface ForcedReadSpec {
  key: string;
  params?: Record<string, string>;
  to: ForcedReadState;
}

export const ForcedReadSpecSchema = z
  .object({
    key: z.string().min(1),
    params: z.record(z.string(), z.string()).optional(),
    to: z.enum(["loading", "error"]),
  })
  .strict();

/**
 * Where an automated page installs its post-load entry
 * (`(key, params, to) => void`, throws on a read the page does not hold): a
 * script's `page.evaluate` cannot import the page's modules.
 */
export const FORCE_READ_GLOBAL = "__equinForceLiveRead";

/**
 * Where a script leaves the reads it arms before the page loads (an init
 * script): an array of `ForcedReadSpec`, read by the page's live-state client
 * on automated pages only, and applied to each matching read from the moment
 * the page creates it.
 */
export const ARMED_READS_GLOBAL = "__equinArmedLiveReads";
