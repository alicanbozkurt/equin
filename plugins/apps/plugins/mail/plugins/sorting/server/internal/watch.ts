import { watchConfig } from "@plugins/config_v2/server";
import { mailCache } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { mailBundlesConfig, mailSortingConfig } from "../../core";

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
  watchConfig(
    mailBundlesConfig,
    afterFirst(() => mailCache.derivedChanged()),
  );
}
