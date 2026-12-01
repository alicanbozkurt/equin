import {
  Core,
  type PluginDefinition,
} from "@plugins/framework/plugins/web-sdk/core";
import { TouchModeAttribute } from "./internal/input-mode";

export {
  isFingerPointer,
  setTouchMode,
  useHasMouse,
  useIsInstalledWindow,
  useIsPhone,
  useIsPhoneWindow,
  useIsTouch,
  useTouchMode,
} from "./internal/input-mode";

export default {
  description:
    "How the user points and how much room the window has, each answered once: useIsTouch() (a finger — coarse pointer, no hover — or Touch mode forcing it: On, Auto inside the phone window, Phone-sized while the window is under 768px), isFingerPointer(pointerType) (a touch, or a mouse while Touch mode forces touch: gestures read it at the press, so a laptop long-presses, holds-to-drag and swipes with the mouse), useIsPhone() (the whole window under 768px), useHasMouse() (the device's primary pointer is a mouse or trackpad — fine and hovering — whatever the width and Touch mode: a laptop's phone window has one, a real phone none), useIsInstalledWindow() (an installed app's own window: no browser Back, no browser edge swipe), with the matching Tailwind variants touch: and phone: in ui-kit's app.css. Touch mode (Auto / Phone-sized / On / Off, per browser: useTouchMode / setTouchMode) is stamped on <html> as data-touch-mode so the touch: variant follows it. The input-mode/no-raw-input-query lint rule sends every pointer / hover / viewport-width media query here.",
  contributions: [Core.Root({ component: TouchModeAttribute, scope: "page" })],
} satisfies PluginDefinition;
