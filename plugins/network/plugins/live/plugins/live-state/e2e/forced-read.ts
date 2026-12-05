import type { Disposable, Page } from "playwright";
import {
  ARMED_READS_GLOBAL,
  FORCE_READ_GLOBAL,
  ForcedReadSpecSchema,
  type ForcedReadSpec,
} from "../core";

/**
 * Put one live read a LOADED page holds into its loading or failed state,
 * through live-state's own entry for automated pages
 * (`NotificationsClient.forceRead`, installed as `FORCE_READ_GLOBAL`). Nothing
 * is sent to the server; the tuple stays forced for the page's life (a push
 * never puts its value back), and the failure is typed as forced, so it files
 * no report and no page load is told or timed. Without `params` the read is
 * found by its key alone when the page draws exactly one read of it. Throws
 * with the page's own problem (no such read, several, not an automated page).
 */
export async function forceLiveRead(
  page: Page,
  spec: ForcedReadSpec,
): Promise<void> {
  const { key, params, to } = ForcedReadSpecSchema.parse(spec);
  const problem = await page.evaluate(
    ({ key, params, to, entryName }) => {
      const entry = (window as unknown as Record<string, unknown>)[entryName];
      if (typeof entry !== "function")
        return "the page has no forced-read entry (not an automated page, or a build before it)";
      try {
        (entry as (k: string, p: unknown, t: string) => void)(key, params, to);
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },
    { key, params, to, entryName: FORCE_READ_GLOBAL },
  );
  if (problem !== null)
    throw new Error(`force ${key} ${JSON.stringify(params ?? {})}: ${problem}`);
}

/**
 * Arm forced reads BEFORE the page loads, for a read `forceLiveRead` cannot
 * reach: one the page creates and then replaces once it lands (a player taking
 * over its own loading pane holds no read to force afterwards), or a read
 * whose very first state is the one to capture. Each spec applies to the
 * matching read from the moment the page creates it (no `params`: every read
 * of the key) — its boot-snapshot value is not seeded, its answers are never
 * applied, a failure is a typed forced one at once (no retries). Call it, then
 * navigate.
 *
 * The arm is an init script: it runs on every document this page loads until
 * disposed. Dispose the returned handle once the screen is captured (an
 * already-loaded document keeps its forced reads until it navigates away).
 * The page's forced reads file nothing (live-state CLAUDE.md, *Forced reads*);
 * a screen held this way never becomes ready, so wait a fixed time, never for
 * readiness.
 */
export async function armLiveRead(
  page: Page,
  specs: readonly ForcedReadSpec[],
): Promise<Disposable> {
  const parsed = specs.map((s) => ForcedReadSpecSchema.parse(s));
  if (parsed.length === 0) throw new Error("armLiveRead: no reads to arm");
  return page.addInitScript(
    ({ name, reads }) => {
      (window as unknown as Record<string, unknown>)[name] = reads;
    },
    { name: ARMED_READS_GLOBAL, reads: parsed },
  );
}
