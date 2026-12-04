import {
  Pane,
  PaneChrome,
  defineRoute,
} from "@plugins/primitives/plugins/pane/web";
import { settingsApp } from "@plugins/apps/plugins/settings/plugins/shell/core";
import { MainWriteWatchView } from "./components/main-write-watch-view";

const privilegedAccessRoute = defineRoute({
  id: "privileged-access",
  segment: "privileged-access",
});

/** Settings → Privileged access: for now, main's write-gate watch list. */
export const privilegedAccessPane = Pane.define({
  route: privilegedAccessRoute,
  app: settingsApp,
  component: PrivilegedAccessBody,
  title: "Privileged access",
});

function PrivilegedAccessBody() {
  return (
    <PaneChrome pane={privilegedAccessPane} layout="fill">
      <MainWriteWatchView />
    </PaneChrome>
  );
}
