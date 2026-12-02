import {
  Core,
  type PluginDefinition,
} from "@plugins/framework/plugins/web-sdk/core";
import { KeyboardInsetVar } from "./internal/keyboard-inset";

export {
  setKeyboardSimulation,
  useKeyboardInset,
  useKeyboardSimulation,
} from "./internal/keyboard-inset";
export {
  useBottomReserve,
  useReserveBottom,
  type BottomReserver,
  type BottomReserveScope,
} from "./internal/bottom-reserve";
export { VIEWPORT_FRAME_CLASS, VIEWPORT_INSETS_CLASS } from "../core";
export {
  KeyboardDock,
  type KeyboardDockProps,
} from "./components/keyboard-dock";

export default {
  description:
    "Viewport insets as one concept: the safe areas (notch, rounded corners, home bar — the safe-area env() insets under viewport-fit=cover) and the on-screen keyboard (one visualViewport subscription, published as --keyboard-inset through an adopted stylesheet on #root and on elements wearing VIEWPORT_INSETS_CLASS, never on <html>), as CSS variables (--safe-top/right/bottom/left, --keyboard-inset, --inset-bottom, --dock-bottom; declared in ui-kit's app.css) so #root pads the safe areas and ends at the keyboard's top edge. KeyboardDock keeps a composer or toolbar just above the keyboard and clear of the home bar (in a column's flow, or floating); useKeyboardInset() for a JS reader. useReserveBottom(kind, px) / useBottomReserve(scope): a surface standing on the bottom edge (a bottom sheet) or a control floating over it (the phone action button) reserves what it covers; a floating control rests above the surfaces, and a bottom-anchored stack (the toasts) above both, without naming them. A simulated keyboard (useKeyboardSimulation / setKeyboardSimulation, per browser) stands in for one on a laptop or in headless tests. The viewport-insets/no-raw-viewport-inset lint sends visualViewport and the safe-area env() insets here.",
  contributions: [Core.Root({ component: KeyboardInsetVar, scope: "page" })],
} satisfies PluginDefinition;
