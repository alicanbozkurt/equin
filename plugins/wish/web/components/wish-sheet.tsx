import { asPluginId } from "@plugins/framework/plugins/plugin-id/core";
import type { PhoneActionSheetProps } from "@plugins/apps-core/plugins/phone-actions/web";
import { emitHintSignal } from "@plugins/hints/web";
import { takeWishInsert, useWishSurface } from "../internal/open-store";
import { wishPanelAnchor, wishSendAnchor, wishSent } from "../../core";
import { WishField } from "./wish-field";

/** What the onboarding tour points at inside the open sheet. */
const HINT_ANCHORS = { panel: wishPanelAnchor, send: wishSendAnchor };

/**
 * The phone action button's Wish sheet (`PhoneActions.Action` "wish"): the
 * same Wish field the companions show — the task composer with its own ↑,
 * filing one task under Wishes about this page and confirming inline — so a
 * phone files a wish with the thumb, without the toolbar popover (too wide
 * for a phone).
 *
 * It is the toolbar popover's phone form: open while the Wish store has the
 * draft open here (`wishOpenState`), so `openWish` / `insertIntoWishDraft` open it, their
 * seed or insert lands in its field, the tour's anchors sit on it, and a
 * filed wish is the same `wishSent` signal.
 */
export function WishSheet(_props: PhoneActionSheetProps) {
  const { insert } = useWishSurface("sheet");
  return (
    <WishField
      filedFrom={asPluginId("wish")}
      insert={insert}
      onInsertTaken={takeWishInsert}
      hintAnchors={HINT_ANCHORS}
      onFiled={(taskIds) => emitHintSignal(wishSent, { taskIds })}
    />
  );
}
