import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ActionBar } from "@plugins/shell/plugins/action-bar/web";
import { MobileViewSwitch } from "./components/mobile-view-switch";
import { TouchModeSetting } from "./components/touch-mode-setting";

export default {
  description:
    "Mobile view and Touch mode in the action bar's view-options popover (developer-only). Mobile view: a switch drawing this tab as a phone's (the phone layout, and touch under Touch mode Auto) at any window width, every other tab unchanged — the browser extension's own Mobile view switch also sizes the window. Touch mode: Auto / On / Off — forces touch behaviour on a laptop to test the touch layout without a phone, in every window of this browser. While forced, a mouse press acts as a finger's.",
  contributions: [
    ActionBar.ViewOption({
      id: "mobile-view",
      component: MobileViewSwitch,
      audience: "developer",
    }),
    ActionBar.ViewOption({
      id: "touch-mode",
      component: TouchModeSetting,
      audience: "developer",
    }),
  ],
} satisfies PluginDefinition;
