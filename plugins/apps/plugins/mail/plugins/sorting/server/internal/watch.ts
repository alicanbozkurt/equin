import { watchConfig } from "@plugins/config_v2/server";
import { mailCache } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { mailBundlesConfig, mailSortingConfig } from "../../core";
import { runTracked } from "@plugins/infra/plugins/runtime-profiler/core";
import { resortStale } from "./resort";

/** `fn` on every call but the first. */
function afterFirst(fn: () => void): () => void {
  let first = true;
  return () => {
    if (first) first = false;
    else fn();
  };
}

/**
 * The derived columns read both settings at read time: a change re-reads
 * every open window (no write — a label toggle re-folds every row). A
 * watcher fires at once with the current value: nothing moved then.
 */
export function watchSortingSettings(): void {
  watchConfig(
    mailSortingConfig,
    afterFirst(() => mailCache.derivedChanged()),
  );
  // At boot and when the switch turns on: sorts made under other bundles,
  // prompt or rules are re-done for the mail the cache holds. A listener
  // cannot await: a failure is an unhandled rejection, reported as one.
  watchConfig(mailSortingConfig, (c) => {
    if (c.enabled)
      void runTracked("mail-sorting:resort-stale", () => resortStale());
  });
  watchConfig(
    mailBundlesConfig,
    afterFirst(() => mailCache.derivedChanged()),
  );
}
