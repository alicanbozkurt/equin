// The solid silhouette of a painting: what of it is at least as opaque as the
// hit mask's threshold. The hover light is cut from it (`buildings.ts`) and
// snow settles along its top (`snow-cap.ts`).

import { MASK_A } from "./hit-mask";

/**
 * A canvas filter that keeps what of a painting is at least as opaque as the
 * hit mask's threshold — a steep alpha ramp round it, so the edge stays
 * antialiased. An SVG filter the 2D context references by id; made once.
 */
let silFilter: string | null = null;
export function silhouetteFilter(): string {
  if (silFilter) return silFilter;
  const NS = "http://www.w3.org/2000/svg";
  const SLOPE = 14;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.setAttribute("aria-hidden", "true");
  svg.style.position = "absolute";
  const filter = document.createElementNS(NS, "filter");
  filter.id = "isle-building-silhouette";
  filter.setAttribute("x", "0");
  filter.setAttribute("y", "0");
  filter.setAttribute("width", "100%");
  filter.setAttribute("height", "100%");
  filter.setAttribute("color-interpolation-filters", "sRGB");
  const transfer = document.createElementNS(NS, "feComponentTransfer");
  const alpha = document.createElementNS(NS, "feFuncA");
  alpha.setAttribute("type", "linear");
  alpha.setAttribute("slope", String(SLOPE));
  alpha.setAttribute("intercept", (0.5 - (SLOPE * MASK_A) / 255).toFixed(3));
  transfer.appendChild(alpha);
  filter.appendChild(transfer);
  svg.appendChild(filter);
  document.body.appendChild(svg);
  silFilter = `url(#${filter.id})`;
  return silFilter;
}
