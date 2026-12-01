import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ActionBar } from "@plugins/shell/plugins/action-bar/web";
import { PhoneActions } from "@plugins/apps-core/plugins/phone-actions/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { WishButton } from "./components/wish-button";
import { WishSheet } from "./components/wish-sheet";
import { wishOpenState } from "./internal/open-store";
import { WishSlots } from "./slots";
import { wishButtonAnchor } from "../core";

export { insertIntoWishDraft, openWish } from "./internal/open-store";
export type { WishOpenResult } from "./internal/open-store";
export { WishSlots } from "./slots";
export { WishField } from "./components/wish-field";
export type {
  WishFooterActionContribution,
  WishFooterActionProps,
  WishHeaderActionContribution,
  WishHeaderActionProps,
  WishSegmentContribution,
} from "./slots";

export default {
  description:
    'The Wish toolbar button: the entry point for anything the user wants done — a fix, a change, a new app. Files a task under "Wishes" with the current URL. Companion actions join it as segments of one split pill via WishSlots.Segment; WishSlots.HeaderAction adds actions to its popover header (Ask equin), WishSlots.FooterAction to its footer beside Launch (File on GitHub). WishField is the same wish as a companion’s section — the task composer with its own ↑, filing one task under Wishes about the page the DraftPage around it names, confirming inline (“Filed — an agent is on …”). On a phone the same field is the Wish sheet of the phone action button (PhoneActions.Action “wish”).',
  contributions: [
    ActionBar.Item({
      id: "improve",
      component: WishButton,
      // On a phone Wish is the phone action button's own (below), so the
      // button's More sheet does not list it a second time.
      phone: "own-action",
    }),
    PhoneActions.Action({
      id: "wish",
      label: "Wish",
      icon: symbol("flare"),
      component: WishSheet,
      // Its open state is the Wish store's: openWish() opens it on a phone.
      open: wishOpenState,
      // The tour's "Ask equin for anything" step points at the ⋯ on a phone.
      anchors: [wishButtonAnchor],
    }),
  ],
  slots: WishSlots,
} satisfies PluginDefinition;
