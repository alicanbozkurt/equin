import { ControlPanel } from "@plugins/primitives/plugins/css/plugins/control-panel/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import {
  setMobileView,
  useMobileView,
} from "@plugins/primitives/plugins/dom/plugins/input-mode/web";

const phoneIcon = symbol("phone-iphone");

/**
 * Mobile view in the view-options popover: this tab drawn as a phone's (and
 * touch, under Touch mode Auto), whatever the window's width; every other tab
 * keeps the desktop layout. A page cannot resize its own window, so the
 * window keeps its size here — the browser extension's Mobile view switch
 * also sizes it to a phone's.
 */
export function MobileViewSwitch() {
  const on = useMobileView();
  return (
    <ControlPanel.Row
      icon={<Icon icon={phoneIcon} />}
      select="switch"
      checked={on}
      onSelect={() => setMobileView(!on)}
      hint="This tab only, drawn as a phone's. The equin browser extension's Mobile view also sizes the window to a phone's."
    >
      Mobile view
    </ControlPanel.Row>
  );
}
