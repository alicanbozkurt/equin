import { ControlPanel } from "@plugins/primitives/plugins/css/plugins/control-panel/web";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@plugins/primitives/plugins/css/plugins/toggle-chip/web";
import type { TouchMode } from "@plugins/primitives/plugins/dom/plugins/input-mode/core";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import {
  setTouchMode,
  useTouchMode,
} from "@plugins/primitives/plugins/dom/plugins/input-mode/web";

// Icon-only, as the Layout row beside it: the tooltip is each option's name.
const OPTIONS: readonly SegmentedOption<TouchMode>[] = [
  {
    id: "auto",
    icon: <Icon icon={symbol("devices")} />,
    tooltip: "Auto — the device decides (a finger in Mobile view)",
  },
  {
    id: "on",
    icon: <Icon icon={symbol("touch-app")} />,
    tooltip: "On — a finger in every window",
  },
  {
    id: "off",
    icon: <Icon icon={symbol("mouse")} />,
    tooltip: "Off — draw the app as for a mouse",
  },
];

/**
 * Touch mode in the view-options popover (labelled "Touch": the popover's
 * fixed width leaves no room for a longer label beside the developer mark): Auto lets the device decide
 * (a tab in Mobile view is touch); On
 * draws every window as for a finger (sizes, controls shown at rest). While
 * touch is forced, a mouse press acts as a finger's (long-press, hold to
 * drag, swipe); the mouse still hovers.
 */
export function TouchModeSetting() {
  const mode = useTouchMode();
  return (
    <ControlPanel.Setting
      label="Touch"
      fit="inline"
      control={
        <SegmentedControl<TouchMode>
          options={OPTIONS}
          value={mode}
          onChange={setTouchMode}
          variant="ghost"
          label="Touch mode"
        />
      }
    />
  );
}
