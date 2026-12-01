import { KeepScope } from "@plugins/primitives/plugins/kept-state/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { RowsOnlyItem } from "@plugins/primitives/plugins/action-presentation/plugins/action-form/web";
import { ActionBar } from "@plugins/shell/plugins/action-bar/web";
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
 * the phone button's own already (`phone: "own-action"`, Wish) is left out.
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
          {(item) =>
            item.phone === "own-action" ? null : (
              <RowsOnlyItem name={item.id}>
                {renderItemRowForAudience(item)}
              </RowsOnlyItem>
            )
          }
        </ActionBar.Item.Render>
      </KeepScope>
    </Stack>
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
