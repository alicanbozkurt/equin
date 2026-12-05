import { useState, useSyncExternalStore, type ReactNode } from "react";
import {
  ChromeDismiss,
  type ChromeAction,
  type Promotion,
} from "@plugins/primitives/plugins/action-presentation/plugins/chrome-region/web";
import { RowsOnlyItem } from "@plugins/primitives/plugins/action-presentation/plugins/action-form/web";
import { ForAudience } from "@plugins/audience/plugins/developer-mark/web";
import { KeepScope } from "@plugins/primitives/plugins/kept-state/web";
import type { ControlSize } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import type { RenderSlot } from "@plugins/primitives/plugins/slot-render/web";
import { PhoneMenuEntry, usePhoneMenu } from "./phone-menu-entry";

/** How a region's owner draws it on a phone. */
interface PhoneRegionProps {
  /** The region (`defineChromeRegion`). */
  region: RenderSlot<ChromeAction>;
  /** The density its actions are drawn at (the region's own default when omitted). */
  controlSize?: ControlSize;
  /**
   * The kept-state segment its actions' view state lives under — the one
   * its desktop host uses, so an action keeps its state across the frames.
   * Omitted: none of its own.
   */
  keepSegment?: string;
}

function Kept({
  segment,
  children,
}: {
  segment: string | undefined;
  children: ReactNode;
}) {
  return segment === undefined ? (
    children
  ) : (
    <KeepScope segment={segment}>{children}</KeepScope>
  );
}

/** Whether an action is promoted now (`phone.promoted`). */
function usePromotion(promotion: Promotion): boolean {
  return useSyncExternalStore(
    promotion.subscribe,
    promotion.isPromoted,
    promotion.isPromoted,
  );
}

/** One action as a labelled row, gated by its audience (the mark after its label). */
function ActionRow({ id, action }: { id: string; action: ChromeAction }) {
  return (
    <RowsOnlyItem name={id}>
      <ForAudience audience={action.audience} mark="row">
        <action.component />
      </ForAudience>
    </RowsOnlyItem>
  );
}

/**
 * A region's phone home, as rows: every action of `region` that renders, in
 * its order, each a full-width labelled row (its `row` form; `RowsOnlyItem`
 * throws, naming the action, when one renders without offering it) —
 * less those a phone puts elsewhere: `"own-action"` (the ⋯ has it already),
 * `"fan"` (its own ⋯ entry) and a `{ promoted }` one that was promoted as
 * this list opened and still is (it is in the ⋯ menu). One promoted from its
 * own row here (music started from its panel) keeps the row, its panel
 * open, until the list closes.
 *
 * Drawn by the region's owner in the sheet it opens from the ⋯ (the action
 * bar's More, the launcher's Apps); `close` closes that sheet, handed to the
 * actions as `ChromeDismiss`.
 */
export function PhoneRegionRows({
  region,
  controlSize,
  keepSegment,
  close,
}: PhoneRegionProps & { close: () => void }) {
  return (
    <ChromeDismiss value={close}>
      <Kept segment={keepSegment}>
        <region.Render controlSize={controlSize}>
          {(item) => {
            const phone = item.phone;
            if (phone === "own-action" || phone === "fan") return null;
            const row = <ActionRow id={item.id} action={item} />;
            return phone === undefined ? (
              row
            ) : (
              <UnlessPromotedAtOpen promotion={phone.promoted}>
                {row}
              </UnlessPromotedAtOpen>
            );
          }}
        </region.Render>
      </Kept>
    </ChromeDismiss>
  );
}

/**
 * `children`, unless the action was promoted when the list opened and still
 * is (it is in the ⋯ menu, which is closed while a sheet is open).
 */
function UnlessPromotedAtOpen({
  promotion,
  children,
}: {
  promotion: Promotion;
  children: ReactNode;
}) {
  const promoted = usePromotion(promotion);
  const [atOpen] = useState(promoted);
  return atOpen && promoted ? null : children;
}

/**
 * A region's entries in the ⋯ menu itself: each action placed `"fan"` while
 * it renders, and each `{ promoted }` one while promoted — its row form on
 * the menu's card (`PhoneMenuEntry`). `everyAction`: the region's phone home
 * IS the menu (the chips beside the collapsed bar, whose point is to be at
 * hand while the bar is closed), so every action but an `"own-action"` is an
 * entry. Contributed by the region's owner as a `PhoneActions.Action` entries
 * item, placed in the menu's order.
 *
 * A promoted entry joins as soon as its promotion says so, and leaves only
 * where the user sees it go: while the menu is open, or as it next opens. So
 * what it opened from the ⋯ (the music panel) is never torn down under the
 * user's finger by its promotion turning false.
 */
export function PhoneRegionEntries({
  region,
  controlSize,
  keepSegment,
  everyAction = false,
}: PhoneRegionProps & { everyAction?: boolean }) {
  const { close } = usePhoneMenu();
  return (
    <ChromeDismiss value={close}>
      <Kept segment={keepSegment}>
        <region.Render controlSize={controlSize}>
          {(item) => {
            const phone = item.phone;
            if (phone === "own-action") return null;
            if (phone === "fan" || (everyAction && phone === undefined))
              return <FanEntry id={item.id} action={item} />;
            if (phone === undefined) return null;
            if (everyAction) return <FanEntry id={item.id} action={item} />;
            return (
              <PromotedEntry
                id={item.id}
                action={item}
                promotion={phone.promoted}
              />
            );
          }}
        </region.Render>
      </Kept>
    </ChromeDismiss>
  );
}

/**
 * An action as its own menu entry. The audience gates the whole entry: a
 * developer-only action drawn for a regular user would leave an empty card.
 * An action rendering nothing (not offered now) leaves no card either.
 */
function FanEntry({ id, action }: { id: string; action: ChromeAction }) {
  return (
    <ForAudience audience={action.audience} mark="row">
      <PhoneMenuEntry>
        <RowsOnlyItem name={id}>
          <action.component />
        </RowsOnlyItem>
      </PhoneMenuEntry>
    </ForAudience>
  );
}

function PromotedEntry({
  id,
  action,
  promotion,
}: {
  id: string;
  action: ChromeAction;
  promotion: Promotion;
}) {
  const promoted = usePromotion(promotion);
  const { open: menuOpen } = usePhoneMenu();
  const [shown, setShown] = useState(promoted);
  if (promoted && !shown) setShown(true);
  if (!promoted && shown && menuOpen) setShown(false);
  if (!shown) return null;
  return <FanEntry id={id} action={action} />;
}
