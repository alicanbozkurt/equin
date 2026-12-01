import {
  Core,
  type PluginDefinition,
} from "@plugins/framework/plugins/web-sdk/core";
import { TouchModeAttribute } from "./internal/input-mode";

export {
  setTouchMode,
  useIsInstalledWindow,
  useIsPhone,
  useIsPhoneWindow,
  useIsTouch,
  useTouchMode,
} from "./internal/input-mode";

export default {
  description:
    "How the user points and how much room the window has, each answered once: useIsTouch() (a finger — coarse pointer, no hover — or Touch mode forced on, or Auto inside the phone window) and useIsPhone() (the whole window under 768px), useIsInstalledWindow() (an installed app's own window: no browser Back, no browser edge swipe), with the matching Tailwind variants touch: and phone: in ui-kit's app.css. Touch mode (Auto / On / Off, per browser: useTouchMode / setTouchMode) is stamped on <html> as data-touch-mode so the touch: variant follows it. The input-mode/no-raw-input-query lint rule sends every pointer / hover / viewport-width media query here.",
  contributions: [Core.Root({ component: TouchModeAttribute, scope: "page" })],
} satisfies PluginDefinition;
