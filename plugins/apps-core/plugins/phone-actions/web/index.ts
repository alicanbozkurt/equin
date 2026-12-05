import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Apps } from "@plugins/apps-core/web";
import { PhoneActionButton } from "./components/phone-action-button";
import { PhoneActions } from "./slots";
import { ThemeEngine } from "@plugins/ui/plugins/theme-engine/web";
import { phoneActionsTheme } from "./internal/theme";

export { PhoneActions } from "./slots";
export type {
  PhoneActionContribution,
  PhoneActionOpenState,
  PhoneActionSheetProps,
  PhoneBadgeContribution,
  PhoneEntriesContribution,
  PhoneFanContribution,
} from "./slots";
export { PhoneRegionEntries, PhoneRegionRows } from "./components/phone-region";
export {
  PhoneMenuEntry,
  usePhoneMenuOpen,
} from "./components/phone-menu-entry";
export { PhoneTabBar, type PhoneTab } from "./components/phone-tab-bar";

export default {
  description:
    "The phone action button: on a phone (below 768px), a floating button the thumb can reach — dragged anywhere, snapping to the nearer side edge, its place remembered and kept on screen as the window resizes. A tap fans its menu (PhoneActions.Action, one ordered list: Back to <app>, Apps, Wish, More — the action bar — the focused app's own, Reload, music playing) out toward the open side: a labelled bubble opening its sheet, or live entries drawn as themselves while offered, its ⋯ turning into ×; each opens its sheet from the bottom, the button hidden while one is open. PhoneActions.Badge marks sit at its corner (the health report's dot), an action's hint anchors (the launcher's, the action bar's) point at it, and it reserves the screen's bottom it covers so the toasts stack above it. The focused app may make it hold-to-open (a two-second press, its ring filling) or hide it (Apps.App phoneButton). PhoneTabBar: an app's optional bottom tab bar on a phone, the ⋯ docking into its last cell. While the page scrolls it tucks into a thin edge tab, back about a second after scrolling stops (or on a tap). Desktop chrome is unchanged. PhoneRegionRows / PhoneRegionEntries draw any chrome region (defineChromeRegion) on a phone — as a sheet's rows, or as entries in the menu — so a region's owner draws its phone home in one line and its actions write no phone code.",
  slots: PhoneActions,
  contributions: [
    Apps.Overlay({ id: "phone-action-button", component: PhoneActionButton }),
    ThemeEngine.FixedTheme(phoneActionsTheme),
  ],
} satisfies PluginDefinition;
