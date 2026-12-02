import { useState, useSyncExternalStore, type ReactNode } from "react";
import {
  PhoneMenuEntry,
  usePhoneMenuOpen,
} from "@plugins/apps-core/plugins/phone-actions/web";
import { ForAudience } from "@plugins/audience/plugins/developer-mark/web";
import { KeepScope } from "@plugins/primitives/plugins/kept-state/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { RowsOnlyItem } from "@plugins/primitives/plugins/action-presentation/plugins/action-form/web";
import {
  ActionBar,
  type ActionBarContribution,
  type ActionBarPromotion,
} from "@plugins/shell/plugins/action-bar/web";
import { useBarActivities } from "../internal/use-bar-activities";
import { renderItemRowForAudience } from "../internal/render-for-audience";
import { BAR_KEEP_SEGMENT, FLOATING_SIZE } from "./global-action-bar";

/**
 * The bar on a phone, as the phone action button's More sheet: the leading
 * mark as a row (the health report's dot and its verdict — tapped, the report) heading the bar's
 * items as a list. EVERY item draws itself as a full-width labelled row (its
 * `row` form — `IconButton` offers it, a richer widget renders
 * `PanelActionRow`): `RowsOnlyItem` hands each the form and throws, naming
 * the item, when one renders without offering it, so a future item cannot
 * land here as a lone icon square. A developer-only item wears the developer
 * mark after its label (`ForAudience`'s `row` mark). An action that is one of
 * the phone button's own already (`phone: "own-action"`, Wish) is left out,
 * and so is one promoted to the ⋯ menu as the sheet opens (`phone: {
 * promoted }`, music playing; `PhonePromotedEntries`) — and only while it
 * still is: an action promoted from its own row here (music started from its
 * panel) keeps its row, its panel open, until the sheet closes.
 *
 * The items' kept view state lives under the bar's own segment, as in the
 * desktop hosts: the three are never on screen together (the hosts draw
 * nothing on a phone).
 */
export function PhoneBarSheet() {
  return (
    <Stack direction="col" gap="none">
      <ActionBar.Lead.Render controlSize={FLOATING_SIZE}>
        {(item) => <item.component activities={[]} form="row" />}
      </ActionBar.Lead.Render>
      <KeepScope segment={BAR_KEEP_SEGMENT}>
        <ActionBar.Item.Render controlSize={FLOATING_SIZE}>
          {(item) => {
            if (item.phone === "own-action") return null;
            const row = (
              <RowsOnlyItem name={item.id}>
                {renderItemRowForAudience(item)}
              </RowsOnlyItem>
            );
            return item.phone === undefined ? (
              row
            ) : (
              <UnlessPromotedAtOpen promotion={item.phone.promoted}>
                {row}
              </UnlessPromotedAtOpen>
            );
          }}
        </ActionBar.Item.Render>
      </KeepScope>
    </Stack>
  );
}

/** Whether an action is promoted now (`phone.promoted`). */
function usePromotion(promotion: ActionBarPromotion): boolean {
  return useSyncExternalStore(
    promotion.subscribe,
    promotion.isPromoted,
    promotion.isPromoted,
  );
}

/**
 * `children`, unless the action was promoted when the sheet opened and still
 * is (it is in the ⋯ menu, which is closed while this sheet is open).
 */
function UnlessPromotedAtOpen({
  promotion,
  children,
}: {
  promotion: ActionBarPromotion;
  children: ReactNode;
}) {
  const promoted = usePromotion(promotion);
  const [atOpen] = useState(promoted);
  return atOpen && promoted ? null : children;
}

/**
 * The bar's actions promoted to the phone action button's menu
 * (`PhoneActions.Entries`): each action declaring `phone: { promoted }`
 * is its own entry there — its row form on the menu's card — while that
 * reads true, and a row of More otherwise. Mounted with the button, so an
 * entry's popover outlives the menu closing.
 *
 * An entry joins as soon as its promotion says so, and leaves only where the user
 * sees it go: while the menu is open, or as it next opens. So what the entry
 * opened from the ⋯ (the music panel) is never torn down under the user's
 * finger by its promotion turning false (the music stopped from that panel) —
 * the item says only whether it is under way.
 */
export function PhonePromotedEntries() {
  return (
    <KeepScope segment={BAR_KEEP_SEGMENT}>
      <ActionBar.Item.Render controlSize={FLOATING_SIZE}>
        {(item) =>
          item.phone === undefined || item.phone === "own-action" ? null : (
            <PromotedEntry
              id={item.id}
              item={item}
              promotion={item.phone.promoted}
            />
          )
        }
      </ActionBar.Item.Render>
    </KeepScope>
  );
}

function PromotedEntry({
  id,
  item,
  promotion,
}: {
  id: string;
  item: ActionBarContribution;
  promotion: ActionBarPromotion;
}) {
  const promoted = usePromotion(promotion);
  const menuOpen = usePhoneMenuOpen();
  const [shown, setShown] = useState(promoted);
  if (promoted && !shown) setShown(true);
  if (!promoted && shown && menuOpen) setShown(false);
  if (!shown) return null;
  // The audience gates the whole entry: a developer-only item drawn for a
  // regular user would leave an empty card.
  return (
    <ForAudience audience={item.audience} mark="row">
      <PhoneMenuEntry>
        <RowsOnlyItem name={id}>
          <item.component />
        </RowsOnlyItem>
      </PhoneMenuEntry>
    </ForAudience>
  );
}

/**
 * The bar's leading mark as the phone action button's badge: the health
 * report's dot, with the bar's background work folded onto it as the
 * collapsed floating bar folds it (`ActionBar.Activity`), in its `badge` form
 * — nothing while all is well, never a target. Mounted with the button, so
 * the dot is live whether or not the More sheet is open.
 */
export function PhoneBarBadge() {
  const { probes, activities } = useBarActivities();
  return (
    <>
      {probes}
      <ActionBar.Lead.Render controlSize="sm">
        {(item) => <item.component activities={activities} form="badge" />}
      </ActionBar.Lead.Render>
    </>
  );
}
