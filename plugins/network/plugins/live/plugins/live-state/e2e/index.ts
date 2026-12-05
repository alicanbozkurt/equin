/**
 * Script-side forced reads: the one sanctioned way an automation script holds
 * a live read in its loading or failed state (live-state CLAUDE.md, *Forced
 * reads*). Typed end to end, so nothing a forced read shows is reported.
 *
 * Import from other plugins' e2e scripts as
 * `@plugins/network/plugins/live/plugins/live-state/e2e`.
 */
export { forceLiveRead, armLiveRead } from "./forced-read";
