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
} from "./slots";
export {
  PhoneMenuEntry,
  usePhoneMenuOpen,
} from "./components/phone-menu-entry";
export { PhoneTabBar, type PhoneTab } from "./components/phone-tab-bar";

export default {
  description:
    "The phone action button: on a phone (below 768px), a floating button the thumb can reach — dragged anywhere, snapping to the nearer side edge, its place remembered and kept on screen as the window resizes. A tap fans its sub-actions (PhoneActions.Action: Apps, Wish, More — the action bar — and the focused app's own, an action scoped to its app) out as labelled bubbles toward the open side, its ⋯ turning into ×; each opens its sheet from the bottom, the button hidden while one is open. PhoneActions.Badge marks sit at its corner (the health report's dot), an action's hint anchors (the launcher's, the action bar's) point at it, and it reserves the screen's bottom it covers so the toasts stack above it. The focused app may make it hold-to-open (a two-second press, its ring filling) or hide it (Apps.App phoneButton). PhoneTabBar: an app's optional bottom tab bar on a phone, the ⋯ docking into its last cell. While the page scrolls it tucks into a thin edge tab, back about a second after scrolling stops (or on a tap). Desktop chrome is unchanged.",
  slots: PhoneActions,
  contributions: [
    Apps.Overlay({ id: "phone-action-button", component: PhoneActionButton }),
    ThemeEngine.FixedTheme(phoneActionsTheme),
  ],
} satisfies PluginDefinition;
