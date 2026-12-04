/**
 * The first RING layer of a `box-shadow` value: a layer that is not `inset`,
 * has no blur and a positive spread (`0 0 0 1px <colour>`) — a hard line
 * painted OUTSIDE the box, where a clipping ancestor or an opaque sticky
 * sibling cuts it. `undefined` when the value holds none.
 *
 * Only layers written with plain lengths are read: a `var()` / `calc()`
 * length (or a whole-value `var(--shadow-sm)`) is not resolved, so it passes.
 */
export function ringLayerOf(value: string): string | undefined {
  for (const layer of splitLayers(value)) {
    const outside = layer.replace(/\([^()]*(\([^()]*\)[^()]*)*\)/g, "()");
    const words = outside.trim().split(/\s+/);
    if (words.includes("inset")) continue;
    const lengths = words
      .map((w) => /^(-?\d*\.?\d+)(px|rem|em)?$/.exec(w))
      .filter((m) => m !== null)
      .map((m) => Number(m[1]));
    // offset-x offset-y blur spread
    if (lengths.length === 4 && lengths[2] === 0 && lengths[3]! > 0)
      return layer.trim();
  }
  return undefined;
}

/** A shadow list's layers: split on the commas outside every parenthesis. */
function splitLayers(value: string): string[] {
  const layers: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      layers.push(value.slice(start, i));
      start = i + 1;
    }
  }
  layers.push(value.slice(start));
  return layers;
}
