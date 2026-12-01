/**
 * The two questions a phone raises, each answered once, here:
 *
 * - **How is the user pointing?** `touch`: the primary pointer is a finger —
 *   coarse, and it cannot hover. A tablet is touch; a touch laptop is not (its
 *   primary pointer, the trackpad, hovers).
 * - **How much room is there for the whole window?** `phone`: the viewport is
 *   narrower than {@link PHONE_WIDTH}. A component sizing ITSELF reads
 *   its own box (container queries, `useElementSize`), never this.
 *
 * The two are independent: a tablet is touch and not phone, a narrow desktop
 * window is phone and not touch.
 *
 * `ui-kit`'s `app.css` spells both queries again in its `touch:` / `phone:`
 * variants (CSS cannot import them); `ui-kit/web/__tests__/input-mode-variants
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

/** The viewport is a phone's: narrower than {@link PHONE_WIDTH}. */
export const PHONE_QUERY = `(width < ${PHONE_WIDTH}px)`;

/**
 * The Touch mode override, stamped on `<html>` (absent: the device decides).
 * `on` forces touch on a laptop (to test the touch layout without a phone);
 * `off` forces mouse behaviour on a touch device.
 */
export const TOUCH_MODE_ATTRIBUTE = "data-touch-mode";

/**
 * What the user picked for Touch mode:
 *
 * - `auto` — the device decides (touch inside the phone window).
 * - `phone` — touch while this window is phone-sized (under
 *   {@link PHONE_WIDTH}), or is the phone window: a laptop tab narrowed to a
 *   phone's width gets finger controls, every wider window keeps the mouse.
 * - `on` — touch in every window.
 * - `off` — never touch, even on a touch device.
 */
export const TOUCH_MODES = ["auto", "phone", "on", "off"] as const;
export type TouchMode = (typeof TOUCH_MODES)[number];

/** What decides touch beyond the device's own answer: the user's pick, and
 *  what this window is. */
export interface TouchWindow {
  mode: TouchMode;
  /** This page is the phone window (`phone-window`'s pop-up). */
  phoneWindow: boolean;
  /** The window is phone-sized ({@link PHONE_QUERY}). */
  phoneSized: boolean;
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
 * The phone window's browsing-context name (`phone-window` opens it). Inside
 * it, Touch mode Auto (and Phone-sized) means touch: the window stands in for
 * a phone.
 */
export const PHONE_WINDOW_NAME = "equin-phone";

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
    case "phone":
      return input.phoneWindow || input.phoneSized ? "on" : undefined;
    case "auto":
      return input.phoneWindow ? "on" : undefined;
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
