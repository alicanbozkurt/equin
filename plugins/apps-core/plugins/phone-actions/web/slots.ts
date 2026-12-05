import type { ComponentType } from "react";
import type { IconRef } from "@plugins/ui/plugins/icons/core";
import type { AppRef } from "@plugins/primitives/plugins/pane/core";
import type { HintTarget } from "@plugins/hints/core";
import { defineRenderSlot } from "@plugins/primitives/plugins/slot-render/web";

/** What a sub-action's sheet is handed. */
export interface PhoneActionSheetProps {
  /** Close the sheet (the button comes back). */
  close: () => void;
}

/**
 * An action's open state when it lives outside the button: the sheet is open
 * while `isOpen()` says so, picking the bubble calls `setOpen(true)` and
 * dismissing the sheet `setOpen(false)`. So code that opens the same thing on
 * every surface (Wish's `openWish`, whose desktop form is the toolbar popover)
 * opens the sheet on a phone without knowing the button exists.
 *
 * Open only while drawn: the button calls `present()` for as long as it would
 * show the sheet when open (not while the button is hidden, nor on a `held`
 * button until the user held it and picked this action) and releases it when
 * it stops. The owner refuses an outside open while nothing presents it and
 * closes once the last presenter is gone, so the state "open, but nowhere to
 * be seen" — which would pop the sheet up later, in another app — cannot be
 * held.
 */
export interface PhoneActionOpenState {
  subscribe: (listener: () => void) => () => void;
  isOpen: () => boolean;
  setOpen: (open: boolean) => void;
  /** The button draws this sheet whenever it is open, until the release. */
  present: () => () => void;
}

interface PhoneActionFields {
  id: string;
  /** The bubble's label, and the sheet's accessible title. */
  label: string;
  /** The bubble's glyph. */
  icon: IconRef;
  /**
   * The sheet's body, drawn in a bottom sheet the button owns (its grabber,
   * its scrim, its slide). The body draws only what it is for — the app
   * grid, the wish composer.
   */
  component: ComponentType<PhoneActionSheetProps>;
  /**
   * The app this action belongs to: offered only while that app is the
   * focused one (Keyboard Party's Party settings). Omitted: offered in every
   * app (Apps, Wish).
   */
  app?: AppRef;
  /**
   * Hint anchors that, on a phone, point at the button: the desktop control
   * this action stands in for is not drawn there (the launcher, the action
   * bar), so a tip or a tour step on it lands on the ⋯ instead of waiting
   * for an element a phone never shows.
   */
  anchors?: readonly HintTarget[];
}

export type PhoneActionContribution = PhoneActionFields &
  (
    | {
        perTabSet?: false;
        /**
         * Where the sheet's open state lives, when something besides the
         * bubble opens it. Omitted: the button keeps it (only the bubble
         * opens the sheet).
         */
        open?: PhoneActionOpenState;
      }
    | {
        /**
         * The action acts on the tab set it is drawn in (Apps switches that
         * set's apps). An embedded tab set (an `AppEmbed`, the demo) under
         * the one drawing the button offers its own beside it, named by the
         * embed's `label` ("Demo Apps" after "Apps"), its sheet drawn in the
         * embed. Its sheet opens from its bubble only: the open state an
         * outside opener would reach has one sheet, not one per tab set.
         */
        perTabSet: true;
        open?: never;
      }
  );

/** A mark drawn at the button's corner; see `PhoneActions.Badge`. */
export interface PhoneBadgeContribution {
  /**
   * The mark, drawn over the button's top-end corner, not interactive (a
   * press goes to the button). Mounted for as long as the button is, so it
   * may hold the probes its state needs; it renders `null` when it has
   * nothing to say.
   */
  component: ComponentType;
}

/**
 * Entries that come and go in the menu, at their place in its order: renders
 * the entries this contribution offers right now, each one a
 * `PhoneMenuEntry`, and nothing while it offers none. Mounted for as long as
 * the button is drawn, open or not, so it may run the hooks that decide — and
 * an entry's own state (a popover it opened) outlives the menu closing. A
 * chrome region's owner contributes its `PhoneRegionEntries` here.
 */
export interface PhoneEntriesContribution {
  id: string;
  kind: "entries";
  component: ComponentType;
}

/** One item of the ⋯ menu: a bubble opening its sheet, or live entries. */
export type PhoneFanContribution =
  PhoneActionContribution | PhoneEntriesContribution;

/** Whether a menu item is live entries rather than a sheet's bubble. */
export function isPhoneEntries<T extends object>(
  item: T,
): item is Extract<T, { kind: "entries" }> {
  return "kind" in item && item.kind === "entries";
}

/**
 * The phone action button's menu, fanned out from it in this slot's order
 * (`config/apps-core/phone-actions/action.jsonc`), nearest the ⋯ first: each
 * item is a labelled bubble that opens its own bottom sheet
 * (`PhoneActionContribution`), or live entries drawn as themselves while they
 * are offered (`PhoneEntriesContribution`: Back to <app>, Reload, music
 * playing). One ordered list, so an entry can sit nearest the thumb. The
 * button names no contributor.
 *
 * `Badge` — what the button carries at its corner: what the desktop chrome a
 * phone does not draw would show (the health report's dot). In slot order,
 * side by side.
 */
export const PhoneActions = {
  Action: defineRenderSlot<PhoneFanContribution>({
    docLabel: (p) => (isPhoneEntries(p) ? "Entries" : p.label),
    layout: "items",
  }),
  Badge: defineRenderSlot<PhoneBadgeContribution>({
    docLabel: () => "Badge",
  }),
};
