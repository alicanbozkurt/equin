import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ActionBar } from "@plugins/shell/plugins/action-bar/web";
import { TouchModeSetting } from "./components/touch-mode-setting";

export default {
  description:
    "Touch mode in the action bar's view-options popover (developer-only): Auto / On / Off — forces touch behaviour on a laptop to test the touch layout without a phone, in every window of this browser, the phone window included.",
  contributions: [
    ActionBar.ViewOption({
      id: "touch-mode",
      component: TouchModeSetting,
      audience: "developer",
    }),
  ],
} satisfies PluginDefinition;
