import { ControlPanel } from "@plugins/primitives/plugins/css/plugins/control-panel/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import {
  setKeyboardSimulation,
  useKeyboardSimulation,
} from "@plugins/primitives/plugins/dom/plugins/viewport-insets/web";

const keyboardIcon = symbol("keyboard");

/**
 * The simulated on-screen keyboard, as a switch of the view-options popover:
 * while on, a focused text field takes a phone keyboard's height off the
 * bottom of the page, so what docks above the keyboard can be checked on a
 * laptop (a tab in Mobile view) without a phone.
 */
export function KeyboardSimulationSetting() {
  const on = useKeyboardSimulation() !== null;
  return (
    <ControlPanel.Row
      icon={<Icon icon={keyboardIcon} />}
      select="switch"
      checked={on}
      onSelect={() => setKeyboardSimulation(!on)}
    >
      Simulated keyboard
    </ControlPanel.Row>
  );
}
