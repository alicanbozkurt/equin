import { watchConfig } from "@plugins/config_v2/server";
import { mailSortingConfig } from "@plugins/apps/plugins/mail/plugins/sorting/core";
import { kickDraw, watchForPick } from "./draw-job";
import { resumeResorts } from "./resort-job";

/** The pick's listener, and a draw or re-sort left unfinished goes on (at boot; a draw also when sorting is switched back on). */
export function startCheck(): void {
  watchForPick();
  void kickDraw();
  void resumeResorts();
  watchConfig(mailSortingConfig, () => {
    void kickDraw();
  });
}
