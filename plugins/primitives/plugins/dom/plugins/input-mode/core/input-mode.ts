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
 * A viewport narrower than this, in CSS pixels, is a phone's — Tailwind's
 * `md` breakpoint (48rem), so `phone:` and `md:` meet with no gap between
 * them, even at a fractional width (browser zoom).
 */
export const PHONE_WIDTH = 768;

/** The viewport is a phone's: narrower than {@link PHONE_WIDTH}. */
export const PHONE_QUERY = `(width < ${PHONE_WIDTH}px)`;

/**
 * The Touch mode override, stamped on `<html>` (absent: Auto — the device
 * decides). `on` forces touch on a laptop (to test the touch layout without a
 * phone); `off` forces mouse behaviour on a touch device.
 */
export const TOUCH_MODE_ATTRIBUTE = "data-touch-mode";

/** What the user picked for Touch mode: let the device decide, or force it. */
export const TOUCH_MODES = ["auto", "on", "off"] as const;
export type TouchMode = (typeof TOUCH_MODES)[number];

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
 * it, Touch mode Auto means touch: the window stands in for a phone.
 */
export const PHONE_WINDOW_NAME = "equin-phone";

/**
 * What the page is pointing with, from what the device says and what the user
 * forced: `on` / `off` win; Auto is the device's answer, or touch inside the
 * phone window.
 */
export function resolveTouch(input: {
  mode: TouchMode;
  deviceTouch: boolean;
  phoneWindow: boolean;
}): boolean {
  if (input.mode === "on") return true;
  if (input.mode === "off") return false;
  return input.deviceTouch || input.phoneWindow;
}

/**
 * The value {@link TOUCH_MODE_ATTRIBUTE} carries: what CSS cannot know by
 * itself (the user's pick, and that this is the phone window), or `undefined`
 * when the device's media query alone decides.
 */
export function forcedTouchMode(input: {
  mode: TouchMode;
  phoneWindow: boolean;
}): "on" | "off" | undefined {
  if (input.mode !== "auto") return input.mode;
  return input.phoneWindow ? "on" : undefined;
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
