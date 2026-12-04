import type { ReactNode, Ref } from "react";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { Scroll } from "@plugins/primitives/plugins/css/plugins/scroll/web";
import { spaceLength } from "@plugins/primitives/plugins/css/plugins/space-ramp/core";
import { DATA_VIEW_HEADER_OFFSET_VAR } from "@plugins/primitives/plugins/data-view/core";

// Local part `ChipRail` (surface parts, kind "local-part").
//
// Why no shared part fits: a line of floating chips drawn straight on the
// map, under the DataView's floating search pill. It is on no surface: there
// is no pane, panel or card whose text edge it could take, so it keeps the
// screen's gutter itself, and it stands under a band whose height is only
// known measured (the DataView's header offset). `Part.Strip` is the same
// sideways line, but inside a region. Goes when floating chrome over a canvas
// is a surface of the list.

/**
 * The phone's chips under the search pill: `children` (the chips) on one line
 * that scrolls sideways, starting on the screen's gutter. `ref` is the whole
 * box, from the top of the screen (what the chips cover of the map); `rowRef`
 * the line alone (where the chips start).
 */
export function ChipRail({
  ref,
  rowRef,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  rowRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}): ReactNode {
  return (
    <div
      ref={ref}
      // Under the search pill (the band's measured height), the band's
      // gutter shared.
      style={{
        paddingTop: `calc(var(${DATA_VIEW_HEADER_OFFSET_VAR}) - ${spaceLength("sm")})`,
      }}
    >
      <div ref={rowRef}>
        <Scroll axis="x" hideScrollbar className="clip-room-for-hit-areas-y">
          <Line className="gap-xs px-md">{children}</Line>
        </Scroll>
      </div>
    </div>
  );
}
