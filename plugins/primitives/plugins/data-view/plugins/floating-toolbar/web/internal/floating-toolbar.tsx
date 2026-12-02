import type { ReactNode } from "react";
import { spaceLength } from "@plugins/primitives/plugins/css/plugins/space-ramp/core";
import type {
  ToolbarArrangement,
  ToolbarParts,
} from "@plugins/primitives/plugins/data-view/core";
import { PillsToolbar } from "@plugins/primitives/plugins/data-view/web";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { OverlayInteractive } from "@plugins/primitives/plugins/css/plugins/overlay/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Surface } from "@plugins/primitives/plugins/css/plugins/surface/web";

/** The gap between a pill and the surface's edges (and the aside). */
const GUTTER = "md";

/**
 * The DataView's own two-pill toolbar (`PillsToolbar`), floated over the view:
 * [title + views] top-left, past the surface's aside, and [search · controls
 * · actions | create] top-right. The band between them is the host's
 * click-through layer, so the view (a map) stays reachable around the pills;
 * each pill opts back into pointer events.
 *
 * On a phone it is one search pill across the top instead (below).
 */
function FloatingToolbar(parts: ToolbarParts): ReactNode {
  const { asideInset } = parts;
  if (parts.phone) return <PhoneSearchPill {...parts} />;

  // At the surface's top-right corner the band (the host's, around this row)
  // reserves the global floating bar's room and anchors it, so the bar is
  // centred on the band's line, level with the pills.
  const gutter = spaceLength(GUTTER);
  return (
    <PillsToolbar
      {...parts}
      overlay
      className="py-md pr-md"
      // The left pill starts one gutter past the aside's floating card.
      style={{ paddingLeft: `calc(${asideInset} + ${gutter})` }}
    />
  );
}

/**
 * The phone form: the search IS the toolbar — one round pill across the top
 * of the view, the field filling it, then the surface's actions and its
 * controls folded behind one trigger; the quick filters on a row under it.
 * The views are the surface's own business here (a floating surface lists
 * them in its aside, or has one).
 */
function PhoneSearchPill(parts: ToolbarParts): ReactNode {
  const { search, actions, foldedControls, creators, quickFilters } = parts;
  return (
    <Stack gap="sm" className="p-md">
      <OverlayInteractive>
        <Surface level="float" className="rounded-full p-2xs">
          <Line className="gap-2xs">
            {/* The field fills a finger-tall cell: the whole pill's height
                is where a tap lands in it. */}
            <Fill>
              <div className="h-11">{search}</div>
            </Fill>
            {/* eslint-disable-next-line row-actions/no-raw-actions-slot -- surface-level toolbar actions, one per DataView, not a per-row cluster */}
            {actions}
            {foldedControls}
            {creators}
          </Line>
        </Surface>
      </OverlayInteractive>
      {quickFilters === null ? null : (
        <OverlayInteractive>{quickFilters}</OverlayInteractive>
      )}
    </Stack>
  );
}

/** The floating arrangement — pass as `<DataView toolbar={floatingToolbar}>`. */
export const floatingToolbar: ToolbarArrangement = {
  id: "floating",
  forms: { search: "filled", controls: "ghost", creators: "labelled" },
  component: FloatingToolbar,
  overlay: true,
  phone: "own",
};
