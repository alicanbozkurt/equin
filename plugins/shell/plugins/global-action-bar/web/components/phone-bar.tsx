import {
  PhoneRegionEntries,
  PhoneRegionRows,
  type PhoneActionSheetProps,
} from "@plugins/apps-core/plugins/phone-actions/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { ActionBar } from "@plugins/shell/plugins/action-bar/web";
import { useBarActivities } from "../internal/use-bar-activities";
import { BAR_KEEP_SEGMENT, FLOATING_SIZE } from "./global-action-bar";

/**
 * The bar on a phone, as the phone action button's More sheet: the leading
 * mark as a row (the health report's dot and its verdict — tapped, the
 * report) heading the bar's items (`ActionBar.Item`, a chrome region) as
 * rows — `PhoneRegionRows`: every item its full-width labelled row form, one
 * that renders without offering it refused loudly; a developer-only item
 * wears the developer mark after its label; one placed elsewhere on a phone
 * (Wish, its own ⋯ action; music, promoted while it plays) left out.
 *
 * The items' kept view state lives under the bar's own segment, as in the
 * desktop hosts: the three are never on screen together (the hosts draw
 * nothing on a phone).
 */
export function PhoneBarSheet({ close }: PhoneActionSheetProps) {
  return (
    <Stack direction="col" gap="none">
      <ActionBar.Lead.Render controlSize={FLOATING_SIZE}>
        {(item) => <item.component activities={[]} form="row" />}
      </ActionBar.Lead.Render>
      <PhoneRegionRows
        region={ActionBar.Item}
        controlSize={FLOATING_SIZE}
        keepSegment={BAR_KEEP_SEGMENT}
        close={close}
      />
    </Stack>
  );
}

/**
 * The bar's items the phone puts in the ⋯ menu itself (an item placed
 * `"fan"`, or one promoted while under way — music playing).
 */
export function PhoneBarEntries() {
  return (
    <PhoneRegionEntries
      region={ActionBar.Item}
      controlSize={FLOATING_SIZE}
      keepSegment={BAR_KEEP_SEGMENT}
    />
  );
}

/**
 * The chips beside the collapsed bar (`ActionBar.Glance`, Reload) in the ⋯
 * menu: a closed ⋯ is the collapsed bar, so every glance is its own entry
 * while it has something to say.
 */
export function PhoneGlanceEntries() {
  return (
    <PhoneRegionEntries
      region={ActionBar.Glance}
      controlSize={FLOATING_SIZE}
      everyAction
    />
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
