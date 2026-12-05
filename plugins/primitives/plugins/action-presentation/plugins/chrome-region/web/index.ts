import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { SlotRender } from "@plugins/primitives/plugins/slot-render/web";
import { stampChromeAction } from "./internal/chrome-region";

export {
  ChromeDismiss,
  defineChromeRegion,
  useChromeDismiss,
  type ChromeAction,
  type PhonePlacement,
  type Promotion,
} from "./internal/chrome-region";

export default {
  description:
    "Chrome regions: defineChromeRegion makes a piece of desktop chrome (the action bar, the chips beside it, the launcher's lines) a render slot of ChromeActions — drawn by its owner on desktop as it likes and on a phone through phone-actions' region renderers, each action saying at most where a phone puts it (a row of its region's sheet, its own ⋯ entry, the ⋯ only while under way, or already one of the ⋯'s own). ChromeDismiss / useChromeDismiss: what an action calls to close what it was drawn in. Every action's box is stamped data-chrome-action (its region and id) and data-chrome-phone (its placement) for the phone audit's parity pass; core holds the attribute names.",
  contributions: [SlotRender.ItemAttrs({ attrs: stampChromeAction })],
} satisfies PluginDefinition;
