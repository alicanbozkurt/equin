import { revealElement, type RevealOptions } from "./use-reveal-on-active";

/**
 * The computed properties that decide where a textarea's text wraps and how
 * tall each line is — copied onto the mirror so its marker lands exactly where
 * the textarea draws the selection.
 */
const MIRRORED = [
  "boxSizing",
  "width",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "borderStyle",
  "fontFamily",
  "fontSize",
  "fontStyle",
  "fontVariant",
  "fontWeight",
  "fontStretch",
  "fontFeatureSettings",
  "fontKerning",
  "letterSpacing",
  "wordSpacing",
  "lineHeight",
  "textIndent",
  "textTransform",
  "tabSize",
  "direction",
  "whiteSpace",
  "wordBreak",
  "overflowWrap",
] as const;

/**
 * Reveal a textarea's current SELECTION, not its whole box.
 *
 * A textarea that grows with its content (a code block) can be taller than the
 * screen; revealing the element scrolls to its edge even when the caret is
 * already in view. This lays an invisible mirror of the textarea over it — same
 * box, same text metrics — with a marker spanning the selection, and reveals the
 * marker through {@link revealElement}, so the page moves only when the
 * selection itself is off screen, and by no more than it takes.
 */
export function revealTextareaSelection(
  ta: HTMLTextAreaElement,
  opts?: RevealOptions,
): void {
  const parent = ta.parentElement;
  if (!parent) {
    revealElement(ta, opts);
    return;
  }
  const style = getComputedStyle(ta);
  const mirror = document.createElement("div");
  mirror.setAttribute("aria-hidden", "true");
  for (const prop of MIRRORED) mirror.style[prop] = style[prop];
  // A sibling of the textarea shares its offsetParent, so its offsets place
  // the mirror on the textarea's own box — and under the same scrollers, which
  // are the ones the reveal has to move.
  Object.assign(mirror.style, {
    position: "absolute",
    top: `${ta.offsetTop - ta.scrollTop}px`,
    left: `${ta.offsetLeft - ta.scrollLeft}px`,
    height: "auto",
    margin: "0",
    borderColor: "transparent",
    visibility: "hidden",
    pointerEvents: "none",
    overflow: "visible",
  });
  // A textarea always wraps (a <div> would collapse its whitespace).
  if (style.whiteSpace === "normal") mirror.style.whiteSpace = "pre-wrap";
  const { value, selectionStart, selectionEnd } = ta;
  const marker = document.createElement("span");
  // A caret has no width; a zero-width space gives it its line's height.
  marker.textContent =
    selectionEnd > selectionStart
      ? value.slice(selectionStart, selectionEnd)
      : "​";
  mirror.append(value.slice(0, selectionStart), marker);
  parent.append(mirror);
  try {
    revealElement(marker, opts);
  } finally {
    mirror.remove();
  }
}
