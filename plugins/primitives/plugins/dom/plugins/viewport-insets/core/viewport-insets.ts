/**
 * Viewport insets: what covers the edges of the screen, as one concept.
 *
 * - **Safe areas** — the notch / Dynamic Island and the rounded corners (top,
 *   sides) and the home bar (bottom). Pure CSS: `env(safe-area-inset-*)`,
 *   non-zero only under `viewport-fit=cover` (set in web-core's index.html).
 * - **The on-screen keyboard** — read from `visualViewport`, published as
 *   {@link KEYBOARD_INSET_VAR} on its readers ({@link VIEWPORT_INSETS_CLASS})
 *   by this plugin's root.
 *
 * Both are published as CSS variables (declared in ui-kit's `app.css`, which
 * CSS cannot import from here; `web/__tests__/app-css-vars.test.ts`
 * fails when the two disagree):
 *
 * | Variable | Is |
 * |---|---|
 * | `--safe-top` / `--safe-right` / `--safe-left` / `--safe-bottom` | the safe areas |
 * | `--keyboard-inset` | the keyboard's height (0 while it is down) |
 * | `--inset-bottom` | what covers the bottom of the viewport: the larger of the home bar and the keyboard |
 * | `--dock-bottom` | the room a bar at the bottom of the app frame keeps: the home bar while the keyboard is down, 0 while it is up (the frame already ends at its top edge) |
 */

/** The keyboard's height, CSS px (0 while it is down). */
export const KEYBOARD_INSET_VAR = "--keyboard-inset";

/**
 * The class an element wears to read the keyboard-dependent variables
 * (`--keyboard-inset`, `--inset-bottom`, `--dock-bottom`) on ITSELF. They are
 * registered `inherits: false` and published only on `#root` and on elements
 * wearing this class: a custom property that inherits, changed on `<html>`,
 * restyles every element of the page (300–450 ms measured on an 18k-element
 * page) each time the keyboard opens or closes. `KeyboardDock` wears it; a
 * fixed element anchored to the bottom (a toast stack, a sheet) adds it.
 * The safe areas (`--safe-*`) never change and inherit from `:root`.
 */
export const VIEWPORT_INSETS_CLASS = "reads-viewport-insets";

/**
 * The classes of a box fixed to the viewport that stands in for the app frame
 * (`#root`) — solo mode's full-window tab: placed clear of the notch and the
 * sides, and ending at the keyboard's top edge, as `#root` is. It escapes
 * `#root`'s own box, so `#root`'s padding never reaches it. Declared in
 * app.css (`.viewport-frame`); it wears {@link VIEWPORT_INSETS_CLASS} to read
 * the keyboard on itself.
 */
export const VIEWPORT_FRAME_CLASS = `${VIEWPORT_INSETS_CLASS} viewport-frame`;

/** Every variable the insets publish, for the app.css agreement test. */
export const VIEWPORT_INSET_VARS = [
  "--safe-top",
  "--safe-right",
  "--safe-bottom",
  "--safe-left",
  KEYBOARD_INSET_VAR,
  "--inset-bottom",
  "--dock-bottom",
] as const;

/** The rule that publishes the keyboard's height on its readers. */
export function keyboardInsetRule(px: number): string {
  return `#root, .${VIEWPORT_INSETS_CLASS} { ${KEYBOARD_INSET_VAR}: ${px}px; }`;
}

/**
 * The height a simulated keyboard takes: an iPhone's (390×844) portrait
 * keyboard with its suggestion bar.
 */
export const SIMULATED_KEYBOARD_HEIGHT = 336;

/**
 * The least a keyboard covers, CSS px. Below it, a gap between the layout and
 * the visual viewport is rounding (a fractional `visualViewport.height` under
 * pinch zoom), not a keyboard. An iPad's shortcut bar alone (a hardware
 * keyboard attached) is about 55px and does count: it covers controls too.
 */
export const MIN_KEYBOARD_HEIGHT = 40;

/**
 * How much of the bottom of the layout viewport the on-screen keyboard keeps
 * out of sight, in CSS px, from what `visualViewport` reports — so `#root`,
 * shortened by it, ends at the visible bottom edge.
 *
 * iOS Safari (and Chrome Android by default, `interactive-widget=resizes-visual`)
 * keep the layout viewport whole when the keyboard opens and shrink the visual
 * viewport by the keyboard. Whether a keyboard is up is read in screen space,
 * `layoutHeight − visualHeight × scale`, so pinch zoom alone is not one. When
 * it is, the inset is what lies below the visible band,
 * `layoutHeight − (offsetTop + visualHeight)`: iOS may have panned the visual
 * viewport down to the focused field (`offsetTop > 0`), and the frame must end
 * where the user sees the keyboard's top edge, not `offsetTop` px under it.
 *
 * Where the browser resizes the layout viewport itself (`resizes-content`,
 * Chrome Android with our meta), the two shrink together and the answer is 0:
 * the frame, sized by `height: 100%`, already ends at the keyboard.
 */
export function keyboardInsetOf(input: {
  /** `document.documentElement.clientHeight`: the layout viewport. */
  layoutHeight: number;
  /** `visualViewport.height`. */
  visualHeight: number;
  /** `visualViewport.offsetTop`: how far the visible band is panned down. */
  offsetTop: number;
  /** `visualViewport.scale` (pinch zoom). */
  scale: number;
}): number {
  const keyboard = input.layoutHeight - input.visualHeight * input.scale;
  if (keyboard < MIN_KEYBOARD_HEIGHT) return 0;
  const hidden = input.layoutHeight - (input.offsetTop + input.visualHeight);
  return hidden > 0 ? Math.round(hidden) : 0;
}
