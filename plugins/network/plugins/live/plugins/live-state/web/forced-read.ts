import { AUTOMATED_BROWSER } from "@plugins/primitives/plugins/scope/plugins/automation/web";

/**
 * What a live read can be forced into, in the page only, so a capture can
 * draw a screen's loading or failed state on demand (no deploy shows them on
 * demand).
 */
export type ForcedReadState = "loading" | "error";

/**
 * The failure a forced read holds: deliberate, so it is a type of its own.
 * A surface draws it as any failure (it classifies as `loader-failed`, so the
 * capture shows the real error state), but the client never hands it to
 * `resourceErrorReportSink`: nothing failed, so nothing is reported. Only
 * `NotificationsClient.forceRead` makes one.
 */
export class ForcedReadFailure extends Error {
  constructor() {
    super("Forced in the page by an automation script (not a real failure).");
    this.name = "ForcedReadFailure";
  }
}

/**
 * The page-side entry an automation script calls through `page.evaluate`
 * (it cannot import the page's modules): forces one live read the page holds.
 * Installed on automated pages only (`AUTOMATED_BROWSER`), so a visitor's page
 * carries no such global.
 */
export type ForceReadEntry = (
  key: string,
  params: Record<string, string> | undefined,
  to: ForcedReadState,
) => void;

/** The name the entry is installed under on `window`. */
export const FORCE_READ_GLOBAL = "__equinForceLiveRead";

export function installForceReadEntry(entry: ForceReadEntry): void {
  if (!AUTOMATED_BROWSER) return;
  (window as unknown as Record<string, ForceReadEntry>)[FORCE_READ_GLOBAL] =
    entry;
}
