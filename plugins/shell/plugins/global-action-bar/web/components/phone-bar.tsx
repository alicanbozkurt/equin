import { KeepScope } from "@plugins/primitives/plugins/kept-state/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { PanelRowsForm } from "@plugins/primitives/plugins/action-presentation/plugins/action-form/web";
import { ActionBar } from "@plugins/shell/plugins/action-bar/web";
import { useBarActivities } from "../internal/use-bar-activities";
import { renderItemForAudience } from "../internal/render-for-audience";
import { BAR_KEEP_SEGMENT, FLOATING_SIZE } from "./global-action-bar";

/**
 * The bar on a phone, as the phone action button's More sheet: the leading
 * mark as a row (the health report's dot and its verdict — tapped, the report) heading the bar's
 * items as a list. A plain icon action draws itself as a labelled row (its
 * `row` form, `PanelRowsForm`); a richer one (the Build tray) as itself. An
 * action that is one of the phone button's own already (`phone:
 * "own-action"`, Wish) is left out.
 *
 * The items' kept view state lives under the bar's own segment, as in the
 * desktop hosts: the three are never on screen together (the hosts draw
 * nothing on a phone).
 */
export function PhoneBarSheet() {
  return (
    <Stack direction="col" gap="md">
      <Line>
        <ActionBar.Lead.Render controlSize={FLOATING_SIZE}>
          {(item) => <item.component activities={[]} form="row" />}
        </ActionBar.Lead.Render>
      </Line>
      <PanelRowsForm>
        <KeepScope segment={BAR_KEEP_SEGMENT}>
          <ActionBar.Item.Render controlSize={FLOATING_SIZE}>
            {(item) =>
              item.phone === "own-action" ? null : renderItemForAudience(item)
            }
          </ActionBar.Item.Render>
        </KeepScope>
      </PanelRowsForm>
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
