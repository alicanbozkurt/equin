/**
 * The two questions a phone raises, each answered once, here:
 *
 * - **How is the user pointing?** `touch`: the primary pointer is a finger —
 *   coarse, and it cannot hover. A tablet is touch; a touch laptop is not (its
 *   primary pointer, the trackpad, hovers).
 * - **Is the page drawn as a phone's?** `phone`: on a device with no mouse,
 *   a viewport narrower than {@link PHONE_WIDTH}; anywhere, a tab whose
 *   Mobile view is on ({@link MOBILE_VIEW_ATTRIBUTE}). A desktop window
 *   narrowed by hand stays a desktop's: the phone layout there is an explicit
 *   choice, never a side effect of the window's width. A component sizing
 *   ITSELF reads its own box (container queries, `useElementSize`), never
 *   this.
 *
 * The two are independent: a tablet is touch and not phone; a desktop tab in
 * Mobile view is phone, and touch only through Touch mode (Auto there means
 * touch).
 *
 * `ui-kit`'s `app.css` spells both again in its `touch:` / `phone:` variants
 * (CSS cannot import them); `ui-kit/web/__tests__/input-mode-variants
 * .test.ts` fails when the two disagree.
 */

/** The primary pointer is a finger: it is coarse and cannot hover. */
export const TOUCH_QUERY = "(hover: none) and (pointer: coarse)";

/**
 * The device's primary pointer is a mouse or a trackpad: precise, and it
 * hovers — a laptop, a desktop, a touch laptop (its trackpad) — whatever the
 * window's size and whatever Touch mode forces (Touch mode changes what the
 * app draws, never what the browser reports). A phone's primary pointer is
 * the finger, even with a stylus or a Bluetooth mouse paired. For desktop
 * tools that should stay on a laptop testing the phone layout (the floating
 * action bar, its element picker), never for how the user is pointing right
 * now (that is {@link TOUCH_QUERY}, which Touch mode overrides).
 */
export const MOUSE_QUERY = "(pointer: fine) and (hover: hover)";

/**
 * A viewport narrower than this, in CSS pixels, is a phone's — Tailwind's
 * `md` breakpoint (48rem), so `phone:` and `md:` meet with no gap between
 * them, even at a fractional width (browser zoom).
 */
export const PHONE_WIDTH = 768;

/**
 * The window is a real phone's: narrower than {@link PHONE_WIDTH} on a
 * device with no mouse ({@link MOUSE_QUERY} false). A desktop window as
 * narrow is not: there the phone layout is Mobile view's, chosen
 * ({@link MOBILE_VIEW_ATTRIBUTE}).
 */
export const PHONE_QUERY = `(width < ${PHONE_WIDTH}px) and (not (${MOUSE_QUERY}))`;

/**
 * This tab's Mobile view, stamped on `<html>`: `on` draws the page as a
 * phone's whatever the window's width (`phone:`, `useIsPhone()`), `off` leaves
 * it to {@link PHONE_QUERY}. Stamped once the page has booted, so its
 * presence also says the page answers {@link MOBILE_VIEW_EVENT} (the browser
 * extension reads it to show its switch).
 */
export const MOBILE_VIEW_ATTRIBUTE = "data-mobile-view";

/**
 * The event that sets this tab's Mobile view from outside the page's code —
 * the browser extension, which also sizes the window: a `CustomEvent` on
 * `window` whose `detail` is `"on"` or `"off"`.
 */
export const MOBILE_VIEW_EVENT = "equin:mobile-view";

/**
 * The Touch mode override, stamped on `<html>` (absent: the device decides).
 * `on` forces touch on a laptop (to test the touch layout without a phone);
 * `off` forces mouse behaviour on a touch device.
 */
export const TOUCH_MODE_ATTRIBUTE = "data-touch-mode";

/**
 * What the user picked for Touch mode:
 *
 * - `auto` — the device decides; a tab in Mobile view is touch (it stands in
 *   for a phone).
 * - `on` — touch in every window.
 * - `off` — never touch, even on a touch device or in Mobile view.
 */
export const TOUCH_MODES = ["auto", "on", "off"] as const;
export type TouchMode = (typeof TOUCH_MODES)[number];

/** What decides touch beyond the device's own answer: the user's pick, and
 *  this tab's Mobile view. */
export interface TouchWindow {
  mode: TouchMode;
  /** This tab's Mobile view is on ({@link MOBILE_VIEW_ATTRIBUTE}). */
  mobileView: boolean;
}

/**
 * The page runs as an installed app — its own window, no browser chrome
 * (`display: standalone` or `fullscreen` in its manifest, or added to an
 * iPhone's home screen). Such a window has no browser Back and no browser
 * edge swipe: the page must offer them itself.
 */
export const INSTALLED_WINDOW_QUERY =
  "(display-mode: standalone), (display-mode: fullscreen)";

/**
 * What this window forces, over the device: `on` / `off`, or `undefined` when
 * the device decides. The one reading of Touch mode — {@link resolveTouch},
 * the `<html>` stamp ({@link TOUCH_MODE_ATTRIBUTE}) and whether a mouse press
 * counts as a finger's all derive from it.
 */
export function forcedTouchMode(input: TouchWindow): "on" | "off" | undefined {
  switch (input.mode) {
    case "on":
    case "off":
      return input.mode;
    case "auto":
      return input.mobileView ? "on" : undefined;
  }
}

/**
 * What the page is pointing with: what this window forces
 * ({@link forcedTouchMode}), else the device's answer.
 */
export function resolveTouch(
  input: TouchWindow & { deviceTouch: boolean },
): boolean {
  const forced = forcedTouchMode(input);
  return forced === undefined ? input.deviceTouch : forced === "on";
}

/**
 * A CSS rule that applies `declarations` to the elements `selector` matches
 * only while the page is touch — the device's {@link TOUCH_QUERY} unless Touch
 * mode is `off`, or Touch mode `on` — the same condition as ui-kit's `touch:`
 * variant, for CSS written as text (the theme engine's touch token values).
 * The element itself counts as well as its descendants, so a `:root` selector
 * matches `<html>`. Adds no specificity to `selector`'s.
 */
export function touchRule(selector: string, declarations: string): string {
  const notOff = `:root:not([${TOUCH_MODE_ATTRIBUTE}="off"])`;
  const on = `[${TOUCH_MODE_ATTRIBUTE}="on"]`;
  const body = (condition: string) =>
    `:where(${selector}):where(${condition}, ${condition} *) {\n${declarations}\n}`;
  return `@media ${TOUCH_QUERY} {\n${body(notOff)}\n}\n${body(on)}`;
}
