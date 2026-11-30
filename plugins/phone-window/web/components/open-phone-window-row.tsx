import { deviceSize } from "@plugins/primitives/plugins/dom/plugins/device-sizes/core";
import { ControlPanel } from "@plugins/primitives/plugins/css/plugins/control-panel/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { PHONE_WINDOW_NAME } from "@plugins/primitives/plugins/dom/plugins/input-mode/core";
import { useIsPhoneWindow } from "@plugins/primitives/plugins/dom/plugins/input-mode/web";

const phoneIcon = symbol("phone-iphone");

/**
 * Open this page in the phone window — named {@link PHONE_WINDOW_NAME}, so one
 * window is reused (opening it again navigates the open one to this page) and
 * the page inside knows it is the phone window (input-mode: Touch mode Auto is
 * touch there). A `popup` window has no tab strip or
 * address bar, so Chrome lets it be as narrow as a phone (a normal window stops
 * at ~500px); `width`/`height` are its viewport, in CSS pixels. Read at click
 * time, so the page is the one shown now.
 */
function openPhoneWindow() {
  const { w, h } = deviceSize("Phone");
  const opened = window.open(
    window.location.href,
    PHONE_WINDOW_NAME,
    `popup,width=${w},height=${h}`,
  );
  if (opened === null)
    throw new Error("The browser blocked the phone window pop-up");
  opened.focus();
}

/**
 * "Open phone window" in the view-options popover: this page at phone size
 * (the Phone device size), in a pop-up window of the same browser — so the
 * session and sign-ins carry over, and the app's phone layout is the real one
 * a narrow window gets. Absent inside the phone window itself.
 */
export function OpenPhoneWindowRow() {
  const isPhoneWindow = useIsPhoneWindow();
  if (isPhoneWindow) return null;
  return (
    <ControlPanel.Row
      icon={<Icon icon={phoneIcon} />}
      onSelect={openPhoneWindow}
      hint="A phone-sized window of this page, drawn as for a finger (Touch mode). The mouse still hovers: only a real phone shows what hover cannot reach."
    >
      Open phone window
    </ControlPanel.Row>
  );
}
