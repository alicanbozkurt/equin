import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ActionBar } from "@plugins/shell/plugins/action-bar/web";
import { KeyboardSimulationSetting } from "./components/keyboard-simulation-setting";

export default {
  description:
    "Simulated keyboard in the action bar's view-options popover (developer-only): while on, focusing a text field takes a phone keyboard's height off the bottom of the page, as the real one would — to check what stays above the keyboard on a laptop or in a headless test. Per browser; only in a tab drawn as a phone's (Mobile view).",
  contributions: [
    ActionBar.ViewOption({
      id: "keyboard-simulation",
      component: KeyboardSimulationSetting,
      audience: "developer",
    }),
  ],
} satisfies PluginDefinition;
