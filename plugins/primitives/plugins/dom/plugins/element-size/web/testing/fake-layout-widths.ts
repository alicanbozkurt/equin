/**
 * Answer `layoutWidthPx` / `clientWidthPx` for the boxes a test names: every
 * element `widthOf` returns a number for reads that many layout px as its
 * computed `width` (border-box, no padding, border or scrollbar), so
 * `layoutWidthPx(el)` and `clientWidthPx(el)` both read it. Every other
 * element reads jsdom's own computed style. Returns the restore.
 *
 * jsdom lays nothing out, and a measure reads widths through the computed
 * style (never `offsetWidth`, which rounds each box on its own — see the
 * element-size lint `no-rounded-width-in-measure`), so this is what a test
 * of a fit decision fakes.
 */
export function fakeLayoutWidths(
  widthOf: (el: Element) => number | undefined,
): () => void {
  const real = window.getComputedStyle;
  window.getComputedStyle = function (el, pseudo) {
    const style = real.call(window, el, pseudo);
    const width = pseudo ? undefined : widthOf(el);
    if (width === undefined) return style;
    return new Proxy(style, {
      get: (target, key) => {
        if (key === "width") return `${String(width)}px`;
        if (key === "boxSizing") return "border-box";
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  };
  return () => {
    window.getComputedStyle = real;
  };
}
