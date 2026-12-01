import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ActionBar } from "@plugins/shell/plugins/action-bar/web";
import { TouchModeSetting } from "./components/touch-mode-setting";

export default {
  description:
    "Touch mode in the action bar's view-options popover (developer-only): Auto / Phone-sized / On / Off — forces touch behaviour on a laptop to test the touch layout without a phone: Phone-sized only in the windows narrower than a phone (a narrowed tab, the phone window), On in every window of this browser. While forced, a mouse press acts as a finger's.",
  contributions: [
    ActionBar.ViewOption({
      id: "touch-mode",
      component: TouchModeSetting,
      audience: "developer",
    }),
  ],
} satisfies PluginDefinition;
