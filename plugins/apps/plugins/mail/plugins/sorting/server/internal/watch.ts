import { watchConfig } from "@plugins/config_v2/server";
import { mailCache } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { mailBundlesConfig, mailSortingConfig } from "../../core";
import { runTracked } from "@plugins/infra/plugins/runtime-profiler/core";
import { resortStale } from "./resort";

/** `fn` on every call but the first. */
function afterFirst<A extends unknown[]>(
  fn: (...args: A) => void,
): (...args: A) => void {
  let first = true;
  return (...args) => {
    if (first) first = false;
    else fn(...args);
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
  // When the switch turns on: sorts made under other bundles, prompt or
  // rules are re-done for the mail the cache holds. Not the watcher's first
  // call (boot): the boot pass is `resortStaleWarmup`, after the restart
  // replay. A listener cannot await: a failure is an unhandled rejection,
  // reported as one.
  watchConfig(
    mailSortingConfig,
    afterFirst((c) => {
      if (c.enabled)
        void runTracked("mail-sorting:resort-stale", () => resortStale());
    }),
  );
  watchConfig(
    mailBundlesConfig,
    afterFirst(() => mailCache.derivedChanged()),
  );
}
