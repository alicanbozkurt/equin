import type { ReactNode } from "react";
import { Surface } from "@plugins/primitives/plugins/css/plugins/surface/web";
import { Part } from "@plugins/primitives/plugins/css/plugins/surface-parts/web";

// Local part `PickBarFrame` (surface parts, kind "local-part").
//
// Why no shared part fits: the bar floats on the map and, on a phone, stands
// under chips whose height is only known measured — it is pushed down by that
// many px. A part states no offset, and the host that pins the bar (a `Pin`)
// takes steps of the spacing ramp, not a measured length. Goes when floating
// chrome over a canvas is a surface of the list (see `ChipRail`).

/**
 * The pick bar's floating card: a card-skin panel, `topInset` px under what
 * covers the top of the map (a phone's chips; 0 elsewhere).
 */
export function PickBarFrame({
  topInset,
  children,
}: {
  topInset: number;
  children: ReactNode;
}): ReactNode {
  return (
    <Surface level="overlay" style={{ marginTop: topInset }}>
      <Part.Panel skin="card">{children}</Part.Panel>
    </Surface>
  );
}
