import { createContext, useContext, type ComponentType } from "react";
import type { Audience } from "@plugins/audience/core";
import {
  defineRenderSlot,
  type RenderSlot,
  type RenderSlotConfig,
  type SlotItemAttrsFn,
} from "@plugins/primitives/plugins/slot-render/web";
import { CHROME_ACTION_ATTR, CHROME_PHONE_ATTR } from "../../core";

/**
 * Whether an action is under way, as an external store: `isPromoted()` read
 * now, `subscribe` told on every change. A store, not a hook, so a host reads
 * every action's through one fixed `useSyncExternalStore` (a hook carried as
 * a value is a call the React Compiler cannot compile).
 */
export interface Promotion {
  subscribe: (listener: () => void) => () => void;
  isPromoted: () => boolean;
}

/**
 * Where a phone puts a chrome action. Omitted: a row of its region's phone
 * home (the sheet its owner opens from the ⋯ — the action bar's More, the
 * launcher's Apps).
 *
 * - `"own-action"`: not drawn again, because the phone already offers it as
 *   one of the ⋯'s own actions (Wish; the launcher's home line, which the
 *   home app's tile in the Apps grid stands for).
 * - `"fan"`: its own entry in the ⋯ menu, beside the bubbles, while it renders
 *   (Back to <app>: the step taken most often, one tap away).
 * - `{ promoted }`: in the ⋯ menu while it reads true, a row of the region's
 *   phone home otherwise (music while it plays). Say only whether it is under
 *   way: the phone moves it only where nothing it opened is torn down.
 *
 * There is no `"hidden"`: a chrome action a phone cannot reach has no
 * spelling.
 */
export type PhonePlacement = "own-action" | "fan" | { promoted: Promotion };

/**
 * One action of a chrome region: drawn by the region's desktop host in
 * whatever form it uses, and by its phone home as a labelled row (its `row`
 * form — `IconButton` and `PanelActionRow` offer it).
 *
 * It renders `null` while it is not offered (Back to <app> with nowhere to
 * go back to) — the same rule on both frames, evaluated where it is drawn, so
 * it answers for the tab set it is drawn in.
 */
export interface ChromeAction {
  /**
   * Renders the action. It never says where it is: a host that has something
   * to close once the action ran (a popover, a sheet, the ⋯ menu) provides
   * {@link ChromeDismiss}.
   */
  component: ComponentType;
  /**
   * Who it is for: `"developer"` keeps it out until Developer mode is on (the
   * host gates it with `ForAudience` and draws the developer mark). Omitted:
   * everyone.
   */
  audience?: Audience;
  /** Where a phone puts it; see {@link PhonePlacement}. */
  phone?: PhonePlacement;
}

/** The slots made by {@link defineChromeRegion}: the phone audit's set. */
const regions = new Set<RenderSlot<ChromeAction>>();

/**
 * A region of chrome actions — one piece of desktop chrome (the action bar,
 * the chips beside it, the launcher's lines) as a render slot of
 * {@link ChromeAction}s, ordered by its jsonc like any `defineRenderSlot`.
 *
 * The region's OWNER draws it twice: on desktop however it likes, and on a
 * phone through `apps-core/phone-actions`' `PhoneRegionRows` (in a sheet it
 * opens from the ⋯) and `PhoneRegionEntries` (the ⋯ menu itself). An action's
 * contributor writes no phone code — at most a `phone` placement. So a new
 * action reaches a phone by construction; the hole left is a host that
 * hand-writes an action instead of declaring it here, which the phone audit's
 * parity pass looks for.
 *
 * Every action a region draws carries `data-chrome-action="<slot>:<id>"` (and
 * `data-chrome-phone` = its placement) on its box, on both frames: what the
 * parity pass compares.
 */
export function defineChromeRegion(
  config?: RenderSlotConfig<ChromeAction>,
): RenderSlot<ChromeAction> {
  const slot = defineRenderSlot<ChromeAction>(config);
  regions.add(slot);
  return slot;
}

function placementName(phone: PhonePlacement | undefined): string {
  if (phone === undefined) return "row";
  if (typeof phone === "string") return phone;
  return "promoted";
}

/** Whether a plugin has declared `slot` yet (web-sdk derives its id then). */
function isDeclared(slot: RenderSlot<ChromeAction>): boolean {
  const declared = slot as unknown as { _pluginId?: string; _key?: string };
  return declared._pluginId !== undefined && declared._key !== undefined;
}

/**
 * Stamps every chrome action's box (`SlotRender.ItemAttrs`): its region and
 * id, and its phone placement. A region's slot id is read at render time
 * (a slot has no id until its plugin declares it).
 */
export const stampChromeAction: SlotItemAttrsFn = ({
  slotId,
  contribution,
}) => {
  for (const region of regions) {
    // A region whose module was evaluated before its plugin declared it (a
    // load wave's imports resolve before the wave registers) has no id yet —
    // reading it throws — and no item of it can be rendering: skip it.
    if (!isDeclared(region)) continue;
    if (region.id !== slotId) continue;
    const action = contribution as unknown as ChromeAction & { id: string };
    return {
      [CHROME_ACTION_ATTR]: `${slotId}:${action.id}`,
      [CHROME_PHONE_ATTR]: placementName(action.phone),
    };
  }
  return null;
};

/**
 * What a chrome action calls once it ran, to close what it was drawn in (the
 * launcher's popover, the Apps sheet, the ⋯ menu). A host drawing a region
 * inside something closable provides it; with none (a bar's strip) there is
 * nothing to close.
 */
const ChromeDismissContext = createContext<() => void>(() => {});

export const ChromeDismiss = ChromeDismissContext.Provider;

/** The host's close, for a chrome action to call after it ran. */
export function useChromeDismiss(): () => void {
  return useContext(ChromeDismissContext);
}
