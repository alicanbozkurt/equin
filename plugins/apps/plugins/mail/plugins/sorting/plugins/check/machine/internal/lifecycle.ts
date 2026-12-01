import { watchConfig } from "@plugins/config_v2/server";
import { mailSortingConfig } from "@plugins/apps/plugins/mail/plugins/sorting/core";
import { kickDraw, watchForPick } from "./draw-job";

/** The pick's listener, and a draw left unfinished goes on (at boot, and when sorting is switched back on). */
export function startCheck(): void {
  watchForPick();
  void kickDraw();
  watchConfig(mailSortingConfig, () => {
    void kickDraw();
  });
}
