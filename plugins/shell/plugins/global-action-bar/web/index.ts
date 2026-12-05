import {
  Core,
  type PluginDefinition,
} from "@plugins/framework/plugins/web-sdk/core";
import { Apps } from "@plugins/apps-core/web";
import { ConfigV2 } from "@plugins/config_v2/web";
import {
  FloatingActionBarHost,
  DockedActionBarHost,
} from "./components/global-action-bar";
import { ActionBar } from "@plugins/shell/plugins/action-bar/web";
import { actionBarConfig } from "../shared/config";
import { ViewOptionsButton } from "./components/view-options-button";
import { PhoneActions } from "@plugins/apps-core/plugins/phone-actions/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import {
  PhoneBarBadge,
  PhoneBarEntries,
  PhoneBarSheet,
  PhoneGlanceEntries,
} from "./components/phone-bar";
import { actionBarAnchor } from "../core";

export { useActionBarPinned } from "./internal/use-action-bar-pinned";

export default {
  description:
    "Global action bar rendering the shared ActionBar.Item set on every app, with two mutually-exclusive mount points keyed on the surface mode: a docked right-aligned strip in the tab bar (Apps.TabBarActions) in desktop and tab modes, and a floating top-right overlay (Core.Root) in fullscreen (solo), where the tab bar is hidden. At a phone's width the docked strip is not drawn: the items are the phone action button's More sheet (every item a full-width labelled row, one that renders without a row form refused loudly), the health dot (with the bar's background work) its badge, and the chips beside the collapsed bar (ActionBar.Glance, Reload) entries of its menu; the floating dot stays beside it only on a device with a mouse (a laptop testing the phone layout), never on a real phone.",
  contributions: [
    Core.Root({ component: FloatingActionBarHost, scope: "page" }),
    Apps.TabBarActions({
      id: "global-action-bar",
      // Pinned last in the tab bar's actions, whatever the layout says.
      excludeFromReorder: true,
      component: DockedActionBarHost,
    }),
    // The gear (view options + the pin switch) is an ordinary action, so the
    // slot's order places it like every other button.
    ActionBar.Item({ id: "view-options", component: ViewOptionsButton }),
    ConfigV2.WebRegister({ descriptor: actionBarConfig }),
    // On a phone the bar is not drawn: its items are the phone action
    // button's More sheet, and a tip or tour step on the bar points at that
    // button; its health dot is the button's badge.
    PhoneActions.Action({
      id: "action-bar",
      label: "More",
      icon: symbol("widgets"),
      component: PhoneBarSheet,
      anchors: [actionBarAnchor],
    }),
    PhoneActions.Badge({ id: "health", component: PhoneBarBadge }),
    // An item placed in the ⋯ menu itself (music while it plays) leaves More
    // for its own entry there.
    PhoneActions.Action({
      id: "promoted",
      kind: "entries",
      component: PhoneBarEntries,
    }),
    // The chips beside the collapsed bar (Reload) are the ⋯'s entries.
    PhoneActions.Action({
      id: "glance",
      kind: "entries",
      component: PhoneGlanceEntries,
    }),
  ],
} satisfies PluginDefinition;
